'use client';

import Skeleton from './Skeleton.js';
import { ProgressBar } from './Controls';

const number = new Intl.NumberFormat('ko-KR');

export default function AiDailyUsage({ dailyUsage }) {
  const { usage, error, refresh } = dailyUsage;
  if (error) {
    return <button type="button" onClick={refresh}>AI 일일 한도 재시도</button>;
  }
  if (!usage) return <span className="workspace-ai-usage"><Skeleton variant="inline" label="AI 일일 한도 확인 중" /></span>;

  const { remaining, limit } = usage;
  const ratio = limit > 0 ? Math.min(1, Math.max(0, remaining / limit)) : 0;
  const tone = ratio >= 0.6 ? 'green' : ratio >= 0.2 ? 'orange' : 'red';
  return (
    <span className="workspace-ai-usage" data-tone={tone} role="status"
      title="일일 AI 잔여 한도 · 옜다힌트, 옜다추천, 옜다평가, 옜다반례와 AI 커리큘럼이 공유하며 매일 자정에 초기화됩니다.">
      <span>AI 일일 한도</span>
      <ProgressBar className="workspace-ai-track" role="meter" label="일일 AI 잔여 한도" ratio={ratio}
        description={`${limit}회 중 ${remaining}회 남음`} />
      <span aria-hidden="true">{number.format(remaining)}/{number.format(limit)}</span>
    </span>
  );
}
