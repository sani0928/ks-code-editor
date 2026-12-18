/* eslint-disable @next/next/no-html-link-for-pages -- Full navigations recheck the session and reset per-document GTM state. */
import { pageMetadata } from '../../../lib/publicSite';
import { guides, screenshotPath } from '../../../lib/featureGuides';
import { Capture } from '../Guide';
import styles from '../public.module.css';

const demo = guides['test-cases'];
export const metadata = pageMetadata('/guide', '백준 1000번 A+B 파이썬 실행과 제출 방법',
  '설치 없이 백준 1000번을 가져와 Python으로 두 수를 더하고, 예제 출력 3을 확인한 뒤 코드를 복사해 백준에 제출하는 첫 연습입니다.', screenshotPath(demo));

export default function FirstProblem() {
  return (
    <article className={styles.article}>
      <p className={styles.label}>첫 실행 가이드 · Python</p>
      <h1>백준 1000번 A+B를 파이썬으로 풀어 보기</h1>
      <p className={styles.lead}>공백으로 나뉜 두 정수를 읽고 그 합을 한 줄로 출력해 봅니다. 예제 실행까지는 프로그램 설치도, 로그인도 필요 없어요.</p>
      <a className={styles.action} href="/#problem">문제 번호 입력하기 →</a>
      <h2>1. 문제 번호로 가져오기</h2>
      <p>에디터 상단에 <strong>1000</strong>을 입력하고 <strong>가져오기</strong>를 누르세요. A+B의 예제 입력은 <code>1 2</code>, 기대 출력은 <code>3</code>입니다. 문제를 읽고 코드 탭으로 옮겨 주세요.</p>
      <h2>2. Python 파일에 두 줄 작성하기</h2>
      <p>파일 목록에서 <strong>파이쑝.py</strong>를 여세요. 저장할 풀이가 이미 있다면 새 .py 파일을 만드세요. 입력 한 줄을 공백으로 나눈 다음 각각 정수로 바꿔 더합니다.</p>
      <pre dir="ltr"><code>{'a, b = map(int, input().split())\nprint(a + b)'}</code></pre>
      <h2>3. 실행하고 출력 비교하기</h2>
      <p><strong>실행</strong>을 누르면 예제 입력이 코드에 전달됩니다. 실제 출력이 <code>3</code>인지 확인하세요. <code>12</code>라면 숫자 대신 문자열을 이어 붙였을 수 있어요. 위 코드의 <code>int</code>를 확인하세요.</p>
      <aside>사용자 테스트에 입력 <code>4 5</code>와 기대 출력 <code>9</code>를 추가하고 다시 실행해 보세요. <a href="/features/test-cases">실패한 항목만 다시 실행하는 방법</a>도 있습니다.</aside>
      <Capture src={screenshotPath(demo)} width={demo.size[0]} height={demo.size[1]} caption="전체 테스트 화면 예시 · 가상 계정으로 여러 입력을 함께 비교한 모습입니다." />
      <h2>4. 코드 복사 후 백준에서 제출하기</h2>
      <p><strong>코드 복사</strong>를 누른 뒤 <strong>백준 제출</strong>에서 백준 계정으로 로그인합니다. Python 3을 선택하고 복사한 코드를 붙여 넣어 직접 제출하세요. 예제 통과 후에도 백준의 전체 채점 결과를 확인해야 합니다.</p>
      <a href="https://www.acmicpc.net/submit/1000" target="_blank" rel="noopener noreferrer">백준 1000번 제출 화면 열기 ↗</a>
      <p>제출 전에 풀이 방향을 다시 생각해 보고 싶다면 <a href="/features/ai-hint">단계별 힌트</a>를 살펴보세요.</p>
    </article>
  );
}
