'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { defaults, petRank, petStars, ranks, skins } from '../../lib/editorPet';
import { kstDate } from '../../lib/curriculum';
import Growth, { Ornament } from './Growth';
import { actions } from '../../lib/petAnimation';
import { Preview, WalkerSprite } from './Motion';
import Sprite from './Sprite';
import styles from './Pet.module.css';

function Walker({ settings, rank, running, results, target, level, promotion, promotionRef, mobile, paused, onOpen }) {
  const button = useRef(null);
  const position = useRef(null);
  const drag = useRef(null);
  return <div className={styles.rail} data-mobile={mobile} data-motion={settings.motion}>
    <button ref={button} type="button" aria-label={(settings.name || skins[settings.skin]) + ' 정보 열기'} aria-haspopup="dialog"
      onPointerDown={e => {
        if (e.button !== 0 || !e.isPrimary) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, start: position.current };
      }}
      onPointerMove={e => {
        const d = drag.current;
        if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const delta = e.clientX - d.x;
        if (!d.moved && Math.abs(delta) < 4) return;
        d.moved = true;
        const el = e.currentTarget;
        position.current = Math.max(0, Math.min(el.parentElement.clientWidth - el.offsetWidth, d.start + delta));
        el.style.translate = position.current + 'px';
      }}
      onPointerCancel={() => { drag.current = null; }}
      onPointerUp={e => {
        if (drag.current && !drag.current.moved) onOpen();
        drag.current = null;
        e.currentTarget.releasePointerCapture(e.pointerId);
      }}
      onClick={e => { if (!e.detail) onOpen(); }}>
      <Ornament id={settings.accessory}/>
      <WalkerSprite buttonRef={button} positionRef={position} {...{ drag, settings, rank, running, results, target, paused, level, promotion, promotionRef }}/>
    </button>
  </div>;
}

function PetDialog({ updateGrowth, growthError, profileUnavailable, state, memberId, mobile, error, reload, onSaved, onClose }) {
  const dialog = useRef(null);
  const [growthView, setGrowthView] = useState(false);
  const [draft, setDraft] = useState(state?.settings ?? defaults);
  const current = petRank(state?.tier);
  const enabled = Boolean(current);
  const [preview, setPreview] = useState(draft.fixed || current || 1);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState('');
  const [action, setAction] = useState('idle');
  const [heart, setHeart] = useState(false);
  const patted = state?.growth?.recent.some(item => item.kind === 'pat' && item.period === kstDate());
  const locked = preview > (state?.peak ?? 0);
  const wearing = draft.fixed || current;
  useEffect(() => {
    const el = dialog.current;
    const opener = document.activeElement;
    el.showModal();
    return () => {
      el.close();
      (opener?.checkVisibility?.() ? opener : document.querySelector('[popovertarget="workspace-more"]'))?.focus();
    };
  }, []);
  useEffect(() => {
    if (!heart) return;
    const timer = setTimeout(() => setHeart(false), 1050);
    return () => clearTimeout(timer);
  }, [heart]);

  async function save() {
    if (/[\p{Cc}\p{Cf}]/u.test(draft.name ?? '')) {
      setIssue('펫 이름에 보이지 않는 제어 문자를 사용할 수 없어요.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/editor-pet', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId, settings: draft, revision: state.revision }),
        signal: AbortSignal.timeout(8000),
      });
      const data = await res.json();
      if (!res.ok || data.memberId !== memberId) {
        setIssue(res.status === 409 ? '다른 기기에서 설정이 바뀌었어요.' : '저장할 수 없어요. 로그인 상태를 확인해 주세요.');
        return;
      }
      onSaved(data);
      onClose();
    } catch { setIssue('연결을 확인하고 다시 저장해 주세요.'); }
    finally { setBusy(false); }
  }

  return <dialog ref={dialog} className={styles.dialog} aria-label="에디터 펫" onCancel={e => {
    e.preventDefault();
    if (!busy) onClose();
  }}>
    <header><strong>에디터 펫</strong><button type="button" disabled={busy} onClick={onClose}>닫기</button></header>
    <fieldset disabled={busy}>
      <div className={styles.skins}>
        {Object.entries(skins).map(([key, label]) => <button key={key} type="button" aria-pressed={draft.skin === key}
          onClick={() => setDraft({ ...draft, skin: key })}>{label}</button>)}
      </div>
      <div className={styles.scene}>
        <button type="button" disabled={!enabled} aria-label="쓰다듬기" title={enabled ? '쓰다듬기' : undefined}
          onClick={() => { setHeart(true); if (!heart && !patted) void updateGrowth('pat'); }}>
          <Ornament id={draft.accessory}/>
          <Preview key={heart ? 'stroke' : action} skin={draft.skin} rank={preview}
            action={heart ? 'pat' : action} motion={draft.motion}/>
        </button>
        <div><strong>{draft.name?.trim() || skins[draft.skin]}</strong>
          <p>{ranks[preview]} {enabled && wearing === preview ? '외형' : '미리보기'}</p>
          {enabled && <p>현재 {ranks[current]} <b>{petStars(state.tier)}</b> · 최고 {ranks[state.peak]}</p>}
          {enabled && state.growth && <p aria-live="polite">Lv. {state.growth.level} · ♥ {state.growth.bond} · {patted ? '오늘 쓰다듬기 완료' : '쓰다듬기 +1'}</p>}
          <select aria-label="행동 미리보기" value={action} onChange={e => setAction(e.target.value)}>
            {Object.entries(actions).map(([id, label]) => <option key={id} value={id}>미리보기 · {label}</option>)}
          </select>
        </div>
      </div>
      {enabled && state.growth && <div className={styles.skins}>
        <button type="button" aria-pressed={!growthView} onClick={() => setGrowthView(false)}>외형과 설정</button>
        <button type="button" aria-pressed={growthView} onClick={() => setGrowthView(true)}>성장과 장식</button>
      </div>}
      {growthError && <p role="alert">성장 기록을 갱신하지 못했어요. <button type="button" onClick={() => updateGrowth(growthError)}>다시 시도</button></p>}
      {enabled && profileUnavailable && <p>프로필을 갱신하지 못해 마지막으로 확인한 티어를 표시해요.</p>}
      {!enabled && <p>{!memberId ? '로그인하고 브론즈 이상을 달성하면 펫과 함께할 수 있어요.'
        : error || (current === 0 ? '브론즈부터 펫을 사용할 수 있어요.' : '티어 확인을 기다리고 있어요.')}</p>}
      {growthView && state?.growth ? <Growth growth={state.growth} draft={draft} setDraft={setDraft}/> : <>
      <div className={styles.ranks} aria-label="등급별 외형">
        {ranks.slice(1).map((name, i) => <button key={name} type="button" aria-pressed={preview === i + 1}
          onClick={() => setPreview(i + 1)}>
          <Sprite skin={draft.skin} rank={i + 1}/>{name}
          <small>{i >= (state?.peak ?? 0) ? '잠김' : wearing === i + 1 && enabled ? '착용' : '해금'}</small>
        </button>)}
      </div>
      {enabled && <>
        <div className={styles.skins}>
          <button type="button" aria-pressed={!draft.fixed} onClick={() => {
            setDraft({ ...draft, fixed: 0 }); setPreview(current);
          }}>티어 자동 적용</button>
          <button type="button" disabled={locked} aria-pressed={draft.fixed === preview}
            onClick={() => setDraft({ ...draft, fixed: preview })}>{locked ? ranks[preview] + ' 달성 필요' : ranks[preview] + ' 고정'}</button>
        </div>
        <p>착용 외형 · {ranks[wearing]} {draft.fixed ? '고정' : '자동'} · 해금한 외형은 계속 보유해요.</p>
        {[[mobile ? 'mobile' : 'desktop', mobile ? '모바일 실행 결과에 표시' : 'OUTPUT 위에 표시'], ['motion', '자유롭게 움직이기']].map(([key, label]) =>
          <label key={key}>{label}<input type="checkbox" checked={draft[key]}
            onChange={e => setDraft({ ...draft, [key]: e.target.checked })}/></label>)}
      </>}
      </>}
      {(issue || error) && <div role="alert">{issue} <button type="button" onClick={reload}>다시 불러오기</button></div>}
      {enabled && <button type="button" className={styles.save} onClick={save}>{busy ? '저장 중…' : '설정 저장'}</button>}
    </fieldset>
  </dialog>;
}

