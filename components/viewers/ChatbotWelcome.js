import SolvedAcLogin from '../UI/SolvedAcLogin';

export default function ChatbotWelcome({ loginAvailable }) {
  return (
    <div className="chat-history">
      <div className="chat-welcome">
        <h2>백준 풀이가 막힐 때</h2>
        <p>solved.ac로 로그인하면 내 티어에 맞는 설명과 힌트를 받을 수 있어요.</p>
        <SolvedAcLogin available={loginAvailable} />
        {!loginAvailable && <p role="status">지금은 solved.ac 로그인을 사용할 수 없어요.</p>}
        <dl className="chat-welcome-features">
          <div>
            <dt>문제 이해</dt>
            <dd>헷갈리는 조건이나 입출력을 작은 예제로 풀어 설명해요.</dd>
          </div>
          <div>
            <dt>다음 힌트</dt>
            <dd>막힌 지점에서 다음에 볼 단서를 알려줘요. 정답 가리기를 켜면 직접 풀어볼 수 있도록 힌트만 제공해요.</dd>
          </div>
          <div>
            <dt>반례 찾기</dt>
            <dd>내 코드가 놓친 조건을 작은 반례로 확인할 수 있어요.</dd>
          </div>
          <div>
            <dt>내 코드 리뷰</dt>
            <dd>코드나 예제 실행 결과를 보내면 어디부터 점검할지 함께 살펴봐요.</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
