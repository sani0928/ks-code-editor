# 010 · 검색을 통한 신규 사용자 유치

2026-12-19 · [개선 로드맵](007-improvement-roadmap.md) · [업데이트 내역](009-update-history.md)

## 출발점

Google Search Console의 2026-11-21~12-16 웹 검색 실적은 노출 19회, 클릭 6회, CTR 31.6%, 평균 게재순위 8.1이다. www는 13회 노출과 5회 클릭, 비www는 6회 노출과 1회 클릭이었다. 색인 보고서는 1페이지를 표시했다. 공개 검색어는 kscode와 ks editor로 두 행 모두 클릭이 0이었다. 공개되지 않은 클릭의 검색 의도나 신규 회원 수는 추정하지 않는다. 표본이 작아 CTR보다 검색 노출 범위와 실제 첫 실행을 우선한다.

운영 홈은 HTTPS, canonical, robots.txt, 공유 카드와 WebApplication 구조화 데이터를 제공한다. 초기 HTML 본문은 로딩 문구뿐이고 렌더링 후에는 편집기 조작 UI가 중심이다. 제목은 KS Code Editor이며 사이트맵에는 홈만 있다. www와 비www가 모두 200이고 Railway 개발 페이지도 색인을 허용한다. 기능 소개와 업데이트 글은 독립적으로 검색하기 어렵다.

## SEO 1 · 검색 결과와 대표 주소

- 홈 제목은 **KS Code Editor | 백준 온라인 코드 에디터·AI 코딩테스트 연습**. 설명은 설치 없는 문제 불러오기, 지원 언어 5개, 전체 테스트, AI 피드백과 모의시험을 구체적으로 안내한다.
- 한국어 제목, 설명, OG, Twitter, JSON-LD의 URL과 기능을 맞춘다. C를 포함하고 백준에서 직접 제출하는 흐름과 회원 전용 기능을 구분한다.
- 운영 대표 주소는 https://www.ks-code-editor.com 이다. 비www 공개 페이지의 영구 이동은 경로와 쿼리를 보존한다. 로그인 콜백, 호스트별 쿠키와 로컬 초안에 미치는 영향을 먼저 검토하고 데이터 손실을 피한다. 개발·프리뷰는 noindex로 분리한다.
- 초기 HTML과 렌더링 본문, 정규 주소, 호스트별 응답, 로그인·복원 경로를 점검한다.

## SEO 2 · 검색 목적별 기능 페이지

기존 사용자는 /에서 곧바로 에디터를 연다. 공개 페이지는 로그인이나 JavaScript 실행 전에도 고유한 제목과 H1, 본문, 예시, 실제 화면, 실행 조건과 시작 링크가 보이게 한다. 아래 검색어는 실측 검색량이 없는 가설이다.

| 경로 | 검색 의도 | 보여줄 내용 |
| --- | --- | --- |
| /about | 백준 온라인 에디터, 웹 IDE | 5개 언어, 설치 없는 첫 실행과 제출 방법 |
| /features/test-cases | 백준 테스트케이스 자동 실행 | 예제 전체 실행, 직접 추가, 실패 재시도 |
| /features/ai-hint | 백준 AI 힌트 | 단계별 힌트와 정답 공개 확인 |
| /features/ai-review | 백준 코드 평가 | 실행 결과와 AI 추론의 차이, 반례 재현 |
| /features/recommendation | 백준 문제 추천 | solved.ac 연동, 조건별 추천과 문제 열기 |
| /features/mock-exam | 코딩테스트 모의고사 | 시간 설정, 답안 복구, 시험 후 복습 |
| /features/learning | 알고리즘 오답노트, 코딩테스트 공부 계획 | 목표, 오답 재도전, 커리큘럼과 프로필 |

기존 가상 계정 캡처를 사용하고 작은 화면에서도 내용을 읽을 수 있게 한다. 바로가기는 기존 작업을 보존하며 자동 로그인, 유료 요청, 정답 공개를 유발하지 않는다.

## SEO 3 · 가이드와 내부 링크

- /guide에서 백준 1000번을 예로 문제 불러오기부터 Python 실행, 결과 비교, 코드 복사와 백준 제출까지 설명한다.
- /updates/2.1은 update_docs/2.1 원고와 캡처를 재사용한다. 다음 버전도 동일한 폴더 규칙으로 등록한다. 기존 더보기의 업데이트 모달을 유지한다.
- 에디터와 소개·기능·가이드·버전 페이지를 실제 링크로 연결한다. 로그인 없이 탐색할 수 있고 모바일과 키보드에서 접근할 수 있어야 한다.

## SEO 4 · 사이트맵과 검색엔진

