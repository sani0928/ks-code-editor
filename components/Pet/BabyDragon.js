import { pose } from '../../lib/petAnimation';
import PixelEffects, { Breath } from './PixelEffects';
import styles from './Pet.module.css';

// Each pair is the sunlit edge and the shadow of the horns and wing membrane.
const jewels = [
  null, ['#ffb477', '#c46b48'], ['#eafaff', '#92a7cd'], ['#ffe572', '#f39731'],
  ['#71ffe9', '#129caa'], ['#81deff', '#4764e5'], ['#ff859b', '#d42961'], ['#ffe978', '#ff9b41'],
];

const ink = '#19213c';
const mint = '#68ecc8';
const jade = '#23b5ab';
const belly = '#ffeda9';

function Eye({ mood }) {
  if (mood === 'closed') return <path fill={ink} d="M16 14h1v1h4v-1h1v2h-1v1h-4v-1h-1z"/>;
  if (mood === 'happy') return <path fill={ink} d="M16 16v-2h1v-1h1v-1h2v1h1v1h1v2h-2v-2h-2v2z"/>;
  return <>
    <path fill={ink} d="M17 12h1v-1h3v1h1v5h-1v1h-3v-1h-1z"/>
    <path fill="#4388a8" d="M18 16h3v1h-3z"/>
    <path fill="white" d="M18 12h2v2h-2zm2 3h1v1h-1z"/>
    {mood === 'sad' && <path fill={ink} d="M16 11V9h2V8h2v2h-2v1z"/>}
  </>;
}

