export default function SolvedAcLogin({ available, compact, pending = false, connectSolves = false }) {
  const label = compact ? '로그인' : connectSolves ? 'solved.ac 로그인 및 풀이 기록 연결' : 'solved.ac 로그인';
  if (available) {
    const href = connectSolves ? '/api/auth/solved-ac?purpose=recommendation' : '/api/auth/solved-ac';
    return <a className="solved-ac-login" href={href}>{label}</a>;
  }

  return (
    <button type="button" className="solved-ac-login" disabled
      title={pending ? undefined : '현재 로그인을 사용할 수 없습니다.'}>
      {pending ? '로그인 확인 중…' : label}
    </button>
  );
}
