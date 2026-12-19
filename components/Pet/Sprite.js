import styles from './Pet.module.css';

const colors = ['#cd844e', '#cd844e', '#cee2ff', '#ffcf47', '#36efc3', '#69ccff', '#ff537c', '#ffda67'];

// 24 × 24 pixel grid. Feet, tail and head move on separate pivots.
export default function Sprite({ skin, rank, mood = 'idle' }) {
  const cat = skin === 'cat';
  const accent = colors[rank];
  const coat = cat ? '#ffbc75' : '#71e2b5';
  const shade = cat ? '#d77f57' : '#34ad99';
  const cream = '#fff3d7';
  const ink = '#262039';
  const asleep = mood === 'rest';
  return <svg viewBox="0 0 24 24" aria-hidden="true" shapeRendering="crispEdges" className={styles.sprite} data-mood={mood}>
    <path fill="#17122955" d="M4 22h16v1H4z"/>
    {rank >= 6 && <path fill={accent} opacity=".35" d="M2 10h2V6h4V3h11v3h3v6h2v6h-3v3H4v-3H0v-6h2z"/>}
    <g stroke={ink} strokeWidth="1" strokeLinejoin="round">
      <g className={styles.tail}>
        <path fill={shade} d="M8 21H4v-1H2v-2H1v-5h3v4h2v1h3z"/>
        <path fill={rank > 1 ? accent : coat} d={cat ? 'M1 15v-4h2v-1h2v4H3v1z' : 'M1 14v-4h2V8h1v4h1v2z'}/>
      </g>
      <path fill={coat} d="M6 21v-5h2v-3h9v3h2v5z"/>
      <path fill={cream} stroke="none" d="M11 21v-4h2v-1h3v1h1v4z"/>
      {!cat && rank >= 3 && <path fill={accent} d="M8 19H5v-3H4v-2h4v1h2z"/>}
      {!cat && rank >= 4 && <path fill={accent} d="M9 17H7v-2H5v-2H3V9h3v1h2v2h2z"/>}
      {!cat && rank >= 5 && <path fill="#fff" stroke="none" d="M4 10h2v1h1v2H6v-1H4z"/>}
      <path className={styles.foot} fill={cream} d="M7 19h4v3H6v-2h1z"/>
      <path className={styles.foot} fill={cream} d="M15 19h3v1h1v2h-5v-2h1z"/>
      <g className={styles.head}>
        <path fill={cat ? coat : accent} d="M6 10V4h2v1h2v2h7V5h2V4h2v7z"/>
        {cat && <path stroke="none" fill="#fa8081" d="M7 8V6h1v1h1v1zm13 0V6h-1v1h-1v1z"/>}
        <path fill={coat} d="M6 14V9h2V7h3V6h6v1h2v2h2v5h-2v2H9v-1H7v-1z"/>
        <g stroke="none">
          <path fill={shade} d={cat ? 'M11 7h2v2h-2zm4 0h2v2h-2zM7 11h2v1H7z' : 'M7 10h2v1H7zm1-2h2v1H8z'}/>
          <path fill={cream} d="M11 15v-2h2v-1h4v1h2v2z"/>
          <path fill="#fb868c" d="M8 13h2v1H8zm11 0h2v1h-2z"/>
          <path fill={ink} d={asleep ? 'M10 12h3v1h-3zm7 0h3v1h-3z' : mood === 'happy'
            ? 'M10 12v-1h1v-1h1v1h1v1h-1v-1h-1v1zm7 0v-1h1v-1h1v1h1v1h-1v-1h-1v1z'
            : 'M10 10h2v3h-2zm7 0h2v3h-2z'}/>
          {!asleep && mood !== 'happy' && <path fill="#fff" d="M10 10h1v1h-1zm7 0h1v1h-1z"/>}
          <path fill={ink} d={mood === 'miss' ? 'M14 14h2v1h-2z' : 'M14 13h2v1h-2z'}/>
          {cat && <path fill={ink} d="M6 13h2v1H6zm15 0h2v1h-2z"/>}
        </g>
        {cat && rank === 4 && <path fill={accent} d="M14 17l-4-2v4zm0 0 4-2v4z"/>}
        {cat && <path fill={accent} d={rank >= 5 ? 'M12 17l2-2 2 2-2 3z' : 'M13 16h3v3h-3z'}/>}
        {cat && rank === 3 && <path stroke="none" fill={cream} d="M9 8h1V7h1v1h1v1h-1v1h-1V9H9z"/>}
        {rank === 7 && <><path fill={accent} d="M10 6V2l2 2 2-3 2 3 2-2v4z"/>
          <path stroke="none" fill="#ff5685" d="M11 4h2v2h-2z"/><path stroke="none" fill="#42edca" d="M15 4h2v2h-2z"/></>}
      </g>
    </g>
    {rank >= 6 && <path fill={accent} d="M2 5h1V4h1v1h1v1H4v1H3V6H2zm19 13h1v-1h1v1h1v1h-1v1h-1v-1h-1z"/>}
  </svg>;
}
