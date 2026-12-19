export const actions = {
  idle: '대기', walk: '걷기', dash: '달리기', rest: '잠들기',
  typing: '코드 작성', running: '실행 중', happy: '전체 통과', miss: '실패',
  pat: '쓰다듬기', drag: '드래그', level: '레벨업', promote: '티어 승급',
};

export const frameMs = 100;
export const sleepAfter = 60000;
export const frameCount = action => ['level', 'promote', 'idle', 'rest'].includes(action) ? 12 : 8;

export function travel(previous, random = Math.random) {
  const action = previous !== 'idle' ? 'idle' : random() < .23 ? 'dash' : 'walk';
  const loops = action === 'dash' ? 2 : 2 + Math.floor(random() * 4);
  return { action, ticks: frameCount(action) * loops, turn: random() < .35 };
}

// Pixel offsets in the native 24px cat and 32px dragon grids.
const bob = [0, 1, 2, 1, 0, 1, 2, 1];
const stride = [0, 1, 2, 1, 0, -1, -2, -1];
const flap = [0, 1, 2, 3, 2, 1, 0, 0];
const leap = [0, -1, 2, 5, 6, 5, 2, 0];
const burst = [0, -1, 0, 3, 6, 8, 8, 7, 5, 2, 0, 0];

export function pose(skin, action, index) {
  const dragon = skin === 'dragon';
  const f = index % frameCount(action);
  const i = f % 8;
  const swing = stride[i];
  const p = { x: 0, y: 0, faceX: 0, faceY: 0, turn: 0, ears: 0, wing: 0, tail: 0,
    left: 0, right: 0, step: 0, paw: 0, eyes: 'open' };
  switch (action) {
    case 'idle':
      p.faceY = f >= 4 && f <= 8 ? -1 : 0;
      p.ears = f === 3 || f === 5 ? 1 : 0;
      p.wing = f >= 5 && f <= 7 ? 1 : 0;
      p.eyes = f === 9 ? 'closed' : 'open';
      p.tail = f < 8 ? swing : 0;
      break;
    case 'walk':
      p.step = swing;
      p.y = bob[i] === 2 ? -1 : 0;
      p.faceX = dragon ? Math.sign(swing) : 0;
      p.left = Math.max(0, swing);
      p.right = Math.max(0, -swing);
      p.wing = bob[i];
      p.tail = -swing;
      break;
    case 'dash':
      p.y = dragon ? -3 - swing : -leap[i];
      p.faceX = 1;
      p.wing = (i * 2) % 4 + (i % 4 === 1 ? 1 : 0);
      p.left = p.right = dragon ? 1 : Math.sign(leap[i]);
      p.step = dragon ? -1 : -swing;
      p.tail = 2 + swing;
      break;
    case 'rest':
      p.eyes = 'closed';
      p.faceY = (dragon ? 6 : 4) + (f < 5 ? 1 : 0);
      p.faceX = dragon ? -2 : -1;
      p.wing = 3;
      p.tail = f < 5 ? -1 : 0;
      break;
    case 'typing':
      p.faceY = dragon ? 1 + bob[i] : Math.floor(bob[i] / 2);
      p.faceX = dragon ? 1 : 0;
      p.paw = swing;
      p.ears = i % 2;
      p.tail = -swing;
      break;
    case 'running':
      p.faceX = dragon ? Math.sign(swing) : 0;
      p.faceY = -bob[i];
      p.tail = swing * 2;
      p.wing = flap[i];
      p.ears = i === 2 || i === 6 ? 1 : 0;
      break;
    case 'happy':
      p.eyes = 'happy';
      p.y = dragon ? -leap[i] - 1 : -leap[i];
      p.wing = flap[i];
      p.paw = Math.max(0, leap[i]);
      p.tail = swing;
      break;
    case 'miss':
      p.eyes = 'sad';
      p.ears = Math.min(3, i);
      p.faceY = Math.min(2, i);
      p.tail = -Math.min(2, i);
      p.wing = Math.min(3, i);
      break;
    case 'pat':
      p.eyes = dragon ? 'closed' : 'happy';
      p.faceX = swing;
      p.faceY = -bob[i];
      p.wing = [0, 2, 3, 1][i % 4];
      p.tail = -swing;
      break;
    case 'drag':
      p.y = -3;
      p.faceY = -1;
      p.left = dragon ? swing : -1;
      p.right = dragon ? -swing : -1;
      p.wing = flap[i];
      p.paw = swing;
      p.tail = swing;
      p.ears = 2;
      break;
    case 'level':
      p.y = -burst[f];
      p.turn = dragon ? Math.min(8, Math.max(0, f - 2)) * 45 : 0;
      p.eyes = f >= 3 && f < 10 ? 'happy' : 'open';
      p.paw = burst[f];
      p.tail = swing;
      break;
    case 'promote':
      p.y = -Math.round(burst[f] / 2);
      p.eyes = f < 5 ? 'closed' : 'happy';
      p.faceY = f < 5 ? 2 : -1;
      p.wing = f < 5 ? 3 : 0;
      p.paw = f < 5 ? 0 : 5;
      p.tail = swing;
      break;
  }
  return p;
}
