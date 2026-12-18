import assert from 'node:assert/strict';
import { test } from 'node:test';
import { publicProfile } from '../lib/publicProfile.js';

test('profile allowlist keeps actual zeroes, distinguishes unknown days and rejects unsafe images', () => {
  const info = publicProfile({
    handle: 'sample', bio: ' 소개 ', profileImageUrl: 'https://static.solved.ac/avatar.png',
    badge: { name: '배지', imageUrl: 'javascript:alert(1)' }, class: 4, classPlus: true,
    rating: 0, solvedCount: null, currentStreak: 0, maxStreak: -1,
    metadata: { birthday: 'private' }, linkedAccounts: ['private'], ratingByVoteCount: 10,
  }, ['2026-12-18', '2026-12-19'], { days: [{ day: '2026-12-19', solvedCount: 0 }] }, null);
  assert.equal(info.bio, '소개');
  assert.equal(info.profileImageUrl, 'https://static.solved.ac/avatar.png');
  assert.deepEqual(info.badge, { name: '배지', imageUrl: null });
  assert.equal(info.rating, 0);
  assert.equal(info.solvedCount, null);
  assert.equal(info.currentStreak, 0);
  assert.equal(info.maxStreak, null);
  assert.deepEqual(info.activity.map(item => item.count), [null, 0]);
  assert.equal(info.recent, null);
  assert.doesNotMatch(JSON.stringify(info), /private|ratingByVoteCount/);
});

test('recent BOJ solves use judge IDs, KST dates, Korean titles and latest event including withdrawals', () => {
  const event = (id, type, occurredAt, ojId = 'boj') => ({
    type, occurredAt, problem: {
      problemId: 9999, judgeIds: [{ ojId, problemId: id, subId: '' }],
      titles: [{ language: 'en', title: 'Title' }, { language: 'ko', title: '제목' }],
    },
  });
  const at = '2026-12-18T15:30:00Z';
  const { recent } = publicProfile({}, [], null, { events: [
    event('1000', 'solved', at), event('1000', 'solved', at),
    event('1001', 'unsolved', at), event('1001', 'solved', '2026-12-18T10:30:00Z'),
    event('1200', 'solved', at, 'other'), event('1002', 'solved', 'invalid'), null,
  ] });
  assert.deepEqual(recent, [{ id: '1000', title: '제목', day: '2026-12-19' }]);
});
