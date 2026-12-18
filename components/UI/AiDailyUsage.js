'use client';

const number = new Intl.NumberFormat('ko-KR');

export default function AiDailyUsage({ dailyUsage }) {
  const { usage, error, refresh } = dailyUsage;
  if (error) {
    return <button type="button" className="workspace-ai-usage" onClick={refresh}>일일 AI 한도 다시 확인</button>;
  }

  return (
    <span className="workspace-ai-usage" role="status" title="옜다정답, 옜다추천, 옜다평가와 AI 커리큘럼이 공유하며 매일 자정에 초기화됩니다.">
      {usage ? `일일 AI 한도: ${number.format(usage.remaining)} / ${number.format(usage.limit)}회 남음` : '일일 AI 한도 확인 중…'}
    </span>
  );
}
