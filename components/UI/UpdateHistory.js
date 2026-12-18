'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import { PiMagnifyingGlassPlus, PiNewspaper, PiX } from 'react-icons/pi';
import styles from './UpdateHistory.module.css';

// Only format the inline syntax used in release notes. All other text stays escaped.
function inline(text) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https:\/\/[^\s)]+\))/g).map((part, index) => {
    if (index % 2 === 0) return part;
    if (part.startsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>;
    const end = part.indexOf('](');
    return <a key={index} href={part.slice(end + 2, -1)} target="_blank" rel="noopener noreferrer">{part.slice(1, end)}</a>;
  });
}

function Article({ article, onZoom }) {
  return (
    <article className={styles.article}>
      <h1>{article.title}</h1>
      {article.blocks.map((block, index) => {
        switch (block.type) {
          case 'heading': return <h2 key={index}>{block.text}</h2>;
          case 'note': return <aside key={index}>{inline(block.text)}</aside>;
          case 'list': return <ul key={index}>{block.items.map((item, i) => <li key={i}>{inline(item)}</li>)}</ul>;
          case 'image': {
            const src = '/api/updates/' + article.version + '/' + block.src;
            return (
              <figure key={index}>
                <button type="button" aria-label={block.caption + ' 확대'} aria-haspopup="dialog"
                  onClick={() => onZoom({ ...block, src })}>
                  <Image unoptimized src={src} alt={block.caption} width={block.width} height={block.height} />
                  <PiMagnifyingGlassPlus aria-hidden="true" />
                </button>
                <figcaption>{block.caption}</figcaption>
              </figure>
            );
          }
          default: return <p key={index}>{inline(block.text)}</p>;
        }
      })}
    </article>
  );
}

function stopEditorShortcuts(event) {
  event.stopPropagation();
  if ((event.ctrlKey || event.metaKey) && event.key === 's') event.preventDefault();
}

function Zoom({ image, onClose }) {
  const dialog = useRef(null);
  const [original, setOriginal] = useState(false);
  useEffect(() => { dialog.current.showModal(); }, []);
  return (
    <dialog className={styles.zoom} ref={dialog} onClose={onClose} aria-label="이미지 확대" onKeyDown={stopEditorShortcuts}>
      <div className={styles.toolbar}>
        <span>{image.caption}</span>
        <button type="button" className={styles.scale} onClick={() => setOriginal(!original)}>
          {original ? '축소' : '원본 크기'}
        </button>
        <button type="button" aria-label="확대 닫기" onClick={() => dialog.current.close()}><PiX /></button>
      </div>
      <div className={styles.scroll} tabIndex={0}>
        <Image unoptimized src={image.src} alt={image.caption} width={image.width} height={image.height}
          className={original ? undefined : styles.preview} />
      </div>
    </dialog>
  );
}

export default function UpdateHistory({ onClose }) {
  const dialog = useRef(null);
  const [version, setVersion] = useState('latest');
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [zoom, setZoom] = useState(null);

  useEffect(() => { dialog.current.showModal(); }, []);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/updates/' + version, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (!controller.signal.aborted) setData(result);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    load();
    return () => controller.abort();
  }, [version, retry]);

  const { article, versions } = data ?? {};
  const selected = version === 'latest' ? article?.version : version;
  return createPortal(<>
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="updates-title" onClose={onClose}
      onKeyDown={stopEditorShortcuts}>
      <div className={styles.toolbar}>
        <h2 id="updates-title"><PiNewspaper aria-hidden="true" />업데이트 내역</h2>
        {versions && <>
          {versions.length === 1 ? <span className={styles.version}>v{selected}</span> :
            <select aria-label="업데이트 버전" value={selected} onChange={event => {
              setVersion(event.target.value);
              setFailed(false);
              setData({ versions });
            }}>
              {versions.map(item => <option key={item.version} value={item.version}>v{item.version}</option>)}
            </select>}
          {article && <time dateTime={article.date}>{article.date}</time>}
        </>}
        <button type="button" aria-label="업데이트 내역 닫기" onClick={() => dialog.current.close()}><PiX /></button>
      </div>
      {article ? <div className={styles.scroll} tabIndex={0}>
        <Article article={article} onZoom={setZoom} />
      </div> : failed ? <div className={styles.status} role="alert">
        업데이트 내역을 불러오지 못했습니다.
        <button type="button" onClick={() => { setFailed(false); setRetry(value => value + 1); }}>다시 시도</button>
      </div> : <p className={styles.status} role="status">업데이트 내역을 불러오는 중…</p>}
    </dialog>
    {zoom && <Zoom image={zoom} onClose={() => setZoom(null)} />}
  </>, document.body);
}
