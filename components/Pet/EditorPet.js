'use client';

import { PiX } from 'react-icons/pi';
import { dismissDialog } from '../../lib/dialogMotion.js';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { defaults, petRank, petStars, ranks, skins } from '../../lib/editorPet';
import { kstDate } from '../../lib/curriculum';
import { usePetAutosave } from './usePetAutosave';
import Growth, { Ornament } from './Growth';
import { actions } from '../../lib/petAnimation';
import { Preview, WalkerSprite } from './Motion';
import Sprite from './Sprite';
import { Switch } from '../UI/Controls.js';
import styles from './Pet.module.css';

function congratulate({ mood, value }) {
  const tier = ranks[value];
  const messages = mood === 'level' ? [
    `나 벌써 Lv. ${value}야! 고마워 ♥`,
    `짜잔! 나 Lv. ${value} 됐어!`,
    `Lv. ${value} 달성! 우리 제법인데?`,
    `야호! 같이 공부하니 Lv. ${value}!`,
    `Lv. ${value}! 나 좀 더 컸지?`,
  ] : [
    `와, ${tier} 승급 축하해!`,
    `${tier} 달성! 진짜 축하해 ♥`,
    `해냈다! ${tier} 축하해!`,
    `짝짝짝! ${tier} 승급 축하해!`,
    `야호! ${tier} 축하해, 내 친구!`,
  ];
  return messages[Math.floor(Math.random() * messages.length)];
}

function Walker({ settings, rank, running, results, target, level, promotion, promotionRef, mobile, paused, onOpen, logoutMessage }) {
  const button = useRef(null);
  const position = useRef(null);
  const drag = useRef(null);
  const [bubble, setBubble] = useState(null);
  const speech = useRef(null);
  const message = logoutMessage || bubble;
  useLayoutEffect(() => {
    const el = speech.current;
    if (!el) return;
    const measure = () => el.style.setProperty('--bubble-width', el.offsetWidth + 'px');
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [message]);
  useLayoutEffect(() => {
    if (!logoutMessage) return;
    const menu = document.getElementById('workspace-more');
    const rail = button.current.parentElement;
    if (!menu) return;
    function fitBesideMenu() {
      const bounds = rail.getBoundingClientRect();
      const panel = menu.getBoundingClientRect();
      if (bounds.bottom - 96 < panel.bottom && bounds.bottom > panel.top) {
        rail.style.setProperty('--pet-room', Math.max(40, panel.left - bounds.left - 8) + 'px');
      } else {
        rail.style.removeProperty('--pet-room');
      }
    }
    fitBesideMenu();
    const observer = new ResizeObserver(fitBesideMenu);
    observer.observe(menu);
    observer.observe(rail);
    window.addEventListener('resize', fitBesideMenu);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fitBesideMenu);
      rail.style.removeProperty('--pet-room');
    };
  }, [logoutMessage]);
  useEffect(() => {
    if (!bubble) return;
    const timer = setTimeout(() => setBubble(null), 5000);
    return () => clearTimeout(timer);
  }, [bubble]);
  return <div className={styles.rail} data-skin={settings.skin} data-mobile={mobile} data-motion={settings.motion}>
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
        el.parentElement.style.setProperty('--pet-x', position.current + 'px');
      }}
      onPointerCancel={() => { drag.current = null; }}
      onPointerUp={e => {
        if (drag.current && !drag.current.moved) onOpen();
        drag.current = null;
        e.currentTarget.releasePointerCapture(e.pointerId);
      }}
      onClick={e => { if (!e.detail) onOpen(); }}>
      <Ornament id={settings.accessory}/>
      <WalkerSprite buttonRef={button} positionRef={position} onCelebrate={event => setBubble(congratulate(event))}
        {...{ drag, settings, rank, running, results, target, paused, level, promotion, promotionRef }}/>
    </button>
    {message && <div ref={speech} role="status" className={styles.bubble}>{message}</div>}
  </div>;
}