- 공개 URL만 사이트맵에 넣는다. 실제 수정일이 없으면 임의 날짜를 만들지 않는다. 각 페이지의 canonical, robots, 상태 코드와 이미지 접근성을 확인한다.
- Google Search Console과 네이버 서치어드바이저 소유 확인을 지원한다. 운영 배포 뒤 등록 상태를 확인하고 필요한 경우 대표 사이트맵을 제출한다. 확인되지 않은 등록·색인 결과는 별도 기록한다.
- [Google 제목 가이드](https://developers.google.com/search/docs/appearance/title-link) · [JS 렌더링](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics) · [내부 링크](https://developers.google.com/search/docs/crawling-indexing/links-crawlable) · [대표 URL](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls) · [네이버 서치어드바이저](https://searchadvisor.naver.com/)

## SEO 5 · 유입과 전환

- Search Console의 페이지별 노출·클릭과 GTM의 공개 페이지 방문 → 에디터 시작 → 문제 불러오기 성공 → 첫 실행을 나눠 본다. 로그인 성공과 최초 가입은 서버에서 구별 가능할 때만 각각 측정한다.
- 운영에서만 기존 관리자 제외와 개인정보 보호 정책을 유지한다. 계정, 코드, 입력값, 문제 풀이, OAuth 값, 임의 URL은 보내지 않는다. 재렌더링·새로고침·일괄 실행의 중복을 방지한다.
- 외부 수집 없이 이벤트를 검증한다. GTM 태그와 GA4 주요 이벤트 설정, 외부 수집 확인은 코드 구현과 구분한다. 운영 배포 후 같은 길이의 28일 구간별로 비브랜드 노출, 유입 페이지별 첫 실행률과 가입 전환을 추적한다.

## 진행 기준

SEO 1~5를 순서대로 구현하고 각 단계의 변경부를 확인한다. 마지막에 전체 빌드와 대표 PC·모바일 화면을 확인한다. 배포는 별도 요청에 따라 작업 브랜치 → develop → main 순서로 진행한다.
## 2026-12-19 · 로컬 구현과 검증

기존 develop에서 작업했다. 운영 배포, 검색엔진 등록·색인, 실계정, 실제 태그 수신은 확인하지 않았다.

| 단계 | 구현 경로와 결과 |
| --- | --- |
| SEO 1 | `app/layout.js`, `app/page.js`, `lib/publicSite.js`, `next.config.js`, `proxy.js`. 초기 본문과 한국어 메타, 운영 www canonical, 운영 외 noindex. 비www 문서 GET·HEAD만 308 처리한다. 루트는 출처별 초안·쿠키를 위해 유지하고 인증과 API도 이동 대상에서 제외한다. |
| SEO 2 | `app/(public)/about/page.js`, `app/(public)/features/[slug]/page.js`, `app/(public)/Guide.js`, `lib/featureGuides.js`, `app/(public)/public.module.css`. 소개와 여섯 기능에 예시·조건·확대 링크를 넣었다. 바로가기는 복원 후 입력란·도구만 열고 요청이나 시험을 시작하지 않는다. 비회원 내 학습은 로그인 방법을 안내한다. |
| SEO 3 | `app/(public)/guide/page.js`, `app/(public)/updates/[version]/page.js`, `app/(public)/layout.js`, `components/UI/TitleBar.js`, `components/UI/UpdateHistory.js`. 기존 [버전 폴더 규칙](../update_docs/README.md)으로 공개 글과 모달이 같은 원고를 읽는다. 버전 추가 후 빌드한다. |
| SEO 4 | `app/sitemap.ts`, `app/robots.ts`, `app/screens/[...slug]/route.js`. 홈과 공개 문서 9개를 등록하고 수정일은 생략했다. API는 차단하고 글에 쓰인 PNG만 별도로 노출한다. |
| SEO 5 | `lib/googleTagManager.js`, `components/Providers/GoogleTagManager.js`, `app/page.js`, `hooks/useCodeExecution.js`, `lib/memberAuth.js`, `app/api/auth/solved-ac/callback/route.js`, `app/api/auth/session/route.js`. 활성 운영 호스트와 세션 확인 후 관리자 제외. 회원 생성과 로그인을 SQL 결과로 나누고 로그인 세션에 묶인 120초짜리 서명 HttpOnly 쿠키를 에디터 초기 요청에서 읽고 제거한다. DB 마이그레이션은 추가하지 않았다. |

격리 빌드 1회 성공. 서버 HTML 10개, 비www 문서 308과 쿼리 유지, 프리뷰 noindex, PNG 9개와 미등록 404를 확인했다. Chrome 1440×960과 모바일 에뮬레이션 390×844에서 문서 9개씩, 키보드·모달·여섯 기능, Monaco 실제 입력과 비회원 복원을 확인했다. 문제 조회, 실행기, 회원 응답과 GTM은 로컬 모의이며 SQL은 PGlite에서 검증했다. 전체 242개 중 첫 검사 237개 통과, 1개 실패, 4개 생략. Node의 window 참조를 수정한 뒤 해당 파일 4개 모두 통과했다. 전체 린트 오류 0개, 경고 1개 제거 후 변경 파일 검사 통과. 상세 경로와 제한은 별도 검증 보고서에 기록했다.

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
