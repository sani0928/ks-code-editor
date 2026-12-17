export const monitoringFixture = {
  period: { days: 7, timeZone: 'Asia/Seoul', from: '2026-12-12', to: '2026-12-18' },
  execution: [
    { language: 'cpp', provider: 'piston', success: 95, failed: 5, cancelled: 2, avgMs: 184 },
    { language: 'python', provider: 'pyodide', success: 8, failed: 2, cancelled: 1, avgMs: 0 },
    { language: 'java', provider: 'onlinecompiler', success: 0, failed: 0, cancelled: 4, avgMs: null },
  ],
  ai: [
    { feature: 'chatbot', requests: 10, errors: 1, avgMs: 2200, inputTokens: 1000, cachedTokens: 200, outputTokens: 100, estimatedUsd: 0.0026 },
    { feature: 'evaluation', requests: 2, errors: 0, avgMs: 1100, inputTokens: 450, cachedTokens: 0, outputTokens: 100, estimatedUsd: null },
    { feature: 'recommendation', requests: 4, errors: 2, avgMs: null, inputTokens: null, cachedTokens: null, outputTokens: null, estimatedUsd: null },
  ],
  pricingAsOf: '2026-12-01',
  problems: { requests: 20, errors: 2, avgMs: 160 },
  activity: {
    dau: 12, wau: 38, returning: 15, eligible: 40,
    scope: '세션을 확인한 로그인 회원만 포함 (관리자·비회원 제외)',
    definition: 'DAU는 오늘, WAU는 오늘 포함 최근 7일의 고유 회원 수입니다. 직전 7일 방문자 중 이번 7일에도 방문한 비율입니다.',
  },
  dependencies: [
    { name: 'DB', status: 'ok', latencyMs: 17, checkedAt: '2026-12-17T15:00:00Z' },
    { name: '원격 실행', status: 'degraded', latencyMs: 1502, checkedAt: '2026-12-17T15:00:00Z' },
    { name: 'AI', status: 'error', latencyMs: 42, checkedAt: '2026-12-17T15:00:00Z' },
    { name: '문제 조회', status: 'unknown', latencyMs: null, checkedAt: null },
  ],
  notes: ['Python 실행에는 비회원 3건이 포함됩니다.', '원격은 제공자 응답 수신까지, Python은 준비부터 종료까지, AI는 요청별 모델 호출 시간 합계입니다.'],
};