function PetDialog({ updateGrowth, growthError, profileUnavailable, state, memberId, mobile, error, reload, autosave, onClose }) {
  const dialog = useRef(null);
  const [growthView, setGrowthView] = useState(false);
  const [sample, setSample] = useState(defaults);
  const current = petRank(state?.tier);
  const enabled = Boolean(current);
  const draft = enabled ? autosave.settings : sample;
  const [touched, setTouched] = useState(false);
  const setDraft = enabled ? next => { setTouched(true); autosave.change(next); } : setSample;
  const [preview, setPreview] = useState(draft.fixed || current || 1);
  const issue = autosave.issue;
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

  return <dialog ref={dialog} className={styles.dialog} aria-label="에디터 펫" onCancel={event => dismissDialog(event, onClose)}>
    <header data-window-head=""><h2>에디터 펫</h2><button type="button" data-window-close="" aria-label="닫기" onClick={event => dismissDialog(event, onClose)}><PiX aria-hidden="true" /></button></header>
    <fieldset>
      {(issue || error) && <div role="alert">{issue || (enabled && error)}
        {issue && !autosave.conflict && <button type="button" onClick={autosave.flush}>다시 시도</button>}
        <button type="button" onClick={reload}>{issue ? '변경 취소 후 다시 불러오기' : '다시 불러오기'}</button>
      </div>}
      {enabled && !issue && <p className={styles.saveState} role="status" data-state={autosave.saving ? 'saving' : touched ? 'saved' : 'idle'}>
        {autosave.saving ? '변경 사항 저장 중…' : touched ? '자동 저장됨' : '바꾼 설정은 바로 저장돼요.'}
      </p>}
      <div className={styles.kinds} role="group" aria-label="펫 종류">
        {Object.entries(skins).map(([key, label]) => <button key={key} type="button" aria-pressed={draft.skin === key}
          onClick={() => {
            if (key === draft.skin) return;
            const names = { ...draft.names, [draft.skin]: draft.name ?? '' };
            setDraft({ ...draft, skin: key, names, name: names[key] ?? '' });
          }}>{label}</button>)}
      </div>
      <div className={styles.scene}>
        <button type="button" disabled={!enabled} aria-label="쓰다듬기"
          onClick={() => { setHeart(true); if (!heart && !patted) void updateGrowth('pat'); }}>
          <Ornament id={draft.accessory}/>
          <Preview key={heart ? 'stroke' : action} skin={draft.skin} rank={preview}
            action={heart ? 'pat' : action} motion={draft.motion}/>
        </button>
        <div>
          <strong>{draft.name?.trim() || skins[draft.skin]}{enabled && state.growth && <> <small>Lv. {state.growth.level}</small></>}</strong>
          <p>{ranks[preview]} {enabled && wearing === preview ? '외형' : '미리보기'}</p>
          {enabled && <p>현재 {ranks[current]} <b>{petStars(state.tier)}</b></p>}
          {enabled && state.growth && <p aria-live="polite">♥ {state.growth.bond} · {patted ? '오늘 쓰다듬기 완료' : '쓰다듬기 +1'}</p>}
          <select aria-label="행동 미리보기" value={action} onChange={e => setAction(e.target.value)}>
            {Object.entries(actions).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </div>
      </div>
      {enabled && state.growth && <div className={styles.views} role="tablist" aria-label="펫 설정 보기"
        onKeyDown={event => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          const next = event.key === 'Home' ? false : event.key === 'End' ? true : !growthView;
          setGrowthView(next);
          event.currentTarget.children[Number(next)].focus();
        }}>
        <button type="button" role="tab" aria-selected={!growthView} tabIndex={growthView ? -1 : 0} onClick={() => setGrowthView(false)}>외형과 설정</button>
        <button type="button" role="tab" aria-selected={growthView} tabIndex={growthView ? 0 : -1} onClick={() => setGrowthView(true)}>성장과 장식</button>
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
          {i >= (state?.peak ?? 0) ? (
            <svg role="img" aria-label="잠김" width="14" height="14" viewBox="0 0 16 16"
              fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <rect x="3" y="7" width="10" height="8" rx="2"/>
              <path d="M5 7V5a3 3 0 0 1 6 0v2M8 10v2"/>
            </svg>
          ) : wearing === i + 1 && enabled && <small>착용</small>}
        </button>)}
      </div>
      {enabled && <>
        <div className={styles.wear} role="group" aria-label="착용 방식">
          <button type="button" aria-pressed={!draft.fixed} onClick={() => {
            setDraft({ ...draft, fixed: 0 }); setPreview(current);
          }}>{!draft.fixed && <span aria-hidden="true">✓ </span>}내 티어 자동 착용</button>
          <button type="button" disabled={locked} aria-pressed={draft.fixed === preview}
            onClick={() => setDraft({ ...draft, fixed: preview })}>
            {draft.fixed === preview && <span aria-hidden="true">✓ </span>}{locked ? ranks[preview] + ' 달성 필요' : ranks[preview] + ' 착용'}
          </button>
        </div>
        {[[mobile ? 'mobile' : 'desktop', mobile ? '모바일 실행 결과에 표시' : 'OUTPUT 위에 표시'], ['motion', '자유롭게 움직이기']].map(([key, label]) =>
          <label key={key}>{label}<Switch checked={Boolean(draft[key])}
            disabled={key === 'motion' && !draft[mobile ? 'mobile' : 'desktop']}
            onChange={e => setDraft({ ...draft, [key]: e.target.checked })}/></label>)}
      </>}
      </>}
    </fieldset>
  </dialog>;
}

