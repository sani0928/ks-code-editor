'use client';

import { useId, useRef, useState } from 'react';
import { codePresetLanguages, deleteUserCodePreset, saveUserCodePreset } from '../../lib/userCodePresets';
import styles from './CompletionDialog.module.css';

const languages = Object.entries(codePresetLanguages);

function focusName(field) {
  field?.focus();
}

export default function PresetSettings({ scope, kind, entries, hidden }) {
  const snippets = kind === 'snippets';
  const label = snippets ? '스니펫' : '템플릿';
  const helpId = useId();
  const formId = useId();
  const addButton = useRef(null);
  const [language, setLanguage] = useState('');
  const [form, setForm] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const visible = entries.filter(entry => !language || entry.language === language);
  const draft = form?.draft;

  function open(original = null) {
    setForm({ original, draft: original ?? { name: '', language: language || 'python', prefix: '', body: '' } });
    setConfirmDelete(false);
    setNotice('');
    setError('');
  }

  function close() {
    setForm(null);
    setError('');
    requestAnimationFrame(() => addButton.current?.focus());
  }

  function edit(field, value) {
    setForm(current => ({ ...current, draft: { ...current.draft, [field]: value } }));
    setError('');
  }

  function save(event) {
    event.preventDefault();
    if (confirmDelete) return;
    try {
      saveUserCodePreset(scope, kind, draft, form.original);
      if (language && draft.language !== language) setLanguage(draft.language);
      setNotice(label + '을 저장했습니다.');
      close();
    } catch (failure) {
      setError(failure.message);
    }
  }

  function remove() {
    try {
      deleteUserCodePreset(scope, kind, form.original);
      setNotice(label + '을 삭제했습니다.');
      close();
    } catch (failure) {
      setError(failure.message);
    }
  }

  return (
    <section hidden={hidden} aria-label={snippets ? '사용자 스니펫' : '코드 템플릿'}>
      <div hidden={Boolean(draft)}>
        <div className={styles.toolbar}>
          <label className={styles.filter}>언어
            <select value={language} onChange={event => setLanguage(event.target.value)}>
              <option value="">모든 언어</option>
              {languages.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <button ref={addButton} className={styles.primary} type="button" onClick={() => open()}>{label} 추가</button>
        </div>
        {visible.length ? (
          <ul className={styles.list}>
            {visible.map(entry => (
              <li key={entry.id}>
                <div className={styles.entry}>
                  <strong>{entry.name}</strong>
                  <small>{codePresetLanguages[entry.language]}{snippets && <> · <code>{entry.prefix}</code></>}</small>
                </div>
                <button type="button" aria-label={entry.name + ' 편집'} onClick={() => open(entry)}>편집</button>
              </li>
            ))}
          </ul>
        ) : <p className={styles.empty}>{language ? '이 언어에 등록한 항목이 없습니다.' : '아직 등록한 항목이 없습니다.'}</p>}
      </div>
      {draft && (
        <form className={styles.form} onSubmit={save} aria-labelledby={formId}>
          <h3 id={formId}>{label} {form.original ? '편집' : '추가'}</h3>
          <div className={styles.fields}>
            <label>이름
              <input ref={focusName} required value={draft.name} onChange={event => edit('name', event.target.value)} />
            </label>
            <label>언어
              <select value={draft.language} onChange={event => edit('language', event.target.value)}>
                {languages.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
          </div>
          {snippets && (
            <label>입력 키워드
              <input required value={draft.prefix} spellCheck={false} autoCapitalize="off"
                onChange={event => edit('prefix', event.target.value)} />
            </label>
          )}
          <label>코드
            <textarea required rows={8} value={draft.body} spellCheck={false} autoCapitalize="off" wrap="off"
              aria-describedby={snippets ? helpId : undefined} onChange={event => edit('body', event.target.value)} />
          </label>
          {snippets && (
            <p id={helpId} className={styles.help}>
              <kbd>Tab</kbd>으로 <code>$1</code>, <code>{'${2:기본값}'}</code> 순서대로 이동하고 <code>$0</code>에서 마칩니다.
              <br />자리표시자를 코드에 그대로 넣으려면 <code>\$1</code>처럼 앞에 역슬래시를 붙이세요.
            </p>
          )}
          {error && <p className={styles.error} role="alert">{error}</p>}
          <div className={styles.actions}>
            {form.original && (
              <button className={styles.danger} type="button" onClick={confirmDelete ? remove : () => setConfirmDelete(true)}>
                {confirmDelete ? '삭제 확인' : '삭제'}
              </button>
            )}
            <div className={styles.trailing}>
              <button type="button" onClick={confirmDelete ? () => setConfirmDelete(false) : close}>
                {confirmDelete ? '삭제 취소' : '취소'}
              </button>
              {!confirmDelete && <button className={styles.primary} type="submit">저장</button>}
            </div>
          </div>
          {confirmDelete && <p role="status" className={styles.help}>‘{form.original.name}’ 항목을 삭제할까요?</p>}
        </form>
      )}
      <p role="status" className={styles.help}>{notice}</p>
    </section>
  );
}
