'use client';

const number = new Intl.NumberFormat('ko-KR');

export default function ChatUsage({ dailyUsage }) {
  const { usage, error, refresh } = dailyUsage;
  if (error) {
    return <button type="button" className="chat-usage" onClick={refresh}>사용량 다시 확인</button>;
  }

  return (
    <span className="chat-usage" role="status" title="옜다정답과 옜다추천이 공유하며 한국 시간 자정에 초기화됩니다.">
      {usage ? `오늘 남은 ${number.format(usage.remaining)} / ${number.format(usage.limit)}회` : '사용량 확인 중…'}
    </span>
  );
}