export default function EditorPet({ studyDay, external, tools, memberId, profile, mobile, visible, target, running, results, logoutMessage, onSyncStatus, refreshKey }) {
  const [state, setState] = useState(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [growthError, setGrowthError] = useState('');
  const promotionRef = useRef(0);
  const [promotion, setPromotion] = useState(null);
  const [attempt, retry] = useState(0);
  const [loadedKey, setLoadedKey] = useState(null);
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
        setLoadedKey(refreshKey);
        setError('');
      } catch {
        if (!controller.signal.aborted) {
          setError('펫 설정을 불러오지 못했어요.');
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [memberId, profile.loading, profile.info?.tierNumber, attempt, refreshKey]);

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
  const autosave = usePetAutosave(memberId, state, setState);
  const settings = autosave.settings;
  const status = autosave.issue || error || growthError ? 'error' : autosave.saving ? 'saving'
    : !state || loadedKey !== refreshKey ? 'checking' : rank ? 'synced' : 'off';
  const detail = autosave.issue ? '더보기 → 에디터 펫에서 저장 문제를 확인하세요.'
    : error || (growthError ? '에디터 펫에서 성장 기록을 다시 확인하세요.'
      : status === 'off' ? '브론즈부터 이용할 수 있어요.' : '');
  useEffect(() => {
    if (memberId) onSyncStatus?.({ kind: 'pet', label: '에디터 펫', status, detail });
  }, [memberId, onSyncStatus, status, detail]);
  return <>
    {!open && autosave.issue && <div role="alert" className={styles.saveError}>펫 설정을 저장하지 못했어요. 더보기에서 에디터 펫을 열어 주세요.</div>}
    {tools && createPortal(<button type="button" aria-haspopup="dialog" onClick={openPet}>에디터 펫</button>, tools)}
    {visible && rank > 0 && settings[mobile ? 'mobile' : 'desktop'] &&
      <Walker {...{ mobile, target, running, results, settings, promotion, promotionRef, logoutMessage }} level={state.growth?.level} paused={open} rank={settings.fixed || rank} onOpen={openPet}/>}
    {open && <PetDialog updateGrowth={updateGrowth} growthError={growthError} profileUnavailable={Boolean(profile.error)} autosave={autosave} key={state ? 'member' : 'preview'} {...{ state, memberId, mobile, error }}
      reload={() => { autosave.discard(); setState(null); setError(''); retry(n => n + 1); }} onClose={() => { autosave.flush(); setOpen(false); }}/>}
  </>;
}
