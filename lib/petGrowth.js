import { skins } from './editorPet.js';

export const rewards = {
  study: { label: '오늘의 첫 학습', xp: 10, bond: 2 },
  streak: { label: '3일 이상 연속 학습', xp: 5, bond: 2 },
  weekly: { label: '주간 목표 달성', xp: 30, bond: 5 },
  pat: { label: '쓰다듬기', xp: 0, bond: 1 },
};

export const accessories = {
  none: { label: '없음', bond: 0 },
  sprout: { label: '새싹', bond: 1 },
  heart: { label: '하트', bond: 10 },
  star: { label: '별빛', bond: 30 },
};

export function inventory(bond) {
  return Object.keys(accessories).filter(id => bond >= accessories[id].bond);
}

export function growthSummary(xp, bond, recent = []) {
  return { level: Math.floor(xp / 50) + 1, xp, bond, owned: inventory(bond), recent };
}

export function customization(value, owned, previous = {}) {
  const { name = '', accessory = 'none' } = value ?? {};
  if (typeof name !== 'string' || name.length > 12 || /[\p{Cc}\p{Cf}]/u.test(name)
    || !owned.includes(accessory)) return null;
  const supplied = value?.names;
  if (supplied !== undefined && (!supplied || typeof supplied !== 'object' || Array.isArray(supplied))) return null;
  const names = {};
  for (const key of Object.keys(skins)) {
    const saved = previous?.names?.[key] ?? (previous?.skin === key ? previous.name : '') ?? '';
    const text = key === value?.skin ? name : supplied && Object.hasOwn(supplied, key) ? supplied[key] : saved;
    if (typeof text !== 'string' || text.length > 12 || /[\p{Cc}\p{Cf}]/u.test(text)) return null;
    names[key] = text.trim();
  }
  return { name: name.trim(), names, accessory };
}
