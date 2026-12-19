export const ranks = ['Unrated', '브론즈', '실버', '골드', '플래티넘', '다이아몬드', '루비', '마스터'];
export const skins = { dragon: '아기 드래곤', cat: '아기 고양이' };
export const defaults = { skin: 'dragon', fixed: 0, desktop: true, mobile: false, motion: true };

export function petRank(tier) {
  return Number.isInteger(tier) && tier >= 0 && tier <= 31 ? Math.ceil(tier / 5) : null;
}

export function petStars(tier) {
  return petRank(tier) && tier < 31 ? '★'.repeat((tier - 1) % 5 + 1) : '';
}

export function petSettings(value, peak) {
  if (!value || !Object.hasOwn(skins, value.skin) || typeof value.skin !== 'string'
    || !Number.isInteger(value.fixed) || value.fixed < 0 || value.fixed > peak
    || ['desktop', 'mobile', 'motion'].some(key => typeof value[key] !== 'boolean')) return null;
  const { skin, fixed, desktop, mobile, motion } = value;
  return { skin, fixed, desktop, mobile, motion };
}

export function reaction(results) {
  const fresh = results.filter(row => !row.stale);
  if (fresh.some(row => ['cancelled', 'pending', 'running'].includes(row.status))) return 'idle';
  if (fresh.some(row => ['failed', 'error'].includes(row.status))) return 'miss';
  if (fresh.length && fresh.every(row => row.status === 'passed')) return 'happy';
  return 'idle';
}
