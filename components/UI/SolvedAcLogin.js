import Skeleton from './Skeleton.js';

export default function SolvedAcLogin({ available, compact, pending = false, returnToRecommendation = false }) {
  const label = compact ? '로그인' : 'solved.ac 로그인';
  if (available) {
    const href = returnToRecommendation ? '/api/auth/solved-ac?purpose=recommendation' : '/api/auth/solved-ac';
    return <a className="solved-ac-login" href={href}
      title="로그인하려면 프로필과 풀이 기록 조회 권한이 필요합니다.">{label}</a>;
  }

  return (
    <button type="button" className="solved-ac-login" disabled
      title={pending ? undefined : '현재 로그인을 사용할 수 없습니다.'}>
      {pending ? <Skeleton variant="inline" label="로그인 확인 중" /> : label}
    </button>
  );
}
