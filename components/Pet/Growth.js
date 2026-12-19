import { accessories, rewards } from '../../lib/petGrowth';
import { skins } from '../../lib/editorPet';
import styles from './Pet.module.css';

const ornaments = {
  sprout: <><path fill="#51d480" d="M1 2h3v1h1v2H2V4H1zm5 0h3v2H8v1H5V3h1z"/><path fill="#ffcd65" d="M4 5h2v4H4z"/></>,
  heart: <path fill="#ff709a" d="M1 2h3v1h2V2h3v4H8v1H7v1H6v1H4V8H3V7H2V6H1z"/>,
  star: <path fill="#ffda67" d="M4 0h2v3h1v1h3v2H7v1H6v3H4V7H3V6H0V4h3V3h1z"/>,
};

export function Ornament({ id }) {
  return Object.hasOwn(ornaments, id) ? <svg aria-hidden="true" className={styles.ornament}
    shapeRendering="crispEdges" viewBox="0 0 10 10">{ornaments[id]}</svg> : null;
}

export default function Growth({ growth, draft, setDraft }) {
  const { level, bond, xp, recent, owned } = growth;
  return <div className={styles.growth}>
    <div className={styles.meter}>
      <div><strong>Lv. {level}</strong><span>친밀도 ♥ {bond}</span></div>
      <progress aria-label="레벨 경험치" max="50" value={xp % 50}/>
      <div>누적 {xp} XP<small>다음 레벨까지 {50 - xp % 50} XP</small></div>
    </div>
    <label>펫 이름
      <input type="text" maxLength={12} placeholder={skins[draft.skin]} value={draft.name ?? ''}
        onChange={event => setDraft({ ...draft, name: event.target.value })}/>
    </label>
    <div className={styles.collection} role="group" aria-label="펫 장식">
      {Object.entries(accessories).map(([id, item]) => <button key={id} type="button"
        disabled={!owned.includes(id)} aria-pressed={(draft.accessory ?? 'none') === id}
        onClick={() => setDraft({ ...draft, accessory: id })}>
        <Ornament id={id}/>{item.label}
        {!owned.includes(id) && <small>♥ {item.bond} 필요</small>}
      </button>)}
    </div>
    <details>
      <summary>보상 받는 방법</summary>
      {Object.entries(rewards).map(([key, item]) => <div key={key}>
        {item.label}<span>{item.xp > 0 && '+' + item.xp + ' XP · '}♥ +{item.bond}</span></div>)}
      <p>학습과 쓰다듬기 보상은 한국 시간 기준 하루 한 번씩 받아요. 에디터에서 문제를 실행하거나 복습하면 학습일로 기록해요. 주간 목표는 내 학습에서 solved.ac 해결 기록을 확인하면 해당 주 월요일 날짜로 한 번 받아요.</p>
    </details>
    <details open>
      <summary>최근 보상</summary>
      {!recent.length && <p>펫을 쓰다듬어 첫 친밀도를 쌓아 보세요.</p>}
      {recent.map(item => <div key={item.kind + item.period}>
        <time dateTime={item.period}>{item.period.slice(5).replace('-', '/')}</time>
        {item.kind === 'weekly' ? '주간 목표' : item.kind === 'study' ? '첫 학습' : rewards[item.kind].label}
        <span>{item.xp > 0 && '+' + item.xp + ' XP · '}♥ +{item.bond}</span>
      </div>)}
    </details>
  </div>;
}
