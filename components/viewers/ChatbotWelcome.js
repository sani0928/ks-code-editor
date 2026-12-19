import SolvedAcLogin from '../UI/SolvedAcLogin';

export default function ChatbotWelcome({ loginAvailable }) {
  return (
    <div className="chat-history">
      <div className="chat-welcome">
        <h2>백준 풀이가 막힐 때</h2>
        <p>solved.ac로 로그인하면 내 티어에 맞는 설명과 힌트를 받을 수 있어요.</p>
        <SolvedAcLogin available={loginAvailable} />
        <dl className="chat-welcome-features">
          <div>
            <dt>문제 이해</dt>
            <dd>헷갈리는 조건이나 입출력을 작은 예제로 풀어 설명해요.</dd>
          </div>
          <div>
            <dt>다음 힌트</dt>
            <dd>막힌 지점에서 다음에 볼 단서를 알려줘요. 5단계에서 직접 열기 전까지 정답을 가려요.</dd>
          </div>
          <div>
            <dt>반례 질문</dt>
            <dd>놓친 조건을 대화로 짚어 봐요. 반례를 직접 실행하려면 OUTPUT의 옜다반례를 열어 주세요.</dd>
          </div>
          <div>
            <dt>실행 결과 점검</dt>
            <dd>코드나 예제 실행 결과를 보내면 어디부터 점검할지 함께 살펴봐요.</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