export default function BabyDragon({ rank, mood, frame }) {
  const p = pose('dragon', mood, frame);
  const [light, dark] = jewels[rank];
  const wing = rank >= 4;
  return <svg viewBox="0 0 32 32" aria-hidden="true" shapeRendering="crispEdges"
    className={styles.sprite} data-mood={mood} data-frame={frame}>
    <path fill="#15112c55" d="M4 30h21v1H4z"/>
    <g transform={`translate(${p.x} ${p.y}) rotate(${p.turn} 16 16)`}>
    {rank >= 6 && <path fill={light} opacity=".28" d="M1 11h5V6h6V3h13v4h3v5h3v12h-4v5H4v-4H0v-7h2z"/>}
    <g transform={`rotate(${p.tail * 5} 9 27)`}>
      <path fill={ink} d="M1 19h3v3h2v2h3v-2h5v8H7v-1H4v-2H2v-3H1z"/>
      <path fill={jade} d="M2 21h1v2h2v2h6v4H7v-1H4v-2H3v-2H2z"/>
      <path fill={mint} d="M3 23h1v2h3v1H4v-1H3z"/>
      <path fill={rank > 1 ? light : mint} d="M1 19h2v2H1z"/>
      {rank >= 3 && <path fill={light} d="M5 23v-2h2v3H6v-1zm3 1v-3h2v3z"/>}
    </g>
    <path fill={ink} d="M7 28v-6h2v-3h2v-3h11v5h2v6h-1v2h-2v1H10v-2z"/>
    <path fill={jade} d="M8 27v-5h2v-2h3v-2h8v4h2v5h-2v2H11v-2z"/>
    <path fill={belly} d="M15 28v-4h1v-3h6v1h1v5h-2v2h-5v-1z"/>
    <path fill="#efae64" d="M17 23h6v1h-6zm-1 3h7v1h-7z"/>
    <g transform={`rotate(${-p.wing * 10} 12 20)`}>
      {p.wing >= 2 ? <g>
        <path fill={ink} d="M12 21H7v2H4v-2H1v-6h3v-1h4v1h3z"/>
        <path fill={wing ? dark : '#318db1'} d="M2 16h3v-1h3v1h2v4H6v1H5v-1H2z"/>
        <path fill={wing ? light : mint} d="M2 16h6v1H5v2H4v-2H2z"/>
      </g> : <>
      <g transform={wing ? "translate(0 -2) scale(1 1.1)" : "translate(3 5) scale(.74)"}>
        <path fill={ink} d="M13 21h-2v1H9v-2H6v-2H3v1H2v-5H1v-3h2v1h4v1h3v2h2z"/>
        <path fill={wing ? dark : '#318db1'} d="M3 13h4v1h2v2h2v4h-1v-1H7v-2H4v-2H3z"/>
        <path fill={wing ? light : mint} d="M3 13h4v1h2v1h1v2H8v-2H6v-1H3zm3 3h1v1h1v1H7v-1H6z"/>
        {rank === 5 && <path fill="white" d="M2 12h1v-2h1v2h2v1H4v2H3v-2H2z"/>}
        {rank === 7 && <><path fill="#fa698e" d="M4 15h2v2H4zM6 17h2v2H6z"/><path fill="#50cfff" d="M8 17h2v2H8z"/></>}
      </g>
      </>}
    </g>
    <g>
      <g transform={`translate(${p.step} ${-p.left})`}>
        <path fill={ink} d="M9 26h6v1h2v3H9z"/>
        <path fill={mint} d="M10 26h4v1h1v2h-5z"/>
        <path fill={belly} d="M14 28h2v1h-2z"/>
      </g>
      <g transform={`translate(${-p.step} ${-p.right})`}>
        <path fill={ink} d="M19 27h5v1h1v2h-6z"/>
        <path fill={mint} d="M20 27h3v2h-3z"/>
        <path fill={belly} d="M22 28h2v1h-2z"/>
      </g>
    </g>
    <g transform={`translate(${Math.sign(p.paw)} ${-Math.abs(p.paw)})`}>
    <path fill={ink} d="M12 21h4v1h2v3h-4v-1h-2z"/>
    <path fill={mint} d="M13 21h2v2h2v1h-3v-1h-1z"/>
    </g>
    <g transform={`translate(${p.faceX} ${p.faceY})`}>
      {/* Swept horns, rounded forehead and a protruding snout. */}
      <path fill={ink} d="M17 7V2h3v2h2v4zM8 3h3v1h2v1h3v5h-6V8H9V6H8z"/>
      <path fill={light} d="M18 4h1v1h2v2h-3zM9 4h2v1h2v1h2v3h-4V7h-1V6H9z"/>
      <path fill={dark} d="M11 7h2v1h2v2h-4z"/>
      <path fill={ink} d="M10 10h2V8h3V6h8v1h2v2h2v5h3v1h1v5h-2v2H14v-1h-3v-2H9v-3H7v-2H5v-4z"/>
      <path fill={jade} d="M6 11h5v3h2v2h4v4h-5v-2h-2v-3H8v-2H6z"/>
      <path fill={mint} d="M10 13h1v-3h2V9h3V7h7v1h2v2h1v5h3v1h1v3h-2v2H16v-1h-2v-2h-2v-3h-2z"/>
      <path fill="#bcffe1" d="M16 8h6v1h-6zm6 1h2v1h-2z"/>
      <path fill={rank >= 3 ? light : '#b3ffcf'} d="M7 11h3v1H7zm2 1h2v1H9zm4 0h2v2h-2zm-1 3h1v1h-1z"/>
      <Eye mood={p.eyes}/>
      <path fill="#ff9093" d="M13 16h3v2h-3z"/>
      <path fill={belly} d="M19 19h3v-2h2v-1h5v1h1v2h-2v2h-9z"/>
      <path fill={ink} d="M26 16h2v1h-2z"/>
      <path fill={ink} d={mood === 'miss' ? 'M23 20v-1h5v1z' : 'M22 18h1v1h6v1h-6v-1h-1z'}/>
      <path fill="white" d="M24 20h2v1h-2z"/>
      {rank === 7 && <>
        <path fill={ink} d="M13 7V2h2v1h2V1h3v2h2V2h2v5z"/>
        <path fill={light} d="M14 4h4V2h1v2h4v2h-9z"/>
        <path fill="#f85797" d="M15 4h2v2h-2z"/><path fill="#50cfff" d="M20 4h2v2h-2z"/>
      </>}
      <Breath mood={mood} frame={frame}/>
    </g>
    {rank >= 6 && <path fill={light} d="M4 4h1V2h1v2h2v1H6v2H5V5H4zm22 21h2v-2h1v2h2v1h-2v2h-1v-2h-2z"/>}
    </g>
    <PixelEffects mood={mood} frame={frame} size={32} accent={light}/>
  </svg>;
}
