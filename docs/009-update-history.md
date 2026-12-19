# 009 · 업데이트 내역

2026-12-18 · `develop` 기준 `e956a65` · 기존 `http://localhost:3000`

## 반영 내용

- `components/UI/TitleBar.js`에서 더보기 공통 메뉴에 업데이트 내역을 추가했다. `components/UI/UpdateHistory.js`와 `components/UI/UpdateHistory.module.css`가 버전 선택, 글 읽기, 이미지 확대와 닫기, 더보기 포커스 복귀를 담당한다. 열린 에디터와 분리한 네이티브 대화상자를 쓴다.
- `update_docs/2.1/2026-12-18.md`와 `learning/` 4장, `exam/` 4장, `evaluation/` 1장을 원본 `screenshot/KS-2.1-promo-article/`에서 복사했다. 맨 마지막 댓글 요청 한 문장만 제외했다. 제목, 부제, 본문, 캡션, 가상 계정 고지는 원문과 대조했다. 원본에는 변경이 없다.
- `lib/updateDocs.js`와 `app/api/updates/[...slug]/route.js`가 숫자 버전과 발행일을 읽고 최신 글, 버전별 글, 본문 PNG를 빌드 시 생성한다. 요청값은 목록과 대조하고 본문에 없는 파일은 제공하지 않는다. 원시 HTML은 텍스트로 표시한다.
- `tests/update-docs.test.mjs`에 표적 테스트를 작성했다. [버전 추가 방법](../update_docs/README.md)을 `개발노트.md`에 연결했다. 신규 의존성과 설정 변경은 없다.

## 검증 결과

| 조건 | 결과 |
| --- | --- |
| Chrome 1440×940 비회원 및 모의 회원 | 통과 |
| Chrome 모바일 에뮬레이션 390×844 비회원 및 모의 회원 | 통과 |
| Chrome 모바일 에뮬레이션 320×844 비회원 | 통과 |
| 모의 버전 2.10과 2.9, 360×844 | 버전 왕복 선택, 503 오류 후 재시도, HTML을 일반 텍스트로 표시하는 동작 통과 |

새 Chrome 프로필에서 계정, 프로필, 작업공간, 사용량 등 업데이트 외 API를 가상 응답으로 격리하고 Monaco 0.55.1은 설치된 로컬 파일로 제공했다. 앞의 세 행에 해당하는 다섯 조건에서 앱과 업데이트 API, 파일은 기존 개발 서버에서 직접 받았다. 글을 열기 전 업데이트 요청 0건, 이후 제목·날짜·소제목 5개·가상 고지·목록 3개, PNG 9장 디코딩, 첫 이미지 확대·원본 크기·축소, 마지막 문단 스크롤을 확인했다. ESC와 닫기 버튼으로 각각 종료한 뒤 더보기 포커스, 문제 번호 2121, Monaco에 입력한 임시 주석이 유지됐다.

- 변경한 JS 및 테스트 ESLint, `git diff --check`와 `node --test tests/update-docs.test.mjs` 3건 통과. Node의 기존 패키지 모듈 형식 경고가 있다.
- 앱 소스와 패키지를 임시 경로로 복사해 `npm run build`를 실행했다. 최초 동적 파일 경로 추적 경고를 수정한 뒤 최종 빌드는 경고 없이 완료했다. 최신 글·2.1 글과 PNG 9장 정적 응답을 확인했다. 원본, 버전 폴더, 출력 이미지의 SHA-256이 모두 일치했다. 브라우저 JS 청크에 글 제목이 포함되지 않았다.
- `git ls-files update_docs`에서 글, 이미지 9장, 등록 안내 총 11개 파일을 확인했다. `docs/`의 이 보고서와 아래 검증 캡처는 기존 Git 제외 규칙에 따른 로컬 산출물이다.
- 실제 회원 데이터, 실기기, Railway 배포 환경은 검사하지 않았다. 이 작업자는 전체 검사와 커밋, 푸시, 배포, 브랜치 전환, 기존 개발 서버 중단을 하지 않았다.
- 검사 종료 전 별도 작업으로 로컬 `develop`과 `origin/develop` 추적 참조가 `a4a8f7c`로 바뀌었다. 이 커밋에는 앱 구현 외에 기존 `screenshot/KS-2.1-promo-article/` 원본 폴더도 포함됐다. 앱은 `update_docs/`만 참조한다. 변경을 되돌리지 않았다.

## 대표 캡처

[데스크톱 도입부](009-update-history/guest-1440-top.png) · [데스크톱 본문](009-update-history/guest-1440-reading.png) · [모의 회원 메뉴](009-update-history/member-390-menu.png) · [모바일 도입부](009-update-history/guest-390-top.png) · [모바일 본문](009-update-history/guest-390-reading.png) · [모바일 확대](009-update-history/guest-390-zoom.png)
