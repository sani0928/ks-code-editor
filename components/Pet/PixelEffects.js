function Star({ x, y, color, big }) {
  return <path transform={`translate(${x} ${y})`} fill={color}
    d={big ? 'M-1-3h2v2h2v2H1v2h-2V1h-2v-2h2z' : 'M0-1h1v1h1v1H1v1H0V1h-1V0h1z'}/>;
}

export function Breath({ mood, frame }) {
  const i = frame % 8;
  if (mood === 'miss') return <g fill="#818598" opacity={1 - i / 10}>
    <path transform={`translate(${31 + i} ${19 - i * 2})`} d="M0 0h2v-1h2v1h1v2H4v1H1V2H0z"/>
    {i > 2 && <path fill="#b2b1be" d={`M${30 + i} ${25 - i * 2}h3v3h-3z`}/>}
  </g>;
  if (!['running','happy'].includes(mood) || i === 0) return null;
  const large = mood === 'happy';
  const x = 30 + (large ? Math.max(0, i - 2) * 2 : i % 4);
  return <g transform={`translate(${x} ${19 - (large ? i : i % 4)})`}>
    <path fill="#ff653b" d={large ? 'M0 0h2v-2h3v-2h2v2h2v5H7v2H4V3H2V2H0z' : 'M0 0h2v-2h2v-1h1v5H2V1H0z'}/>
    <path fill="#ffe96c" d={large ? 'M2 0h3v-1h2v3H4V1H2z' : 'M1 0h3v1H1z'}/>
    <path fill="#ffbc36" d={`M${i + 1} -5h1v2h-1z`}/>
  </g>;
}

export default function PixelEffects({ mood, frame, size, accent }) {
  const f = frame;
  if (mood === 'rest') return <path fill="#90bafa" transform={`translate(${size - 6 + (f % 3)} ${10 - f})`}
    d="M0 0h5v2H4v1H3v1H2v1h3v1H0V4h1V3h1V2h1V1H0z"/>;
  if (mood === 'pat') return <path fill="#ff6799" transform={`translate(${size - 6} ${4 - f})`}
    d="M0 0h2v1h1V0h2v3H4v1H3v1H2V4H1V3H0z"/>;
  if (mood === 'typing' || (mood === 'running' && size === 24)) {
    return <Star x={size - 2} y={3 + f % 3} color="#ffd669" big={f % 4 === 1}/>;
  }
  if (!['happy','level','promote'].includes(mood)) return null;
  const color = mood === 'promote' ? accent : '#ffe676';
  return <>
    {mood === 'promote' && f > 2 && f < 9 &&
      <path fill={color} opacity=".5" d={`M0 ${size - f * 3}h${size}v2H0z`}/>}
    {[0, 1, 2, 3].map(i => <Star key={i} color={i % 2 ? color : '#fff9db'}
      x={i % 2 ? size - 2 + f % 3 : 2 - f % 3} y={size - (f * 3 + i * 8) % (size + 4)}
      big={(f + i) % 4 === 0}/>)}
  </>;
}
