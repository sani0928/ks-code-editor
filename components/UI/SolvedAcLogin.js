export default function SolvedAcLogin({ available, pending = false }) {
  if (available) {
    return <a className="solved-ac-login" href="/api/auth/solved-ac">solved.ac 로그인</a>;
  }

  return (
    <button type="button" className="solved-ac-login" disabled
      title={pending ? undefined : '현재 로그인을 사용할 수 없습니다.'}>
      {pending ? '로그인 확인 중…' : 'solved.ac 로그인'}
    </button>
  );
}
