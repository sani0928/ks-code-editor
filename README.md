# KS Code Editor

**백준 문제를 읽고, 코드를 실행하고, 틀린 이유를 찾아 복습하는 웹 에디터입니다.**

[에디터 열기](https://www.ks-code-editor.com/) · [시작 가이드](https://www.ks-code-editor.com/guide) · [기능 소개](https://www.ks-code-editor.com/about) · [v2.2 업데이트](https://www.ks-code-editor.com/updates/2.2) · [전체 업데이트](https://www.ks-code-editor.com/updates)

![윤년 문제와 Python 코드, 예제 실행 결과, 승급을 축하하는 에디터 펫을 함께 보는 KS Code Editor](update_docs/2.2/workspace.png)

## 개요

예제 두 개를 모두 통과한 윤년 판별 코드가 **1900년**도 제대로 처리할까요? KS Code Editor에서는 문제를 펼쳐 둔 채 입력을 하나 더 넣어 보고, 놓친 조건을 찾아 고친 뒤, 같은 입력을 다음 테스트에도 남길 수 있습니다.

- **처음이라면** 로그인 없이 Python으로 백준 예제를 실행해 보세요.
- **혼자 풀다가 막혔다면** 옜다힌트에서 필요한 단계만 열거나 옜다반례로 경계값을 확인하세요.
- **코딩 테스트를 준비한다면** 풀이 기록으로 다음 문제를 고르고, 시간을 정해 모의시험을 치른 뒤 오답을 다시 풀어 보세요.

> 화면은 가상 계정 `algo_sora`와 예시 AI 응답으로 구성했습니다. v2.2의 작업공간과 함께, 앞서 도입한 기능은 v2.1 화면으로 소개합니다.

## 첫 문제 풀기

1. [에디터](https://www.ks-code-editor.com/) 상단에 **1000**을 입력하고 **백준 문제 가져오기**를 누릅니다.
2. 탐색기에서 **파이쑝.py**를 열고 아래 코드를 작성합니다.

```python
a, b = map(int, input().split())
print(a + b)
```

3. **OUTPUT → 실행**을 누릅니다. 예제 입력 `1 2`에 대한 출력 `3`을 확인합니다.
4. **코드 복사 → 백준 제출**로 이동해 코드를 붙여넣고 제출합니다. 최종 채점은 백준에서 진행합니다.

| 사용 환경 | 이용할 수 있는 기능 |
| --- | --- |
| 비회원 | 문제 가져오기, 코드 편집, Python 실행, 사용자 테스트, 브라우저 저장 |
| solved.ac 회원 | JavaScript·C·C++·Java 원격 실행, 옜다 AI, 내 학습, 클라우드 저장과 기기 동기화 |
| 브론즈 이상 회원 | 에디터 펫 표시와 성장, 티어별 외형 선택 |

회원 로그인에는 **solved.ac 프로필과 풀이 기록 조회 동의**가 필요합니다. 첫 로그인 후 계정에 저장된 작업이 없다면 **브라우저 작업 가져오기**로 이어서 풀 수 있습니다.

## 문제와 코드, 테스트를 한 화면에서

백준 문제의 그림과 수식, 예제를 읽고 solved.ac 난이도와 알고리즘 분류를 확인하세요. 탭을 옆으로 끌면 문제와 코드를 나란히 볼 수 있습니다. **문제 보관함**에서는 문제별 코드와 테스트를 다시 열고, solved.ac에서 확인된 문제의 **✓ 해결** 표시를 볼 수 있습니다.

**실행** 한 번으로 백준 예제와 사용자 테스트, 목록에 추가한 AI 반례를 모두 실행합니다. 출력이 다르면 첫 차이를 확인하고 실패한 테스트만 다시 실행하세요. 정답을 아직 모르면 **기대 출력 미정**으로 추가해 실행 결과만 살펴볼 수 있습니다.

<details>
<summary>전체 테스트 화면과 언어별 실행 환경</summary>

![백준 예제와 사용자 테스트를 함께 실행한 결과](update_docs/2.1/exam/04-editor-all-tests.png)

- Python은 브라우저의 Pyodide 워커에서 실행됩니다. 준비 후 실행 시간은 5초, 표준 출력과 오류의 합계는 64 KiB까지입니다.
- JavaScript, C, C++, Java는 Piston 호환 서버에 컴파일 10초, 실행 5초를 요청합니다. 앱 서버는 최대 18초, 1 MiB까지 응답을 받습니다. 실제 제한과 중지 처리 방식은 제공자에 따라 달라질 수 있습니다.
- 예전 `input.txt`에 남긴 입력은 **사용자 테스트 추가 → 이전 입력 불러오기**로 복원할 수 있습니다.

</details>

## 옜다 AI

### 옜다반례 · 예제를 통과한 코드 점검하기

윤년 문제에서 4의 배수만 검사하면 1900년을 윤년으로 판단합니다. 하지만 100의 배수이면서 400의 배수가 아닌 해는 평년입니다. 아래 화면에서는 AI가 예상한 `0`과 코드가 출력한 `1`의 차이를 확인할 수 있습니다.

![1900년을 입력해 옜다반례의 예상 출력 0과 실제 출력 1을 비교한 화면](update_docs/2.2/counterexample/compare.png)

**OUTPUT → 옜다반례**에서 새 입력을 찾거나 저장된 반례를 다시 실행하세요. 옜다평가와 옜다반례는 같은 문제의 반례를 공유합니다. **테스트에 추가**하면 코드를 고친 뒤에도 같은 조건을 검사할 수 있습니다. 검증되지 않은 AI 예상 출력은 오답 판정에 사용하지 않습니다.

### 옜다힌트 · 정답을 열기 전에 한 단계씩

문제 이해 → 풀이 방향 → 알고리즘 → 의사코드 → 정답 순으로 필요한 만큼만 도움을 받습니다. 코드를 첨부하면 현재 코드에 맞는 실행 결과 중 실패 사례를 우선해 최대 4건을 함께 보냅니다.

### 옜다추천 · 다음에 풀 문제 고르기

“BFS를 처음 연습할 만한 문제를 추천해 줘”처럼 질문하세요. 기본으로 이미 해결한 문제를 제외하며 추천 카드에서 바로 문제를 열 수 있습니다.

### 옜다평가 · 실행 결과로 풀이 돌아보기

실행·로직·효율·가독성 네 항목의 점수와 감점 이유를 살펴보세요. 실패한 테스트를 펼쳐 기대 출력과 실제 출력이 어디서 달라졌는지 확인할 수 있습니다.

<details>
<summary>힌트, 추천, 평가 화면 보기</summary>

![옜다힌트 3단계에서 풀이에 필요한 알고리즘 확인](update_docs/2.1/exam/05-editor-step-hint.png)

![너비 우선 탐색을 연습할 문제를 난이도별로 추천한 화면](update_docs/2.1/learning/05-bfs-recommendations.png)

![옜다평가에서 미로 탐색의 기대 출력과 실제 출력 비교](update_docs/2.1/evaluation/02-evaluation-mismatch.png)

</details>

상단 **AI 일일 한도**는 남은 횟수와 전체 한도를 표시합니다. 네 가지 옜다 AI와 AI 커리큘럼이 한도를 공유하며 한국 시간 자정에 초기화됩니다. 옜다반례는 새로 탐색할 때만 AI 한도 1회를 사용합니다.

## 내 학습

**더보기 → 내 학습**에서 이번 달에 공부한 날과 해결한 문제를 확인하세요. 에디터에서 시도한 기록과 solved.ac의 해결 기록을 구분해 볼 수 있습니다.

![월간 학습 달력과 알고리즘별 기록이 있는 내 학습 대시보드](update_docs/2.1/learning/01-learning-dashboard.png)

| 탭 | 할 수 있는 일 |
| --- | --- |
| 대시보드 | 월간 달력, 연속 학습일, 알고리즘별 기록과 최근 시도한 문제를 확인합니다. |
| 학습 목표 | 이번 주에 풀 문제 수를 정하고 위젯과 앱 내 알림을 따로 설정합니다. |
| 오답노트 | 실패한 테스트에서 **오답 기록**을 눌러 메모와 복습일을 남기고, 같은 입력으로 재도전합니다. |
| 커리큘럼 | 목표 티어와 공부할 시간을 정해 4주 계획을 만듭니다. 해결과 복습 진행률을 확인한 뒤 **주차 완료**로 확정합니다. |
| 프로필 | 티어와 레이팅, 스트릭, 최근 해결 문제를 확인합니다. 상단 **@아이디**로 바로 열 수 있습니다. |

<details>
<summary>주간 목표와 오답 재도전 화면 보기</summary>

![이번 주 목표 5문제 중 4문제를 해결한 화면](update_docs/2.1/learning/02-weekly-goal.png)

![같은 입력을 두 풀이에 실행해 출력이 3에서 4로 바뀐 과정](update_docs/2.1/learning/03-review-notebook.png)

</details>

## 모의시험

**더보기 → 모의시험**에서 문제 번호, 제한 시간, 언어와 코드 템플릿을 선택합니다. 다시 볼 문제에 별표를 남기고, 종료 후 문제별 답안을 복습하세요. 시험을 접어도 시간은 계속 흐릅니다. 작성한 답안 수는 정답 수와 다르며 백준으로 자동 제출되지 않습니다.

![제한 시간 안에 미로 탐색을 풀며 예제 출력을 확인하는 모의시험](update_docs/2.1/exam/02-exam-in-progress.png)

## 에디터 펫

**더보기 → 에디터 펫**에서 아기 드래곤이나 아기 고양이를 선택하세요. OUTPUT 위를 걷다가 코드를 작성하거나 테스트를 통과하면 반응합니다. 학습과 쓰다듬기로 보상을 받고, 레벨이 오르거나 티어가 바뀌면 말풍선으로 축하해 줍니다.

| 외형과 설정 | 성장과 장식 |
| --- | --- |
| ![아기 드래곤의 등급별 외형](update_docs/2.2/pet/dragon.png) | ![아기 고양이의 성장 보상과 장식](update_docs/2.2/pet/cat.png) |
| 내 티어를 자동으로 반영하거나 이미 해금한 외형을 착용합니다. | 스킨별로 이름을 정할 수 있고 레벨과 친밀도는 두 스킨이 공유합니다. |

## 작업 저장과 기기 동기화

**더보기 → 데이터 관리**에서 필요한 작업을 선택하세요.

| 메뉴 | 언제 사용하나요? |
| --- | --- |
| 동기화 | 다른 기기에서 풀이를 이어가거나 회원 설정, 학습 자료, 펫의 저장 상태를 확인할 때 사용합니다. 대화 동기화는 기기별로 직접 켭니다. |
| 작업공간 이력 | 이 브라우저에 남은 최근 작업을 비교하거나 이전 버전으로 돌아갑니다. 계정별로 최대 20개까지 보관합니다. |
| 백업·복원 | 작업공간을 JSON 파일로 내려받거나 다시 엽니다. 학습 기록과 모의시험은 이 파일에 포함되지 않습니다. |

저장 충돌이 생기면 **작업 선택**에서 두 버전을 비교합니다. 어느 쪽을 남길지 확실하지 않다면 먼저 두 사본을 모두 내려받으세요.

<details>
<summary>저장 실패, 구버전 작업과 백업 파일 복구 방법</summary>

- 구버전 초안에 문제 보관함 정보가 없고 클라우드에 저장된 풀이가 있으면, **작업 선택**에서 두 버전을 확인할 때까지 자동 저장을 멈춥니다. 현재 작업으로 덮어쓰면 기존 클라우드 보관함도 교체됩니다.
- JSON 가져오기와 새 클라우드 저장은 기본 파일과 보관한 풀이를 합쳐 파일 이름을 200개까지 허용합니다. 기본 파일을 추가하면 한도를 넘는 기존 작업은 저장된 파일만 엽니다. 마지막 탭을 닫으면 기존 파일을 다시 선택합니다.
- 이런 기존 클라우드 작업을 교체할 때는 먼저 저장을 마쳐 주세요. **작업공간 이력**에서 서버가 같은 계정의 원본임을 확인한 직전 버전을 복원할 수 있습니다. 서버의 인증 비밀키가 바뀌거나 복원 기록이 없는 경우에도 **선택한 버전 내려받기**로 보관할 수 있습니다. JSON을 다시 가져올 때는 일반 파일 제한이 적용됩니다.
- 비회원은 5 MB가 넘는 백업도 열 수 있지만 브라우저 저장 공간이 부족하면 자동 저장이 실패할 수 있으니 원본 파일을 보관하세요.
- 저장에 실패하면 **다시 저장**을 누르거나 연결이 회복될 때까지 기다리세요. 브라우저 저장 공간까지 부족하면 페이지를 닫기 전에 **현재 작업 JSON 내려받기**로 백업하세요. 회원 초안은 로그인 상태를 확인한 뒤 같은 계정에서만 다시 엽니다.
- 작업 형식 오류로 저장이 멈춰도 **현재 작업 JSON 내려받기**로 현재 편집본을 보관할 수 있습니다. 탭의 세션 저장소에 사본이 남은 경우 새로고침 뒤 **이전 미저장본 내려받기**로도 받을 수 있습니다. 형식과 파일 수를 확인한 뒤 다시 가져오세요.

</details>

## 편집기 설정과 단축키

- **더보기 → 편집기 설정**에서 자동완성, 언어별 코드 템플릿, 사용자 스니펫과 Vim 모드를 설정합니다.
- **style.css** 옆의 Dark / Light로 테마를 전환하거나 파일에서 색상을 직접 조절합니다.
- 모바일은 문제, 코드, 실행 결과, 힌트, 추천 화면을 전환하고 코드 화면에서 편집 보조 키를 사용할 수 있습니다.

| 단축키 | 동작 |
| --- | --- |
| `Ctrl + Enter` / `⌘ + Enter` | 전체 테스트 실행 또는 중지 |
| `Ctrl + S` | 현재 코드 파일 내려받기 |
| `Ctrl + Z` | 실행 취소 |
| `Ctrl + Shift + Z` / `Ctrl + Y` | 다시 실행 |
| `Ctrl + 휠` | 에디터 확대·축소 |

## 개발과 운영

Next.js 16과 React 19 기반으로 Monaco Editor, Pyodide, PostgreSQL을 사용합니다. 관리자는 **admin.html**에서 회원별 사용량과 최근 접속, AI 모델별 요청과 토큰, 코드 실행 성공률과 서비스 상태를 확인할 수 있습니다.

<details>
<summary>로컬 설치, 환경 변수, Railway 배포와 관리자 설정</summary>

### 필수 요구사항
- Node.js 24 LTS
- npm

### 설치

```bash
# 저장소 클론
git clone https://github.com/sani0928/ks-code-editor.git

# 디렉토리 이동
cd ks-code-editor

# 의존성 설치
npm ci
```

필요한 기능에 맞춰 프로젝트 루트의 `.env.local`에 값을 설정하세요. 인증 정보는 서버 환경 변수로만 지정합니다.

| 환경 변수 | 용도 |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | 운영 사이트 주소. 예시 `https://ks-code-editor.com` |
| `GOOGLE_SITE_VERIFICATION`, `NAVER_SITE_VERIFICATION` | 선택. 운영 소유 확인용 HTML 태그에서 content 값만 각각 지정 |
| `NEXT_PUBLIC_GOOGLE_TAG_MANAGER_ID` | 선택. Railway `production`에서 GA4 연결에 사용할 `GTM-` 컨테이너 ID |
| `OPENAI_API_KEY` | 옜다힌트·옜다추천·옜다평가·옜다반례·AI 커리큘럼 요청에 사용 |
| `OPENAI_CHAT_MODEL` | 옜다힌트와 옜다추천에 사용할 모델 ID. 설정 예시 `gpt-6-luna` |
| `SOLVED_AC_CLIENT_ID`, `SOLVED_AC_CLIENT_SECRET` | solved.ac v4 앱 인증. 앱은 [solved.ac Backstage](https://backstage.solved.ac/ko/developer/apps)에서 등록 |
| `SOLVED_AC_REDIRECT_URI` | Backstage에 등록한 OAuth 콜백 전체 주소. 로컬 예시는 `http://localhost:3000/api/auth/solved-ac/callback` |
| `DATABASE_URL` | 회원, 세션, 계정 작업공간, 풀이 기록 연결, 일일 사용량과 모델별 토큰을 저장하는 PostgreSQL 연결 주소 |
| `ONLINECOMPILER_API_KEY` | OnlineCompiler.io에서 발급한 서버용 키. 설정하면 JavaScript·C·C++·Java 실행에 이 서비스를 사용 |
| `PISTON_EXECUTE_URL` | 운영자가 제공하는 Piston 호환 실행 API의 전체 URL |
| `PISTON_API_TOKEN` | 인증된 실행 API의 토큰. 토큰만 설정하면 Piston 공개 실행 주소를 사용 |
| `PISTON_C_VERSION`, `PISTON_CPP_VERSION`, `PISTON_JAVA_VERSION`, `PISTON_JAVASCRIPT_VERSION` | 선택. 실행 서비스에 설치된 런타임 버전 지정 |

백준 문제 조회와 브라우저 Python 실행은 로그인 없이 이용할 수 있습니다. 로그인 후 원격 실행은 횟수 제한 없이 이용할 수 있습니다. 관리자 대시보드의 **코드 실행**은 브라우저 Python과 원격 실행을 합산합니다. 로그인한 사용자의 실행은 계정별 통계에 반영하며, 비회원 Python 실행은 전체 합계에 포함합니다. AI는 한도를 차감한 뒤 응답을 중지하거나 오류가 발생해도 해당 요청이 사용량에 포함됩니다.

로컬에서 로그인을 검증할 때는 테스트용 PostgreSQL의 연결 주소를 설정하고 `npm run db:migrate`를 실행합니다. Backstage에 로컬 콜백을 등록하고 그 주소와 같은 호스트 및 포트에서 사이트를 엽니다. [solved.ac 개발자 문서](https://backstage.solved.ac/ko/developer/docs)

옜다힌트과 옜다추천의 모델을 바꾸려면 로컬 `.env.local`이나 Railway의 해당 환경 **Variables**에서 `OPENAI_CHAT_MODEL`을 변경합니다. 로컬은 개발 서버를 다시 시작하고, Railway는 변경 사항을 배포해 적용합니다. 옜다평가는 `gpt-6-luna`를 사용합니다.

OnlineCompiler.io를 사용하려면 [API 키 발급 페이지](https://api.onlinecompiler.io/)에서 키를 만들고 Railway의 `develop` 환경에서 해당 서비스의 **Variables**에 `ONLINECOMPILER_API_KEY`로 등록한 뒤 배포합니다. 네 언어의 실행을 검증한 후 `production` 서비스에 운영용 키를 등록합니다. 코드와 표준 입력은 해당 서비스로 전송됩니다. 서비스는 실행 이력의 코드, 입력, 출력을 최대 365일 보관하며 이 API의 컴파일 오류는 표준 오류에 표시됩니다. [개인정보 처리방침](https://onlinecompiler.io/privacy) · [Piston 호환 API 명세](https://onlinecompiler.io/docs/piston)


### 실행

```bash
# 개발 서버 실행
npm run dev

# 프로덕션 빌드
npm run build

# 프로덕션 서버 실행
npm start
```

브라우저에서 [http://localhost:3000](http://localhost:3000)을 열어 사용할 수 있습니다. 좁은 화면에서는 문제·코드·실행 결과·힌트를 화면 위 버튼으로 전환합니다.

`npm run lint`와 `npm test`로 변경 사항을 검사할 수 있습니다.

### Railway 배포

> **2026-12-19 검색 주소 정책** · 아래 기존 절차 중 메타데이터와 루트 리디렉션 항목은 [새 운영 기준](#검색-공개-문서와-전환-측정)으로 대체한다. canonical은 환경 변수와 무관하게 www로 고정한다. 비www 전체 포워딩은 설정하지 않는다. 기존 초안과 로그인 쿠키가 남아 있는 루트는 해당 호스트에서 직접 열려야 한다.

| Railway 환경 | GitHub 브랜치 | 용도 |
| --- | --- | --- |
| `develop` | `develop` | 개발 배포 및 기능 검증 |
| `production` | `main` | `www.ks-code-editor.com` 운영 배포 |

변경 사항을 `develop`에 푸시하고 Railway 개발 주소에서 먼저 검증합니다. 확인이 끝나면 `develop`을 `main`에 병합하고 운영 주소에서 변경된 기능을 다시 확인합니다. [Railway 환경 설정](https://docs.railway.com/environments)

1. 각 Railway 환경의 서비스를 위 표의 브랜치에 연결합니다. 빌더는 Railpack을 사용하며, [`railpack.json`](railpack.json)의 시작 명령이 Railway가 제공하는 `PORT`에서 앱을 엽니다. Variables에 `RAILPACK_NODE_NPM_INSTALL=npm ci`를 추가하면 잠금 파일대로 설치합니다.
2. 챗봇, solved.ac, 원격 실행에 필요한 서버 변수를 환경별 서비스에 등록합니다. Service Settings의 Healthcheck Path는 `/api/health`로 설정합니다. 이 경로는 Next.js 응답을 확인하며 외부 API를 호출하지 않습니다.
3. `develop` 서비스의 **Settings → Networking → Public Networking → Generate Domain**에서 만든 공개 주소로 `/api/health`, 백준 1000번 조회, Python 실행을 확인합니다. 서비스 변수를 설정했다면 챗봇, 프로필 조회, JavaScript·C·C++·Java 실행도 확인합니다. `NEXT_PUBLIC_SITE_URL`을 비워두면 빌드 시점의 Railway 공개 도메인을 사이트 메타데이터에 사용합니다. 첫 배포 뒤 공개 도메인을 만들었다면 다시 배포합니다.
4. 운영 전환 시 Railway에서 `NEXT_PUBLIC_SITE_URL=https://www.ks-code-editor.com`을 설정해 배포합니다. **Public Networking → Custom Domain**에 `www.ks-code-editor.com`을 등록하고 Railway가 표시하는 `CNAME`과 소유권 검증용 `TXT`를 DNS에 추가합니다. Railway 대시보드에서 도메인 검증이 완료되면 운영 주소의 HTTPS와 주요 기능을 확인합니다. 같은 운영 주소를 쓰면 브라우저에 저장된 코드와 입력을 계속 읽을 수 있습니다. [Railway 도메인 설정](https://docs.railway.com/networking/domains/working-with-domains)
5. 가비아 DNS 관리툴에 유지할 기존 레코드와 Railway 레코드를 등록합니다. `www`의 CNAME은 Railway 대상 하나를 등록하고 대상 값 끝에는 마침표를 붙입니다. `https://ks-code-editor.com`은 HTTPS를 지원하는 리디렉션 서비스를 사용해 경로와 쿼리 문자열을 유지한 채 `https://www.ks-code-editor.com`으로 보냅니다. 가비아 기본 포워딩은 HTTP만 지원합니다. [가비아 DNS 레코드 설정](https://customer.gabia.com/faq/detail/287/1201) · [가비아 포워딩 안내](https://customer.gabia.com/faq/detail/959/6128)
6. 가비아 도메인 통합 관리툴에서 Vercel 네임서버를 가비아 네임서버로 변경합니다. 외부에서 새 네임서버, 운영 주소의 HTTPS 및 `/api/health`, 루트 주소의 `www` 리디렉션을 확인합니다. 검증이 끝나면 Vercel 프로젝트의 Git 연동을 해제하고 프로젝트를 정리합니다. [가비아 네임서버 변경](https://customer.gabia.com/faq/detail/963/2665)

#### Google 검색 및 방문 분석

> 아래 초기 설치 기록을 적용하기 전에 [현재의 태그 설정과 중복 방지 절차](#검색-공개-문서와-전환-측정)를 확인한다. 운영에서 자동 페이지 조회와 맞춤 이벤트를 중복으로 보내지 않는다.

1. [Search Console](https://search.google.com/search-console)에서 **도메인** 속성 `ks-code-editor.com`을 추가합니다. Google이 표시한 `google-site-verification=…` 값을 가비아 DNS의 새 `TXT` 레코드에 넣고 호스트는 `@`로 지정합니다. 소유권 확인을 마친 뒤 **Sitemaps**에서 `https://www.ks-code-editor.com/sitemap.xml`을 제출합니다. [소유권 확인](https://support.google.com/webmasters/answer/9008080?hl=ko) · [사이트맵 제출](https://support.google.com/webmasters/answer/7451001?hl=ko)
2. [Google Analytics](https://analytics.google.com/)에서 `https://www.ks-code-editor.com`을 웹 스트림으로 추가합니다. [태그 관리자](https://tagmanager.google.com/)의 컨테이너에서 **Google 태그**를 만들고, 웹 스트림의 `G-` 측정 ID와 **초기화 - 모든 페이지** 트리거를 지정합니다. 방문과 유입 경로만 집계하려면 웹 스트림의 향상된 측정을 끈 상태에서 태그를 미리보기로 확인하고 게시합니다. [GA4 웹 스트림 설정](https://support.google.com/analytics/answer/9304153?hl=ko) · [태그 관리자 설정](https://support.google.com/tagmanager/answer/9442095?hl=ko)
3. Google Analytics와 쿠키 사용을 사이트의 개인정보처리방침에 공개한 뒤, Railway 운영 에디터 서비스에 `NEXT_PUBLIC_SITE_URL=https://www.ks-code-editor.com`과 `NEXT_PUBLIC_GOOGLE_TAG_MANAGER_ID=GTM-…`를 설정하고 새로 빌드해 배포합니다. 개발 환경에서는 이 변수를 설정하지 않습니다. 운영 사이트를 열어 GA4 **실시간**에서 첫 방문을 확인합니다. 두 도구를 한곳에서 보려면 GA4 **관리 → 제품 링크 → Search Console 링크**에서 도메인 속성과 웹 스트림을 연결합니다. [Google Analytics 약관](https://marketingplatform.google.com/about/analytics/terms/kr/) · [Railway 변수](https://docs.railway.com/variables) · [Search Console 연결](https://support.google.com/analytics/answer/10737381?hl=ko)

#### Railway에서 solved.ac 로그인 설정

1. Railway `develop`에 PostgreSQL을 추가하고 에디터 서비스의 Variables에 해당 DB의 `DATABASE_URL`을 참조 변수로 연결합니다. 서비스 이름이 `Postgres`일 때 참조 값은 `${{Postgres.DATABASE_URL}}`입니다. 운영 환경은 별도 PostgreSQL을 사용합니다. [Railway PostgreSQL 설정](https://docs.railway.com/databases/postgresql)
2. Backstage의 OAuth Redirect URI에 Railway 개발 주소 뒤에 `/api/auth/solved-ac/callback`을 붙인 전체 주소를 등록합니다. 같은 값을 에디터의 `SOLVED_AC_REDIRECT_URI`에 저장합니다. 운영 콜백은 `https://www.ks-code-editor.com/api/auth/solved-ac/callback`입니다. 로그인은 등록한 주소의 호스트에서 시작합니다. [solved.ac 개발자 문서](https://backstage.solved.ac/ko/developer/docs)
3. 에디터 서비스 Settings의 **Pre-deploy Command**를 `npm run db:migrate`로 지정하고 개발 환경에 배포합니다. 로그인 후 새로고침, 프로필 조회, 챗봇 답변, 로그아웃을 차례로 확인합니다. 검증 후 운영 환경에도 같은 순서로 적용합니다. [Railway Pre-deploy Command](https://docs.railway.com/deployments/pre-deploy-command)

#### 관리자 대시보드

1. 새 버전을 시작하기 전에 배포 환경에서 `npm run db:migrate`를 실행해 [코드 실행 사용량 집계](db/007_code_execution_usage.sql), [모니터링 테이블](db/008_monitoring.sql), [AI 토큰 구간](db/011_monitoring_ai_tokens.sql), [세션과 최근 접속](db/012_session_activity.sql)을 포함한 [전체 마이그레이션](db)을 순서대로 적용합니다. [지표 정의와 점검 방법](db/monitoring.md)에서 비용 및 서비스 상태 설정을 확인합니다.
2. 관리자 본인이 solved.ac로 가입한 뒤 PostgreSQL에서 해당 회원의 `members.is_admin`을 `true`로 설정합니다. `solved_ac_id`는 회원의 고정 숫자 ID입니다. 아래 ID는 예시입니다.

   ```sql
   UPDATE members SET is_admin = true WHERE solved_ac_id = 12345;
   ```

3. 다시 로그인하거나 새로고침 후 Explorer의 **admin.html**을 엽니다. 오늘·일주일·한달·전체 탭에서 AI별 요청 횟수와 토큰을 숫자와 막대로 비교할 수 있습니다. 회원은 권한과 사용 기록 여부로 필터링하고, 요청·토큰·최근 로그인 등으로 정렬할 수 있습니다. 모델별 내역에는 사용량이 없는 기능도 표시됩니다. AI 기능은 회원별 일일 한도를 공유합니다. 토큰은 OpenAI가 사용량을 반환한 경우에 집계됩니다.
4. **최근 접속**은 로그인과 이후 활동을 포함합니다. **최근 로그인**은 solved.ac 로그인에 성공한 시각입니다. 최근 접속순으로 정렬할 수 있고, 조회 시점 기준 상대 시간 위에 마우스를 올리거나 Enter·터치로 펼치면 한국 시각이 보입니다. 과거 방문 날짜만 남아 있으면 날짜만 표시하고, 기록이 없으면 ‘미기록’으로 표시합니다.

## 기술 스택

- **프레임워크**: [Next.js](https://nextjs.org/) 16
- **UI 라이브러리**: [React](https://react.dev/) 19
- **에디터**: [Monaco Editor](https://microsoft.github.io/monaco-editor/)
- **드래그 앤 드롭**: [react-dnd](https://react-dnd.github.io/react-dnd/)
- **Python 실행**: [Pyodide](https://pyodide.org/)
- **HTML 파싱**: [cheerio](https://cheerio.js.org/)
- **LangChain**: [LangChain](https://langchain.com/)
- **데이터베이스**: [PostgreSQL](https://www.postgresql.org/)

</details>

<details>
<summary>검색 공개 문서와 전환 측정</summary>

## 검색 공개 문서와 전환 측정

루트는 에디터를 바로 열며 공개 문서는 `/about`, `/features/test-cases`, `/features/ai-hint`, `/features/ai-review`, `/features/recommendation`, `/features/mock-exam`, `/features/learning`, `/guide`, `/updates`, `/updates/{버전}`이다. 새 글은 [업데이트 등록 규칙](update_docs/README.md)을 따르면 공개 페이지와 버전 링크, 캡처, 사이트맵에 자동 반영된다. 빌드 후 원문과 변경 이력을 유지한다. 공개 이미지 경로는 `/screens/{버전}/{상대 PNG 경로}`다.

### 운영 적용 후 검색 등록

1. www 운영 주소에서 홈과 공개 문서의 HTML 원본을 확인한다. 대표 주소는 `https://www.ks-code-editor.com`이다. Railway 개발 도메인과 프리뷰에는 `noindex, nofollow`가 있어야 한다. 외부 프록시가 Host를 바꾸거나 HTML을 다른 호스트와 공유하지 않는지 확인한다.
2. [Google 소유권 확인](https://support.google.com/webmasters/answer/9008080?hl=ko)에서 기존 속성을 먼저 확인한다. 도메인 속성은 DNS로 검증한다. www URL 접두어 속성에서 HTML 태그를 쓰는 경우에만 `GOOGLE_SITE_VERIFICATION`에 content 값만 설정한다. [네이버 웹마스터 도구](https://searchadvisor.naver.com/guide/seo-basic-intro)에는 www 호스트를 등록하고 `NAVER_SITE_VERIFICATION`에 content 값만 설정한다. 운영 서비스에서 설정을 반영하고 홈페이지 원본 head의 두 태그를 대조한 다음 각 서비스에서 확인한다. 검증 값은 유지한다.
3. [Google 사이트맵](https://support.google.com/webmasters/answer/7451001?hl=ko)과 네이버의 사이트맵 제출 목록에 `https://www.ks-code-editor.com/sitemap.xml`이 있는지 확인하고, 없을 때 제출한다. URL 검사로 홈, 소개, 가이드, 기능 1개, 버전 글과 PNG의 수집 가능 여부를 기록한다. 등록, 마지막 수집, 선택된 canonical, 색인 완료는 별개로 기록한다.
4. 비www의 기존 브라우저 작업은 해당 주소에서 JSON 백업 후 www에서 복원하고 내용을 대조한다. 미동기화 초안과 로그인 쿠키에 대한 이관 절차가 마련되기 전에는 도메인 전체 전달을 설정하지 않는다. www에서 시작한 실제 OAuth와 기존 비www 세션의 동작도 운영 승인 후 별도로 확인한다.

### 전환 측정과 해석

- 운영에만 `NEXT_PUBLIC_GOOGLE_TAG_MANAGER_ID`를 설정하고 다시 빌드한다. 개인정보 고지와 동의 구성을 확인한다. [GTM 데이터 영역](https://developers.google.com/tag-platform/tag-manager/datalayer)에서 `landing_page`와 `page_path` 변수 두 개를 만들고, 아래 여섯 이름만 맞는 맞춤 이벤트 트리거를 만든다. GA4 이벤트 태그는 해당 이벤트 이름을 그대로 쓰고 두 경로 변수만 전달한다. 두 경로는 이벤트 범위 맞춤 측정기준으로 등록한다.
- Google 태그에서 자동 page_view와 향상된 측정, 임의 URL·폼·DOM 변수 수집을 끈다. 기존 모든 페이지 태그와 중복 여부를 확인한다. 기본 페이지 주소·리퍼러도 앱에서 설정한 정규 경로와 허용 검색 출처만 사용하는지 미리보기와 실제 요청에서 확인한다. GTM 컨테이너에 별도 태그가 있으면 앱의 필터를 우회할 수 있다. 승인 전에는 게시하지 않는다.
- `public_page_view`는 문서별 첫 열람, `editor_start`는 세션과 작업공간 확인 후 에디터 진입, `problem_loaded`는 사용자가 선택한 문제의 정상 반영, `first_run`은 실행기가 처음 성공을 반환한 경우다. 출력 일치나 백준 채점은 조건이 아니다. 복원용 자동 조회와 취소·컴파일 오류·실행 실패는 해당 성공 이벤트에서 제외한다.
- `sign_up`은 회원 행과 세션을 새로 만든 로그인, `login`은 기존 회원의 새 로그인이다. 권한만 연결하거나 세션을 갱신해도 로그인으로 세지 않는다. URL의 auth 파라미터로 판정하지 않는다. 사용자·코드·입력·문제 번호·OAuth 값·임의 쿼리와 UTM은 전송하지 않는다.
- GTM 미리보기와 GA4 DebugView에서 문서 → 에디터 → 문제 → 일괄 실행 → 새로고침, 신규·기존 회원과 관리자 시나리오를 각각 확인한다. 실제 수신을 검증한 뒤 [GA4 주요 이벤트](https://support.google.com/analytics/answer/13128484?hl=ko)로 `first_run`과 `sign_up`을 표시한다. `login`은 별도 집계한다.
- 첫 유입 경로와 중복 방지는 동일 출처의 탭 세션 기준이다. 문서는 경로마다 한 번, 나머지는 종류마다 한 번이다. 새 탭·다른 호스트·다른 기기는 연결하지 않는다. 세션 저장 차단, 태그 차단, 확인 실패, 로그인 뒤 장시간 지연 등은 누락을 만들 수 있다. GA4 세션이나 순회원 수와 동일한 수치로 해석하지 않는다.
- 배포일을 제외하고 같은 요일 구성을 가진 28일씩 비교한다. Search Console에서는 같은 국가·기기 조건에서 KS Code Editor, kscode, ks editor 등 브랜드 변형을 제외한 공개 검색어의 노출·클릭을 집계한다. 비공개 검색어의 의도는 추정하지 않는다. 검색 유입 GA4 탐색에서는 `landing_page`별로 첫 페이지의 `public_page_view`가 있는 세션 중 이후 `first_run`에 도달한 세션 비율과 `sign_up`에 도달한 세션 비율을 각각 계산한다. 최초 문서는 `page_path = landing_page`로 제한하고 홈 직접 진입은 `editor_start`를 기준으로 따로 본다. 문제 불러오기 없이 실행한 경우도 있어 순차 퍼널의 이탈은 별도로 해석한다. 분자·분모와 측정 누락을 병기하고, 기준 구간에 이벤트가 없으면 첫 28일을 기준선으로 삼는다.

</details>

## 버전 히스토리

### v 1.1 (2025-12-09)
- **에디터 그룹 너비 조절**: 두 개의 에디터 그룹 사이에 슬라이더를 추가하여 너비를 자유롭게 조절할 수 있습니다
- **코드 자동 저장**을 추가해 작성한 코드를 같은 브라우저에서 복원할 수 있게 했습니다.
- **디지털 시계**: OUTPUT 패널 헤더 우측에 현재 시간(AM/PM 00:00:00 형식)이 실시간으로 표시됩니다
- **뮤직 플레이어**: 코딩을 하며 집중하기 좋은 무드의 곡들을 감상할 수 있도록 뮤직 플레이어를 추가했습니다.
- **html 렌더링 방식 변경**: 기존 iframe 독립 컨텍스트으로 보여주던 html 미리보기 기능을 Shadow DOM 방식으로 변경하여 실제 html/css를 직접 파싱하였습니다. 이를 통해 재로딩을 거쳐야했던 iframe 오버헤드를 제거하고, Shadow DOM 업데이트로 구조를 단순화하였습니다. 또한 에디터 그룹 너비 조정 중 마우스가 iframe 영역에 들어가면 마우스 이벤트를 가로채는 문제를 해결하고, CSS 파일(`style.css`) 자동 연동으로 코드의 직관성을 향상하였습니다.

### v 1.2 (2025-12-13)
- GPT-4o mini를 사용하는 **옜다힌트**을 추가했습니다. 문제 풀이, 코드 리뷰, 정답 가리기를 지원했습니다.
- **html 미리보기 가독성 개선**: 문자 정렬 및 색상을 수정하여 가독성을 향상했습니다.
- **style.css 변수 재조정**: 변수를 디테일하게 세분화해 더욱 다양한 커스텀 테마 조절이 가능하게 수정하였습니다.
- **C, C++, Java 코드 실행 기능 추가**: C, C++, Java 코드를 실행할 수 있게 되었습니다.
- **테마 토글 기능 추가**: Dark/Light 기본 테마를 추가하였습니다.
- **코드 최적화**: 중복된 함수를 통합하고, 불필요한 레거시 코드를 제거하였습니다.

### v 2.0 (2026-11-22)

- **solved.ac 로그인과 클라우드 작업공간**을 추가했습니다. PostgreSQL에 계정과 작업을 자동 저장하고, 첫 로그인 이후 기존 브라우저 작업을 가져올 수 있습니다. 저장본이 다를 때 지금 작업을 JSON으로 내려받고, 필요할 때 다시 열 수 있습니다.
- **옜다힌트 AI**에 티어별 실시간 설명, 문제 이해·다음 힌트·반례 찾기 모드, 코드·실행 결과 첨부, 수식 표시를 적용했습니다. 같은 브라우저에서 문제별 최근 대화를 다시 열고, 예시 질문을 클릭해 바로 보낼 수 있습니다.
- **옜다추천 AI**를 추가했습니다. 풀이 기록을 연결하면 풀고 싶은 문제의 조건을 자연어로 질문할 수 있고, **푼 문제 제외**는 기본으로 켜져 있습니다.
- **옜다평가**를 추가했습니다. 문제와 실행 결과를 기준으로 실행·로직·효율·가독성 점수와 코멘트를 보여주고, 평가 결과를 브라우저에 저장합니다.
- **AI 사용량**은 계정당 기본 하루 50회로 통합했습니다. 관리자는 Explorer의 `admin.html`에서 기간별·계정별 요청과 토큰, 모델별 통계를 확인하고 회원별 AI 한도를 조정할 수 있습니다.
- **문제와 프로필 HTML**을 편집 중인 소스에 맞춰 격리된 프레임에 표시합니다. solved.ac 조회를 v4로 전환하고, 문제 미리보기에 그림·수식·알고리즘 분류, 프로필에 최근 풀이 활동을 추가했습니다.
- **코드 실행**은 Python 웹 워커와 JavaScript·C·C++·Java 원격 실행을 지원합니다. 컴파일 오류와 실행 오류를 구분하며, 백준 예제의 기대 출력과 실제 출력을 비교할 수 있습니다.
- **편집 화면**에 모바일 화면 전환, 키보드로 움직일 수 있는 분할 핸들, 중복 탭 방지, 24시간제 시계를 적용했습니다. 링크 공유용 썸네일도 추가했습니다.
- **배포 환경**을 Vercel에서 Railway로 옮기고 `develop`과 `main`을 각각 개발과 운영 환경에 연결했습니다. Node.js 24, Next.js 16, React 19로 갱신하고 `/api/health`, 사이트맵, Google 태그 관리자 설정을 추가했습니다.

### v 2.1 (2026-12-18)

- **전체 테스트 실행**으로 코드 실행 방식을 통합했습니다. OUTPUT의 **실행**을 누르면 백준 예제와 사용자 테스트, 추가한 AI 반례를 한 번에 실행합니다. 직접 입력은 **사용자 테스트 추가**에서 관리하고, 실행을 중지하거나 실패한 테스트만 다시 실행할 수 있습니다.
- **실행 결과**에서 각 테스트를 펼쳐 기대 출력과 실제 출력의 첫 차이를 확인할 수 있습니다. 오답 기록은 테스트 이름 옆에, 출력과 오류 복사는 각 내용의 제목 옆에 배치했습니다. 뮤직 플레이어는 OUTPUT 헤더 오른쪽으로 옮겼습니다.
- **작업공간 이력과 문제 보관함**을 추가했습니다. 문제별 코드와 테스트를 다시 열고, 저장본 간 차이를 비교해 이전 버전을 복원할 수 있습니다. 저장에 실패하면 재시도할 수 있고, 충돌한 두 작업은 각각 내려받을 수 있습니다. JSON 파일은 **데이터 관리 → 백업·복원** 메뉴에서 관리합니다.
- **옜다평가**에서 실제 테스트 결과와 AI의 추론을 구분하고, 감점 근거와 평가에 빠진 자료를 표시합니다. AI가 제안한 반례는 현재 코드로 실행하거나 테스트에 추가할 수 있습니다.
- **옜다힌트 AI**에 5단계 힌트를 도입했습니다. 마지막 단계에서 확인을 거쳐 정답을 공개합니다. **옜다추천 AI**는 난이도별 추천 이유를 보여주고, 최근에 해결했거나 대화에서 이미 추천한 문제의 중복을 줄였습니다.
- **코드 편집기**에서 파일을 추가하거나 이름을 바꾸고, 언어별 템플릿과 사용자 스니펫을 관리할 수 있습니다. Monaco 자동완성, Vim 모드와 모바일 편집 보조 키를 추가하고 좁은 화면의 메뉴와 분할 보기를 개선했습니다.
- **내 학습**에서 월별 풀이 활동과 연속 학습일을 확인할 수 있습니다. 오답노트에 실패한 코드와 테스트를 함께 기록하고, 원본을 유지한 채 재도전할 수 있습니다. 맞춤형 커리큘럼은 완료한 주차를 유지하면서 일정을 조정하거나 남은 계획을 다시 제안받을 수 있습니다.
- **주간 학습 목표**를 설정하면 이번 주에 해결한 문제 수와 복습 기록, 알고리즘 유형별 이정표를 확인할 수 있습니다. 목표 위젯과 앱 내 알림은 각각 선택해 켤 수 있습니다.
- **모의시험**에서 제한 시간을 정해 여러 문제를 풀고 종료 후 답안을 복습할 수 있습니다. 새로고침해도 답안과 남은 시간이 복원되며, 시험 화면을 접어도 시간은 계속 흐릅니다.
- **관리자 대시보드**에 서비스 모니터링을 추가했습니다. 방문 활동, 문제 조회 실패율, 언어별 실행 성공률, AI 요청과 오류, 외부 서비스 상태를 확인할 수 있습니다. 기간 선택과 새로고침 버튼은 회원 사용량 탭과 같은 디자인으로 통일했습니다.

### v 2.2 (2026-12-19)

- **옜다반례**가 예제에서 놓친 경계값과 예외 입력을 찾습니다. 옜다평가와 반례를 공유하고, 현재 코드로 실행한 뒤 사용자 테스트에 추가할 수 있습니다.
- **에디터 펫**으로 아기 드래곤과 아기 고양이를 추가했습니다. solved.ac 브론즈 이상 회원은 티어별 외형을 선택하고 학습과 쓰다듬기로 레벨과 친밀도를 높일 수 있습니다. 스킨별 이름과 설정은 기기 간에 동기화됩니다.
- **내 학습**의 AI 커리큘럼에 문제별 진행률을 표시합니다. 이미 해결한 문제는 문제 제목과 문제 보관함에서 확인할 수 있습니다.
- **로그인과 데이터 관리**를 개선했습니다. 로그인할 때 풀이 기록을 연결하면 옜다추천에서 바로 사용할 수 있습니다. 저장 충돌이 생기면 두 작업을 비교하고 각각 백업할 수 있습니다.
- **AI 일일 한도**를 헤더에 게이지로 표시합니다. 원격 실행 장애가 발생해도 옜다평가에서 실행 점수를 제외한 코드 분석을 받을 수 있습니다.

[v2.2 업데이트 자세히 보기](https://www.ks-code-editor.com/updates/2.2)

## 문의

문의사항이나 피드백이 있으시면 아래 이메일로 연락해주세요.
> **이메일**: [kksan12@gmail.com](mailto:kksan12@gmail.com)