export default function EditorPet({ studyDay, external, tools, memberId, profile, mobile, visible, target, running, results }) {
  const [state, setState] = useState(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [growthError, setGrowthError] = useState('');
  const promotionRef = useRef(0);
  const [promotion, setPromotion] = useState(null);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!memberId || profile.loading) return;
    const controller = new AbortController();
    async function load() {
      try {
        const res = await fetch('/api/editor-pet', { cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) });
        const data = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok || data.memberId !== memberId || !data.settings) throw new Error();
        setState(previous => previous && previous.revision > data.revision ? previous : data);
        setError('');
      } catch {
        if (!controller.signal.aborted) {
          setState(null);
          setError('펫 설정을 불러오지 못했어요.');
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [memberId, profile.loading, profile.info?.tierNumber, attempt]);

  const rank = petRank(state?.tier);
  async function updateGrowth(action) {
    try {
      const res = await fetch('/api/editor-pet', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId, action }), signal: AbortSignal.timeout(8000),
      });
      const data = await res.json();
      if (!res.ok || data.memberId !== memberId || !data.growth) throw new Error();
      setState(prev => !prev || prev.growth?.bond > data.growth.bond ? prev : { ...prev, growth: data.growth });
      if (data.promotion) setPromotion(data.promotion);
      setGrowthError(previous => previous === action ? '' : previous);
    } catch { setGrowthError(action); }
  }
  const synchronize = useEffectEvent(() => { void updateGrowth('sync'); });
  useEffect(() => {
    if (!rank) return;
    const timer = setTimeout(() => synchronize(), 100);
    return () => clearTimeout(timer);
  }, [rank, studyDay, external]);
  function openPet() {
    setOpen(true);
    if (rank) void updateGrowth('sync');
  }
  useEffect(() => {
    if (!promotion) return;
    const timer = setTimeout(() => setPromotion(null), 5000);
    return () => clearTimeout(timer);
  }, [promotion]);
  const settings = state?.settings;
  return <>
    {promotion && rank > 0 && <div role="status" className={styles.promotion}>
      ✦ {ranks[promotion]} 달성! 새 펫 외형을 해금했어요.
    </div>}
    {tools && createPortal(<button type="button" aria-haspopup="dialog" onClick={openPet}>에디터 펫</button>, tools)}
    {visible && rank > 0 && settings[mobile ? 'mobile' : 'desktop'] &&
      <Walker {...{ mobile, target, running, results, settings, promotion, promotionRef }} level={state.growth?.level} paused={open} rank={settings.fixed || rank} onOpen={openPet}/>}
    {open && <PetDialog updateGrowth={updateGrowth} growthError={growthError} profileUnavailable={Boolean(profile.error)} key={state ? state.revision + '-' + state.tier : 'preview'} {...{ state, memberId, mobile, error }}
      reload={() => { setState(null); setError(''); retry(n => n + 1); }} onSaved={setState} onClose={() => setOpen(false)}/>}
  </>;
}
