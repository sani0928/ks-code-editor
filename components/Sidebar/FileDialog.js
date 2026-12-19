'use client';

import { dismissDialog } from '../../lib/dialogMotion.js';
import { useLayoutEffect, useRef, useState } from 'react';
import { GoHistory, GoPlus, GoPencil, GoTrash } from 'react-icons/go';
import { skeletonCodes } from '../../constants/skeletonCode';
import { getLanguageFromFile, isCodeFile } from '../../lib/fileManager';
import { fileNameError, fileTemplates } from '../../lib/workspaceFiles';
import { runnableLanguages } from '../../lib/codeRunner';
import { getUserCodePresets } from '../../lib/userCodePresets';
import styles from './FileDialog.module.css';

export function FileActions({ filename, onAction, create = false }) {
  const basic = Object.hasOwn(skeletonCodes, filename);
  const rename = basic ? '새 이름으로 옮기고 원본 초기화' : '이름 변경';
  const remove = basic ? '기본 예제로 초기화' : '삭제';
  return <span className={styles.actions}>
    {create && <button type="button" title="새 파일" aria-label="새 파일" onClick={() => onAction('create')}>
      <GoPlus aria-hidden="true" size={19} />
    </button>}
    {isCodeFile(filename) && <>
      <button type="button" title={rename} aria-label={filename + ' ' + rename} onClick={() => onAction('rename', filename)}>
        <GoPencil aria-hidden="true" size={15} />
      </button>
      <button type="button" title={remove} aria-label={filename + ' ' + remove} onClick={() => onAction('delete', filename)}
        data-action={basic ? 'reset' : 'delete'}>
        {basic ? <GoHistory aria-hidden="true" size={15} /> : <GoTrash aria-hidden="true" size={15} />}
      </button>
    </>}
  </span>;
}

const labels = {
  create: ['새 파일', '만들기'],
  rename: ['파일 이름 변경', '변경'],
  delete: ['파일을 삭제할까요?', '삭제'],
};

export default function FileDialog({ action, source, files, scope, onClose, onApply }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const [name, setName] = useState(source ?? '');
  const [templates] = useState(() => action === 'create' ? getUserCodePresets(scope).templates : []);
  const [selection, setSelection] = useState(0);
  const [error, setError] = useState('');
  const deleting = action === 'delete';
  const language = getLanguageFromFile(name);
  const options = fileTemplates(name, templates);
  const defaultFile = source && Object.hasOwn(skeletonCodes, source);

  const [title, confirm] = !defaultFile ? labels[action] : deleting
    ? ['기본 예제로 초기화할까요?', '초기화'] : ['새 이름으로 옮기고 원본 초기화', '옮기고 초기화'];

  useLayoutEffect(() => {
    const node = dialog.current;
    node.showModal();
    if (input.current) input.current.setSelectionRange(0, Math.max(0, input.current.value.lastIndexOf('.')));
    return () => node.close();
  }, []);

  function submit(event) {
    event.preventDefault();
    if (!deleting) {
      if (name === source) return onClose();
      const message = fileNameError(files, name, source);
      if (message) {
        setError(message);
        input.current.focus();
        return;
      }
    }
    const message = onApply({ action, source, name: deleting ? undefined : name, body: options[selection].body });
    if (message) setError(message);
    else onClose();
  }

  return <dialog className={styles.dialog} ref={dialog} aria-labelledby="file-title" aria-describedby="file-help" onCancel={event => dismissDialog(event, onClose)}>
    <form onSubmit={submit}>
      <h2 id="file-title">{title}</h2>
      {deleting ? <p id="file-help"><strong>{source}</strong> {defaultFile ? '내용을 기본 예제로 바꿉니다. 지금 작성한 코드는 사라집니다.' : '파일과 내용을 현재 풀이에서 삭제합니다.'}</p> : <>
        <label>파일 이름
          <input ref={input} value={name} placeholder="예: solution.py" spellCheck={false} autoComplete="off"
            autoCapitalize="off" aria-invalid={Boolean(error)} aria-describedby={error ? 'file-error' : 'file-help'}
            onChange={event => {
              const value = event.target.value;
              if (getLanguageFromFile(value) !== language) setSelection(0);
              setName(value);
              setError('');
            }} />
        </label>
        <p id="file-help">실행 가능 · .py, .js, .c, .cpp, .java<br />선택한 코드 파일 하나만 실행합니다.</p>
        {action === 'create' && <label>템플릿
          <select value={selection} onChange={event => setSelection(Number(event.target.value))}>
            {options.map((item, index) => <option key={index} value={index}>{item.id ? '내 템플릿 · ' : ''}{item.name}</option>)}
          </select>
        </label>}
        {selection > 0 && <pre>{options[selection].body}</pre>}
        {isCodeFile(name) && !runnableLanguages.includes(language) && <p>이 확장자는 편집과 저장만 지원합니다.</p>}
      </>}
      {defaultFile && !deleting && <p>기본 파일 <strong>{source}</strong>은 작업 후 기본 예제로 다시 만듭니다.</p>}
      {error && <p role="alert" id="file-error">{error}</p>}
      <footer>
        <button type="button" onClick={event => dismissDialog(event, onClose)}>취소</button>
        <button type="submit" data-danger={deleting}>{confirm}</button>
      </footer>
    </form>
  </dialog>;
}
