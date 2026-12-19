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
    <label>{skins[draft.skin]} 이름
      <input type="text" maxLength={12} placeholder={skins[draft.skin]} value={draft.name ?? ''}
        onChange={event => {
          const name = event.target.value;
          setDraft({ ...draft, name, names: { ...draft.names, [draft.skin]: name } });
        }}/>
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
    </details>
    <section aria-label="최근 보상">
      <h3>최근 보상</h3>
      {!recent.length && <p>펫을 쓰다듬어 첫 친밀도를 쌓아 보세요.</p>}
      {recent.slice(0, 5).map(item => <div key={item.kind + item.period}>
        <time dateTime={item.period}>{item.period.slice(5).replace('-', '/')}</time>
        {item.kind === 'weekly' ? '주간 목표' : item.kind === 'study' ? '첫 학습' : rewards[item.kind].label}
        <span>{item.xp > 0 && '+' + item.xp + ' XP · '}♥ +{item.bond}</span>
      </div>)}
    </section>
  </div>;
}
