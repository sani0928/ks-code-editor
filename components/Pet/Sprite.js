import { pose } from '../../lib/petAnimation';
import PixelEffects from './PixelEffects';
import BabyDragon from './BabyDragon';
import styles from './Pet.module.css';

const colors = ['#cd844e', '#cd844e', '#cee2ff', '#ffcf47', '#36efc3', '#69ccff', '#ff537c', '#ffda67'];

// 24 × 24 pixel grid. Feet, tail and head move on separate pivots.
export default function Sprite({ skin, rank, mood = 'idle', frame = 0 }) {
  if (skin === 'dragon') return <BabyDragon rank={rank} mood={mood} frame={frame}/>;
  const p = pose('cat', mood, frame);
  const accent = colors[rank];
  const coat = '#ffbc75';
  const shade = '#d77f57';
  const cream = '#fff3d7';
  const ink = '#262039';
  const asleep = p.eyes === 'closed';
  return <svg viewBox="0 0 24 24" aria-hidden="true" shapeRendering="crispEdges" className={styles.sprite} data-mood={mood} data-frame={frame}>
    <path fill="#17122955" d="M4 22h16v1H4z"/>
    <g transform={`translate(${p.x} ${p.y})`}>
    {rank >= 6 && <path fill={accent} opacity=".35" d="M2 10h2V6h4V3h11v3h3v6h2v6h-3v3H4v-3H0v-6h2z"/>}
    <g stroke={ink} strokeWidth="1" strokeLinejoin="round">
      <g transform={`rotate(${p.tail * 5} 7 18)`}>
        <path fill={shade} d="M8 21H4v-1H2v-2H1v-5h3v4h2v1h3z"/>
        <path fill={rank > 1 ? accent : coat} d='M1 15v-4h2v-1h2v4H3v1z'/>
      </g>
      <path fill={coat} d="M6 21v-5h2v-3h9v3h2v5z"/>
      <path fill={cream} stroke="none" d="M11 21v-4h2v-1h3v1h1v4z"/>
      <path transform={`translate(${p.step} ${-p.left})`} fill={cream} d="M7 19h4v3H6v-2h1z"/>
      <path transform={`translate(${-p.step} ${-p.right})`} fill={cream} d="M15 19h3v1h1v2h-5v-2h1z"/>
      <g transform={`translate(${p.faceX} ${p.faceY})`}>
        <g transform={`translate(0 ${p.ears})`}>
        <path fill={coat} d="M6 10V4h2v1h2v2h7V5h2V4h2v7z"/>
        <path stroke="none" fill="#fa8081" d="M7 8V6h1v1h1v1zm13 0V6h-1v1h-1v1z"/>
        </g>
        <path fill={coat} d="M6 14V9h2V7h3V6h6v1h2v2h2v5h-2v2H9v-1H7v-1z"/>
        <g stroke="none">
          <path fill={shade} d='M11 7h2v2h-2zm4 0h2v2h-2zM7 11h2v1H7z'/>
          <path fill={cream} d="M11 15v-2h2v-1h4v1h2v2z"/>
          <path fill="#fb868c" d="M8 13h2v1H8zm11 0h2v1h-2z"/>
          <path fill={ink} d={asleep ? 'M10 12h3v1h-3zm7 0h3v1h-3z' : p.eyes === 'happy'
            ? 'M10 12v-1h1v-1h1v1h1v1h-1v-1h-1v1zm7 0v-1h1v-1h1v1h1v1h-1v-1h-1v1z'
            : 'M10 10h2v3h-2zm7 0h2v3h-2z'}/>
          {!asleep && p.eyes !== 'happy' && <path fill="#fff" d="M10 10h1v1h-1zm7 0h1v1h-1z"/>}
          <path fill={ink} d={mood === 'miss' ? 'M14 14h2v1h-2z' : 'M14 13h2v1h-2z'}/>
          <path fill={ink} d="M6 13h2v1H6zm15 0h2v1h-2z"/>
        </g>
        {p.eyes === 'sad' && <path fill={coat} d="M6 9H3v3h3zM20 9h4v3h-3z"/>}
        {rank === 4 && <path fill={accent} d="M14 17l-4-2v4zm0 0 4-2v4z"/>}
        <path fill={accent} d={rank >= 5 ? 'M12 17l2-2 2 2-2 3z' : 'M13 16h3v3h-3z'}/>
        {rank === 3 && <path stroke="none" fill={cream} d="M9 8h1V7h1v1h1v1h-1v1h-1V9H9z"/>}
        {rank === 7 && <><path fill={accent} d="M10 6V2l2 2 2-3 2 3 2-2v4z"/>
          <path stroke="none" fill="#ff5685" d="M11 4h2v2h-2z"/><path stroke="none" fill="#42edca" d="M15 4h2v2h-2z"/></>}
      </g>
      {mood === 'rest' && <g transform={`translate(0 ${p.tail})`}>
        <path fill={shade} d="M3 16H1v4h2v2h14v-3H8v-1H5v-2z"/>
        <path fill={cream} d="M14 19h4v3h-4z"/>
      </g>}
      {['typing','drag','happy','level','promote'].includes(mood) && <g fill={cream}>
        {mood === 'typing' && <path fill="#9da7ca" d="M7 21h15v2H7z"/>}
        {[-1, 1].map(side => {
          const raised = p.paw > 2;
          const x = 13 + side * (raised ? 9 : 4);
          const y = raised ? 17 - p.paw : 18 + side * Math.sign(p.paw);
          return <g key={side}>
            {raised && <path fill={coat} d={`M${x} ${y + 2}h2v${18 - y}h-2z`}/>}
            <path d={`M${x - 1} ${y}h3v3h-3z`}/>
          </g>;
        })}
      </g>}
    </g>
    </g>
    {rank >= 6 && <path fill={accent} d="M2 5h1V4h1v1h1v1H4v1H3V6H2zm19 13h1v-1h1v1h1v1h-1v1h-1v-1h-1z"/>}
    <PixelEffects mood={mood} frame={frame} size={24} accent={accent}/>
  </svg>;
}
