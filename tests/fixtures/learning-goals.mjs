export const initialSettings = { enabled: false, weeklyTarget: 3, showWidget: false, notificationsEnabled: false };
export const activeSettings = { enabled: true, weeklyTarget: 3, showWidget: true, notificationsEnabled: true };

const monday = {
  weekStart: '2026-12-28', weekEnd: '2027-01-03',
  solvedCount: 0, reviewCount: 0, coverage: 'complete', milestones: [],
  nextAction: { kind: 'practice', label: '연습 문제 한 개 열기' }, notice: null,
};

export const goalProgress = {
  sunday: {
    ...monday, weekStart: '2026-12-21', weekEnd: '2026-12-27',
    solvedCount: 2, reviewCount: 1,
    milestones: [
      { id: 'graph', title: '그래프 유형 첫 해결', description: 'solved.ac에서 그래프 문제 해결을 확인했어요.', date: '2026-12-24' },
      { id: 'review', title: '오답 복습 완료', description: '저장해 둔 오답을 다시 풀었어요.', date: '2026-12-26' },
    ],
    nextAction: { kind: 'review', label: '저장한 오답 한 문제 복습하기' },
    notice: '이번 주에는 저장한 오답 한 문제부터 이어서 풀어 보세요.',
  },
  monday,
  partial: {
    ...monday, solvedCount: 1, reviewCount: 2, coverage: 'partial',
    nextAction: { kind: 'recommend', label: '추천 문제 한 개 보기' },
  },
  partialUnknown: { ...monday, solvedCount: null, coverage: 'partial' },
  unavailable: { ...monday, solvedCount: null, reviewCount: 2, coverage: 'unavailable' },
  reached: { ...monday, solvedCount: 5, reviewCount: 1, notice: '이번 주 목표를 달성했어요.' },
};
