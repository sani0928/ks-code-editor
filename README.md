# KS Code Editor
[https://ks-code-editor.com](https://ks-code-editor.com)

백준(BOJ) 문제 풀이를 위한 웹 기반 코드 에디터입니다. Monaco Editor를 기반으로 하며, 문제 정보 자동 불러오기, 코드 실행, 프로필 조회 등 다양한 기능을 제공합니다.

![KS Code Editor 이전 버전 화면](screenshot/251211.png)

## 주요 기능

### 에디터 기능
- **Monaco Editor 기반**: VS Code와 동일한 편집 경험
- **다중 파일 편집**: 여러 파일을 동시에 편집할 수 있는 탭 시스템
- **구문 강조**: 다양한 프로그래밍 언어 지원
- **자동 완성**: IntelliSense 기반 코드 자동 완성
- **코드 폴딩**: 코드 블록 접기/펼치기
- **탭 드래그 앤 드롭**: 탭을 드래그하여 에디터 그룹 간 이동
- **에디터 그룹**: 여러 에디터를 나란히 배치하여 작업, 너비 조절 가능

### 백준 문제 풀이
- **문제 자동 불러오기**: 백준에서 문제와 입출력 예제를 가져오고, 앱 인증이 설정되면 solved.ac v4에서 난이도를 조회
- **문제 미리보기**: HTML 형식으로 문제 내용 확인 (탭 더블 클릭으로 전환)
- **예제 실행**: 실행 패널에서 예제 입력을 선택하고 기대 출력과 실제 출력을 비교
- **백준 제출 연동**: 코드를 클립보드에 복사하고 백준 제출 페이지로 이동

### AI 챗봇 (옜다정답 AI)
- **맞춤형 도움**: solved.ac로 로그인하면 본인의 티어에 맞춘 설명과 힌트를 받을 수 있습니다.
- **정답 가리기 모드**: 서버가 단계별 힌트 중심으로 답하도록 챗봇 지침을 구성

### 유저 프로필
- **solved.ac 로그인**: 처음 로그인하면 에디터 계정이 생성되며, solved.ac 아이디가 변경되어도 같은 계정으로 로그인됩니다.
- **프로필 미리보기**: HTML 형식으로 프로필 확인 (탭 더블 클릭으로 전환)

### 커스터마이징
- **Dark/Light 테마**: 주변 환경에 맞춘 기본 테마 설정
- **커스텀 테마**: CSS 변수를 통한 세부 테마 설정
- **테마 저장**: 로그인하면 `style.css`를 계정 작업공간에 저장합니다. 비로그인 작업은 브라우저에 저장합니다.

### 코드 실행
- **Python**: Pyodide를 브라우저 워커에서 실행하고 실행 중지 지원
- **JavaScript, C, C++, Java**: solved.ac 로그인 후 설정된 Piston 호환 서버에서 원격 실행
- **입력 파일**: 저장된 `input.txt`에서 표준 입력을 읽고 컴파일·실행 오류 및 출력 표시

### 데이터 저장
- **자동 저장**: 파일 내용, 탭 상태, 에디터 그룹 등 자동 저장
- **클라우드 작업공간**: 로그인하면 코드, `input.txt`, 편집한 문제 HTML과 문제 정보, `style.css`, 열린 탭과 그룹을 PostgreSQL에 저장합니다. 계정의 첫 작업공간에서 **브라우저 작업 가져오기**를 누르면 브라우저에 있던 작업을 불러올 수 있습니다. 저장 충돌이 나면 서버 작업과 브라우저 초안 중 이어갈 작업을 고릅니다.
- **브라우저 저장**: 비로그인 작업, 같은 브라우저에서 복원하는 챗봇 대화, 아직 서버에 저장되지 않은 계정별 초안을 보관합니다.

## 시작하기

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
| `NEXT_PUBLIC_GOOGLE_TAG_MANAGER_ID` | 선택. Railway `production`에서 GA4 연결에 사용할 `GTM-` 컨테이너 ID |
| `OPENAI_API_KEY` | 옜다정답 AI 요청에 사용 |
| `OPENAI_CHAT_MODEL` | 챗봇에 사용할 모델 ID. 현재 사용 모델은 `gpt-6-luna` |
| `SOLVED_AC_CLIENT_ID`, `SOLVED_AC_CLIENT_SECRET` | solved.ac v4 앱 인증. 앱은 [solved.ac Backstage](https://backstage.solved.ac/ko/developer/apps)에서 등록 |
| `SOLVED_AC_REDIRECT_URI` | Backstage에 등록한 OAuth 콜백 전체 주소. 로컬 예시는 `http://localhost:3000/api/auth/solved-ac/callback` |
| `DATABASE_URL` | 회원, 세션, 계정 작업공간, 일일 사용량을 저장하는 PostgreSQL 연결 주소 |
| `ONLINECOMPILER_API_KEY` | OnlineCompiler.io에서 발급한 서버용 키. 설정하면 JavaScript·C·C++·Java 실행에 이 서비스를 사용 |
| `PISTON_EXECUTE_URL` | 운영자가 제공하는 Piston 호환 실행 API의 전체 URL |
| `PISTON_API_TOKEN` | 인증된 실행 API의 토큰. 토큰만 설정하면 Piston 공개 실행 주소를 사용 |
| `PISTON_C_VERSION`, `PISTON_CPP_VERSION`, `PISTON_JAVA_VERSION`, `PISTON_JAVASCRIPT_VERSION` | 선택. 실행 서비스에 설치된 런타임 버전 지정 |

백준 문제 조회와 브라우저 Python 실행은 로그인 없이 이용할 수 있습니다. 챗봇은 계정당 기본 하루 50회까지 이용할 수 있고 한국 시간 자정에 한도가 초기화됩니다. 원격 실행은 로그인 후 횟수 제한 없이 이용할 수 있습니다. 외부 서비스에 보내기로 확정한 요청을 1회로 집계하며 실행 오류나 응답 중단도 집계에 포함됩니다.

로컬에서 로그인을 검증할 때는 테스트용 PostgreSQL의 연결 주소를 설정하고 `npm run db:migrate`를 실행합니다. Backstage에 로컬 콜백을 등록하고 그 주소와 같은 호스트 및 포트에서 사이트를 엽니다. [solved.ac 개발자 문서](https://backstage.solved.ac/ko/developer/docs)

모델을 바꾸려면 로컬 `.env.local`이나 Railway의 해당 환경 **Variables**에서 `OPENAI_CHAT_MODEL` 값을 변경합니다. 로컬은 개발 서버를 다시 시작하고, Railway는 변경 사항을 배포해 적용합니다.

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

1. [Search Console](https://search.google.com/search-console)에서 **도메인** 속성 `ks-code-editor.com`을 추가합니다. Google이 표시한 `google-site-verification=…` 값을 가비아 DNS의 새 `TXT` 레코드에 넣고 호스트는 `@`로 지정합니다. 소유권 확인을 마친 뒤 **Sitemaps**에서 `https://www.ks-code-editor.com/sitemap.xml`을 제출합니다. [소유권 확인](https://support.google.com/webmasters/answer/9008080?hl=ko) · [사이트맵 제출](https://support.google.com/webmasters/answer/7451001?hl=ko)
2. [Google Analytics](https://analytics.google.com/)에서 `https://www.ks-code-editor.com`을 웹 스트림으로 추가합니다. [태그 관리자](https://tagmanager.google.com/)의 컨테이너에서 **Google 태그**를 만들고, 웹 스트림의 `G-` 측정 ID와 **초기화 - 모든 페이지** 트리거를 지정합니다. 방문과 유입 경로만 집계하려면 웹 스트림의 향상된 측정을 끈 상태에서 태그를 미리보기로 확인하고 게시합니다. [GA4 웹 스트림 설정](https://support.google.com/analytics/answer/9304153?hl=ko) · [태그 관리자 설정](https://support.google.com/tagmanager/answer/9442095?hl=ko)
3. Google Analytics와 쿠키 사용을 사이트의 개인정보처리방침에 공개한 뒤, Railway 운영 에디터 서비스에 `NEXT_PUBLIC_SITE_URL=https://www.ks-code-editor.com`과 `NEXT_PUBLIC_GOOGLE_TAG_MANAGER_ID=GTM-…`를 설정하고 새로 빌드해 배포합니다. 개발 환경에서는 이 변수를 설정하지 않습니다. 운영 사이트를 열어 GA4 **실시간**에서 첫 방문을 확인합니다. 두 도구를 한곳에서 보려면 GA4 **관리 → 제품 링크 → Search Console 링크**에서 도메인 속성과 웹 스트림을 연결합니다. [Google Analytics 약관](https://marketingplatform.google.com/about/analytics/terms/kr/) · [Railway 변수](https://docs.railway.com/variables) · [Search Console 연결](https://support.google.com/analytics/answer/10737381?hl=ko)

#### Railway에서 solved.ac 로그인 설정

1. Railway `develop`에 PostgreSQL을 추가하고 에디터 서비스의 Variables에 해당 DB의 `DATABASE_URL`을 참조 변수로 연결합니다. 서비스 이름이 `Postgres`일 때 참조 값은 `${{Postgres.DATABASE_URL}}`입니다. 운영 환경은 별도 PostgreSQL을 사용합니다. [Railway PostgreSQL 설정](https://docs.railway.com/databases/postgresql)
2. Backstage의 OAuth Redirect URI에 Railway 개발 주소 뒤에 `/api/auth/solved-ac/callback`을 붙인 전체 주소를 등록합니다. 같은 값을 에디터의 `SOLVED_AC_REDIRECT_URI`에 저장합니다. 운영 콜백은 `https://www.ks-code-editor.com/api/auth/solved-ac/callback`입니다. 로그인은 등록한 주소의 호스트에서 시작합니다. [solved.ac 개발자 문서](https://backstage.solved.ac/ko/developer/docs)
3. 에디터 서비스 Settings의 **Pre-deploy Command**를 `npm run db:migrate`로 지정하고 개발 환경에 배포합니다. 로그인 후 새로고침, 프로필 조회, 챗봇 답변, 로그아웃을 차례로 확인합니다. 검증 후 운영 환경에도 같은 순서로 적용합니다. [Railway Pre-deploy Command](https://docs.railway.com/deployments/pre-deploy-command)

#### 관리자 대시보드

1. 배포 환경에서 `npm run db:migrate`를 실행해 [옜다평가 사용량 집계](db/006_code_evaluation_usage.sql)까지 적용합니다.
2. 관리자 본인이 solved.ac로 가입한 뒤 PostgreSQL에서 해당 회원의 `members.is_admin`을 `true`로 설정합니다. `solved_ac_id`는 회원의 고정 숫자 ID입니다. 아래 ID는 예시입니다.

   ```sql
   UPDATE members SET is_admin = true WHERE solved_ac_id = 12345;
   ```

3. 다시 로그인하거나 새로고침 후 Explorer의 **admin.html**을 엽니다. 오늘·일주일·한달·전체 탭에서 AI별 요청 횟수와 토큰을 숫자와 막대로 비교할 수 있습니다. 회원은 권한과 사용 기록 여부로 필터링하고, 요청·토큰·최근 로그인 등으로 정렬할 수 있습니다. 모델별 통계와 회원별 기능 내역은 펼쳐서 확인합니다. 세 AI 기능은 회원별 일일 한도를 공유합니다. 토큰은 OpenAI가 사용량을 반환한 경우에 집계됩니다.

## 키보드 단축키

### 편집 단축키
- `Ctrl + Z`: 실행 취소 (Undo)
- `Ctrl + Shift + Z`: 다시 실행 (Redo)
- `Ctrl + Y`: 다시 실행 (Redo)
- `Ctrl + 휠`: 에디터 확대/축소

### 파일 단축키
- `Ctrl + S`: 코드 파일 다운로드 (코드 파일만 해당)

## 사용 방법

### 1. 문제 불러오기
1. 상단 헤더의 문제 번호 입력란에 백준 문제 번호 입력
2. "문제 가져오기" 버튼 클릭
3. 문제 정보가 자동으로 불러와지고 `(문제 이름).html` 파일이 생성됨
4. 탭을 더블 클릭하여 문제 미리보기/코드 편집 모드 전환

### 2. 코드 작성 및 실행
1. 파일 탐색기에서 원하는 언어 파일 선택 (예: `파이쑝.py`)
2. 코드 작성
3. `input.txt`에 입력 값을 쓰거나 출력 패널의 예제 입력을 적용
4. "Run" 버튼 클릭하여 코드 실행
5. OUTPUT 패널에서 결과 확인

### 3. 백준 제출
1. 제출할 파일을 열고 "코드 복사" 클릭
2. "백준 제출" 링크에서 제출 페이지를 열고 코드 붙여넣기

### 4. 로그인과 프로필 조회
1. 상단의 **solved.ac 로그인**을 누르고 solved.ac에서 프로필 접근을 허용합니다.
2. 프로필이 로드되면 `profile.html`이 `<아이디>.html`로 바뀝니다. 상단의 계정 버튼으로 내 프로필을 열고, 탭을 더블 클릭하면 HTML 소스를 볼 수 있습니다.
3. 세션은 7일간 유지됩니다. 상단의 **로그아웃**을 누르면 에디터 세션이 종료됩니다.

### 5. AI 챗봇 사용
1. 상단의 **solved.ac 로그인**으로 로그인합니다.
2. 챗봇(옜다정답 AI) 탭에서 질문을 입력하고 전송합니다. 상단의 문제 번호와 제목을 누르면 참조 중인 문제 HTML 탭을 엽니다.
3. 답변이 실시간으로 표시됩니다.

### 6. 테마 커스터마이징
1. 파일 탐색기에서 `style.css` 파일 열기
2. CSS 변수 값을 수정하여 원하는 테마 색상 설정
3. 변경사항이 자동으로 적용됨

## 기술 스택

- **프레임워크**: [Next.js](https://nextjs.org/) 16
- **UI 라이브러리**: [React](https://react.dev/) 19
- **에디터**: [Monaco Editor](https://microsoft.github.io/monaco-editor/)
- **드래그 앤 드롭**: [react-dnd](https://react-dnd.github.io/react-dnd/)
- **Python 실행**: [Pyodide](https://pyodide.org/)
- **HTML 파싱**: [cheerio](https://cheerio.js.org/)
- **LangChain**: [LangChain](https://langchain.com/)

## 지원 언어

### 코드 실행
- Python (Pyodide)
- JavaScript (Piston API)
- C (Piston API)
- C++ (Piston API)
- Java (Piston API)

### 구문 강조
- Python, JavaScript, TypeScript
- C++, C, Java
- HTML, CSS, Markdown
- 기타 다양한 언어 지원

## 버전 히스토리

### v 1.1 (2025-12-09)
- **에디터 그룹 너비 조절**: 두 개의 에디터 그룹 사이에 슬라이더를 추가하여 너비를 자유롭게 조절할 수 있습니다
- **코드 자동 저장**: 로그인한 계정의 코드는 클라우드 작업공간에 저장됩니다. 비로그인 상태에서는 같은 브라우저에서 코드를 복원합니다.
- **디지털 시계**: OUTPUT 패널 헤더 우측에 현재 시간(AM/PM 00:00:00 형식)이 실시간으로 표시됩니다
- **뮤직 플레이어**: 코딩을 하며 집중하기 좋은 무드의 곡들을 감상할 수 있도록 뮤직 플레이어를 추가했습니다.
- **html 렌더링 방식 변경**: 기존 iframe 독립 컨텍스트으로 보여주던 html 미리보기 기능을 Shadow DOM 방식으로 변경하여 실제 html/css를 직접 파싱하였습니다. 이를 통해 재로딩을 거쳐야했던 iframe 오버헤드를 제거하고, Shadow DOM 업데이트로 구조를 단순화하였습니다. 또한 에디터 그룹 너비 조정 중 마우스가 iframe 영역에 들어가면 마우스 이벤트를 가로채는 문제를 해결하고, CSS 파일(`style.css`) 자동 연동으로 코드의 직관성을 향상하였습니다.

### v 1.2 (2025-12-13)
- **AI 챗복 기능 추가**: 편리한 알고리즘 공부를 도와주는 AI 챗봇 '옜다정답'을 추가하였습니다. OpenAI의 GPT 4o mini 모델을 사용하며, 문제 풀이, 코드 리뷰, 정답 가리기 모드 등 다양한 기능을 제공합니다.
- **html 미리보기 가독성 개선**: 문자 정렬 및 색상을 수정하여 가독성을 향상했습니다.
- **style.css 변수 재조정**: 변수를 디테일하게 세분화해 더욱 다양한 커스텀 테마 조절이 가능하게 수정하였습니다.
- **C, C++, Java 코드 실행 기능 추가**: C, C++, Java 코드를 실행할 수 있게 되었습니다.
- **테마 토글 기능 추가**: Dark/Light 기본 테마를 추가하였습니다.
- **코드 최적화**: 중복된 함수를 통합하고, 불필요한 레거시 코드를 제거하였습니다.

### v 2.0 (2026-11-22)

- **모바일 작업 화면**에서 문제, 코드, 실행 결과, 힌트 사이를 버튼으로 전환하고 드롭다운으로 편집할 파일을 선택할 수 있습니다.
- **solved.ac OAuth 로그인**으로 에디터 계정을 만들고 내 프로필을 확인할 수 있습니다. 계정과 로그인 세션은 PostgreSQL에 저장합니다.
- **옜다정답 AI**가 로그인한 solved.ac 계정의 티어에 맞춰 답변을 실시간으로 표시합니다. 문제별 대화를 복원하거나 답변 생성을 중지할 수 있습니다. 예제 실행 결과를 첨부해 힌트를 요청할 수도 있습니다.
- **코드 실행**에서 Python을 브라우저의 웹 워커로 옮겨 실행 중에도 편집을 이어가거나 실행을 중지할 수 있습니다. JavaScript·C·C++·Java는 설정된 Piston 호환 서버에서 실행하며, 컴파일 오류와 실행 오류를 구분해 표시합니다.
- **백준 예제**를 실행 패널에서 선택하고 기대 출력과 실제 출력을 비교할 수 있습니다. 문제 난이도와 프로필 조회는 solved.ac v4 앱 인증 방식으로 전환했습니다.
- **HTML 미리보기**는 현재 편집한 문제·프로필 소스를 격리된 프레임에서 표시합니다. HTML 태그, 문서 내부 CSS, 인라인 스타일을 반영하며 스크립트는 실행하지 않습니다.
- **개발 환경**을 Node.js 24 LTS, Next.js 16, React 19로 갱신하고 챗봇 응답, 코드 실행, 예제 출력 비교, solved.ac 연동을 확인하는 자동 테스트를 추가했습니다.
- **Railway 배포**를 위해 Railpack 시작 설정과 `/api/health`를 추가하고 Vercel Analytics를 제거했습니다. `develop` 브랜치는 개발 환경에 배포해 검증하고, `main`에 병합하면 운영 환경에 배포합니다.

## 문의

문의사항이나 피드백이 있으시면 아래 이메일로 연락해주세요.
> **이메일**: [kksan12@gmail.com](mailto:kksan12@gmail.com)
