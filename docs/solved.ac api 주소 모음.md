# solved.ac API 주소 모음

2026-11-23에 확인한 공식 OpenAPI 명세 84개 항목을 정리했다. 주소 열의 경로 앞에 `https://solved.ac`를 붙이고, `{...}`에는 실제 값을 넣는다. 활용 열은 KS Code Editor에 적용할 수 있는 예다. [solved.ac Backstage 공식 API 문서](https://backstage.solved.ac/ko/developer/docs)

API 공통 앱 인증은 `x-client-id`와 `x-client-secret`을 사용한다. 표에 사용자 권한이 명시된 요청은 해당 권한을 받은 사용자 토큰을 `Authorization: Bearer …`로 함께 보낸다. 공개 API에서도 내 풀이 상태나 비공개 북마크처럼 사용자에 따라 달라지는 정보에는 필요한 권한이 있다.

## 연결 상태와 OAuth

브라우저에서 로그인과 동의를 시작하는 주소는 `https://solved.ac/oauth/authorize`이며 PKCE S256을 사용한다. 이 주소는 문서 소개에 있는 브라우저 진입점으로, OpenAPI 84개 항목과 별도로 안내된다.

| 주소 | 메서드 | 기능 | 활용 |
| --- | --- | --- | --- |
| `/api/v4/health` | `GET` | API 상태와 응답 시각 조회 | solved.ac 연결 상태 점검 |
| `/api/v4/oauth/token` | `POST` | 인가 코드를 토큰으로 교환하거나 리프레시 토큰으로 갱신 | 로그인 콜백 및 연결 유지 |
| `/api/v4/oauth/revoke` | `POST` | 토큰으로 해당 OAuth 로그인 세션 폐기 | 앱 연결 해제 |
| `/api/v4/me` | `GET` | 토큰에 연결된 계정의 고정 ID와 현재 핸들 조회 (`profile`) | 최초 가입 처리, 핸들이 바뀐 계정 식별 |

## 계정과 보유 항목

| 주소 | 메서드 | 기능 | 활용 |
| --- | --- | --- | --- |
| `/api/v4/account/settings` | `GET` | 기본값을 적용한 내 solved.ac 설정 조회 (`settings`) | 계정 설정 화면에 현재 값 표시 |
| `/api/v4/account/settings` | `PATCH` | 내 solved.ac 설정 일부 수정 (`settings.write`) | 사용자가 선택한 설정 저장 |
| `/api/v4/account/profile` | `GET` | 내 프로필에서 편집 가능한 필드 조회 (`profile.personal`) | 프로필 편집 화면 초기화 |
| `/api/v4/account/backgrounds` | `GET` | 내 계정이 장착할 수 있는 배경 조회 (`collection`) | 프로필 배경 선택 목록 구성 |
| `/api/v4/account/consents` | `GET` | 내 계정이 동의하지 않은 시행 중 정책 버전 조회 (`profile`) | 정책 확인이 필요한 계정에 안내 |
| `/api/v4/account/standing` | `GET` | 내 계정의 경고와 이용 제한 조회 (`standing`) | 계정 상태 화면 표시 |
| `/api/v4/account/bans` | `GET` | 이의 제기가 가능하거나 이미 제기된 내 이용 제한 조회 (`standing`) | 제한 내역과 이의 제기 상태 표시 |
| `/api/v4/account/collection` | `GET` | 내 배지·배경 보유 목록 조회, 검색·정렬·페이지 이동 지원 (`collection`) | 내 컬렉션 탐색 |
| `/api/v4/account/items` | `GET` | 내 보유 아이템 조회 (`collection`) | 인벤토리 표시 |
| `/api/v4/account/wallet` | `GET` | 내 별가루 지갑 조회 (`wallet`) | 별가루 잔액 표시 |
| `/api/v4/account/wallet/history` | `GET` | 월별 별가루 내역 조회 (`wallet`) | 월간 지갑 내역 표시 |
| `/api/v4/me/emoticons` | `GET` | 이모티콘 목록과 내 보유 여부 조회 (`collection`) | 보유 이모티콘을 선택기에 표시 |

## 문제·검색·태그·투표

| 주소 | 메서드 | 기능 | 활용 |
| --- | --- | --- | --- |
| `/api/v4/problems` | `GET` | 검색식으로 문제를 검색·정렬하고 50개씩 조회 | 난이도·태그별 문제 목록 구성 |
| `/api/v4/search/random-problem` | `GET` | 검색식에 맞는 무작위 문제 1개 조회 | 조건별 랜덤 문제 추천 |
| `/api/v4/search/analyze` | `GET` | 검색 결과를 조회하기 전에 검색식 분석 | 입력한 검색식의 오류나 제한 표시 |
| `/api/v4/search/suggest` | `GET` | 검색 필터에 사용할 후보 값 조회 | 문제 검색 자동완성 |
| `/api/v4/problems/{problemId}` | `GET` | 문제 제목, 난이도, 태그, 출처, 저지 링크 조회. 내 풀이 상태는 `solves` 권한으로 조회 | 문제 탭과 챗봇에 문제 정보 표시 |
| `/api/v4/tags` | `GET` | 공개 태그 전체와 바로 위 상위 태그 키 조회 | 알고리즘 태그 분류와 검색 필터 구성 |
| `/api/v4/tags/{key}` | `GET` | 특정 태그의 상세 정보 조회 | 알고리즘별 문제 탐색 화면 구성 |
| `/api/v4/me/tag-progress` | `GET` | 내 태그별 해결·시도 문제 수 조회 (`solves`) | 알고리즘별 진행률과 연습 현황 표시 |
| `/api/v4/problems/{problemId}/votes/summary` | `GET` | 문제 투표 그래프용 시계열과 집계 조회 | 난이도 투표 추세와 태그 분포 표시 |
| `/api/v4/problems/{problemId}/votes` | `GET` | 문제 투표 목록을 30개씩 조회 | 난이도 평가 내역 탐색 |
| `/api/v4/problems/{problemId}/votes/me` | `GET` | 이 문제에 남긴 내 투표 조회. 미투표는 `null` (`votes`) | 문제 상세에 내 평가 표시 |
| `/api/v4/problems/{problemId}/reports` | `GET` | 문제 신고와 운영진 결정을 최신순으로 10개씩 조회 | 문제의 알려진 이슈와 처리 상태 확인 |

## 사용자 프로필과 활동

| 주소 | 메서드 | 기능 | 활용 |
| --- | --- | --- | --- |
| `/api/v4/users/{handle}` | `GET` | 공개 프로필, 티어, 레이팅, 해결 수, 장착 배경 조회 | 프로필 탭과 티어 기반 힌트에 사용 |
| `/api/v4/users/{handle}/activity/days` | `GET` | 스트릭용 날짜별 활동 조회 | 풀이 활동 달력 표시 |
| `/api/v4/users/{handle}/activity/feed` | `GET` | 사용자의 활동을 최신순으로 조회 | 최근 활동 피드 구성 |
| `/api/v4/users/{handle}/contributions` | `GET` | 사용자의 기여 목록과 각 항목에서 얻은 내역 조회 (`votes`에 따라 열람자 문맥 적용) | 프로필의 기여 내역 표시 |
| `/api/v4/users/{handle}/reputation` | `GET` | 평판과 변화 내역 조회. 세부 구성은 본인에게 제공 | 평판 요약과 그래프 표시 |
| `/api/v4/users/{handle}/reputation/log` | `GET` | 평판이 바뀐 날짜별 원인 조회 | 월별 평판 변화 상세 표시 |
| `/api/v4/users/{handle}/rating/history` | `GET` | 레이팅이 변한 날의 일일 마감값 조회 | 레이팅 변화 그래프 구성 |
| `/api/v4/users/{handle}/tags/{key}/histogram` | `GET` | 특정 태그에서 해결한 문제의 난이도별 분포 조회 | 알고리즘별 학습 현황 시각화 |

## 업적·배지·배경

| 주소 | 메서드 | 기능 | 활용 |
| --- | --- | --- | --- |
| `/api/v4/users/{handle}/achievements/summary` | `GET` | 업적 수와 최근 획득 아이템 조회 | 프로필에 최근 업적 소개 |
| `/api/v4/users/{handle}/badge-stand` | `GET` | 사용자 프로필 진열대에 표시한 배지 조회 | 프로필 배지 카드 구성 |
| `/api/v4/users/{handle}/collection` | `GET` | 사용자가 보유한 배지·배경을 페이지 단위로 조회 | 사용자 컬렉션 탐색 |
| `/api/v4/users/{handle}/achievements` | `GET` | 전체 업적에 대한 사용자 상태 조회. `vs`로 두 사용자 비교 | 업적 진행 상황 비교 |
| `/api/v4/achievements` | `GET` | 전체 업적과 열람자 기준 달성 상태 조회 | 업적 탐색 화면 구성 |
| `/api/v4/achievements/for-problem/{problemId}` | `GET` | 문제 해결 시 얻거나 진행되는 업적 조회 | 문제 카드에 관련 업적 표시 |
| `/api/v4/achievements/items/{kind}/{key}` | `GET` | 특정 배지·배경의 상세 정보와 획득 조건 조회 | 아이템 상세 안내 |
| `/api/v4/achievements/items/{kind}/{key}/holders` | `GET` | 특정 배지·배경을 보유한 사용자 조회 | 아이템 보유자 목록 표시 |

## 순위와 소속

| 주소 | 메서드 | 기능 | 활용 |
| --- | --- | --- | --- |
| `/api/v4/affiliations/{id}` | `GET` | 공개 소속 상세 정보 조회 | 학교·기관 정보 표시 |
| `/api/v4/rankings/users` | `GET` | 레이팅·해결 수·기여 기준 전체 순위 조회 | 전체 순위표 구성 |
| `/api/v4/rankings/users/search` | `GET` | 핸들 접두어 검색 결과와 전체 순위 조회 | 아이디 검색 결과에 순위 표시 |
| `/api/v4/rankings/rivals` | `GET` | 나와 내가 등록한 라이벌의 레이팅 순위 조회 (`rivals`) | 내 라이벌 순위표 구성 |
| `/api/v4/rankings/reverse-rivals` | `GET` | 나와 나를 라이벌로 등록한 사용자의 레이팅 순위 조회 (`rivals`) | 역라이벌 순위표 구성 |
| `/api/v4/rankings/regions` | `GET` | 순위가 제공되는 지역 목록 조회 | 지역 순위의 선택 메뉴 구성 |
| `/api/v4/rankings/regions/{countryCode}` | `GET` | 특정 지역 내 사용자 순위 조회 | 지역별 순위표 표시 |
| `/api/v4/rankings/affiliations` | `GET` | 순위를 산출할 수 있는 구성원이 있는 소속 목록 조회 | 소속 순위 검색·선택 메뉴 구성 |
| `/api/v4/rankings/affiliations/{affiliationId}` | `GET` | 특정 소속 내 사용자 순위 조회 | 학교·기관 내부 순위표 구성 |
| `/api/v4/rankings/affiliation-board` | `GET` | 소속 자체의 레이팅 순위 조회 | 학교·기관 간 순위 비교 |
| `/api/v4/rankings/tags` | `GET` | 순위가 제공되는 태그 목록 조회 | 알고리즘 순위 필터 구성 |
| `/api/v4/rankings/tags/{key}` | `GET` | 특정 태그의 사용자 순위 조회 | 알고리즘별 순위표 표시 |

## 문제 출처와 대회

| 주소 | 메서드 | 기능 | 활용 |
| --- | --- | --- | --- |
| `/api/v4/sources` | `GET` | 최상위 문제 출처 그룹 조회 | 문제 출처 탐색의 첫 화면 구성 |
| `/api/v4/sources/groups/{id}` | `GET` | 출처 그룹의 경로, 하위 그룹, 대회 조회 | 출처 트리와 하위 대회 표시 |
| `/api/v4/sources/contests/{id}` | `GET` | 대회 정보와 대회 순서대로 정렬한 문제 조회 | 기출 문제 목록 만들기 |
| `/api/v4/sources/oj/{ojId}/groups/{nativeId}` | `GET` | 온라인 저지의 그룹 ID에 대응하는 solved.ac 출처 그룹 조회 | 저지 링크를 solved.ac 출처로 연결 |
| `/api/v4/sources/oj/{ojId}/contests/{nativeId}` | `GET` | 온라인 저지의 대회 ID에 대응하는 solved.ac 대회 조회 | 저지 대회 링크에서 기출 목록 열기 |

## 북마크와 즐겨찾기

| 주소 | 메서드 | 기능 | 활용 |
| --- | --- | --- | --- |
| `/api/v4/bookmarks` | `GET` | 전체 공개 북마크 폴더 검색·조회 | 공개 문제집 탐색 |
| `/api/v4/users/{handle}/bookmarks` | `GET` | 사용자 폴더 조회. 소유자에게는 비공개 폴더도 제공 (`bookmarks`) | 프로필의 문제집 목록 표시 |
| `/api/v4/users/{handle}/bookmarks/{slug}` | `GET` | 폴더 상세와 문제 목록을 페이지 단위로 조회. 소유자의 비공개 폴더에는 `bookmarks` 권한 필요 | 문제집 열기·공유 링크 표시 |
| `/api/v4/account/bookmarks` | `GET` | 내 폴더 목록 조회. `problemId`로 문제 추가 메뉴에 활용 (`bookmarks`) | 문제를 담을 폴더 선택 |
| `/api/v4/account/bookmarks` | `POST` | 내 북마크 폴더 생성 (`bookmarks.write`) | 새 문제집 만들기 |
| `/api/v4/account/bookmarks/{slug}` | `PATCH` | 내 폴더의 이름, 설명, 색상 또는 공개 범위 수정 (`bookmarks.write`) | 문제집 설정 편집 |
| `/api/v4/account/bookmarks/{slug}` | `DELETE` | 내 폴더와 폴더 안의 목록 삭제 (`bookmarks.write`) | 문제집 삭제 |
| `/api/v4/account/bookmarks/{slug}/problems` | `POST` | 문제를 내 폴더 맨 뒤에 추가 (`bookmarks.write`) | 에디터에서 문제집에 담기 |
| `/api/v4/account/bookmarks/{slug}/problems/remove` | `POST` | 내 폴더에서 문제 제거 (`bookmarks.write`) | 문제집에서 선택 문제 빼기 |
| `/api/v4/account/bookmarks/{slug}/problems/{problemId}` | `PATCH` | 내 폴더 안에서 문제 순서 또는 메모 수정 (`bookmarks.write`) | 풀이 순서 조정과 문제 메모 작성 |
| `/api/v4/account/bookmarks/order` | `POST` | 내 폴더 순서 변경 (`bookmarks.write`) | 문제집 목록 재정렬 |
| `/api/v4/account/bookmark-favorites` | `GET` | 내가 즐겨찾기한 다른 사용자의 폴더 조회 (`bookmarks`) | 즐겨찾는 공개 문제집 표시 |
| `/api/v4/account/bookmark-favorites/{handle}/{slug}` | `POST` | 다른 사용자의 폴더 즐겨찾기 추가 (`bookmarks.write`) | 스터디 문제집 저장 |
| `/api/v4/account/bookmark-favorites/{handle}/{slug}` | `DELETE` | 다른 사용자의 폴더 즐겨찾기 해제 (`bookmarks.write`) | 즐겨찾기 목록 정리 |

## 서비스 정보·공지·도움말·정책

| 주소 | 메서드 | 기능 | 활용 |
| --- | --- | --- | --- |
| `/api/v4/site/stats` | `GET` | solved.ac 홈에 사용하는 서비스 전체 통계 조회 | 전체 규모와 활동 통계 표시 |
| `/api/v4/judges` | `GET` | 지원 온라인 저지의 접두어, 문제 번호 자릿수, 검색 별칭 조회 | 저지별 문제 번호 표기와 검색 지원 |
| `/api/v4/help/{slug}` | `GET` | 요청 언어의 도움말 문서 조회 | 관련 도움말을 화면에 표시 |
| `/api/v4/posts/notice` | `GET` | 고정 공지를 먼저 보여주는 공지 목록 조회 | 최신 공지·점검 안내 표시 |
| `/api/v4/posts/notice/{slug}` | `GET` | 개별 공지 본문 조회 | 공지 상세 화면 구성 |
| `/api/v4/posts/help` | `GET` | 도움말 센터 문서를 트리 구조로 조회 | 도움말 목차 표시 |
| `/api/v4/posts/help/page` | `GET` | `path`로 지정한 도움말 센터 문서 조회 | 목차에서 고른 문서 열기 |
| `/api/v4/policies/{slug}` | `GET` | 시행 중인 정책 버전 조회. 시행 중인 버전이 없으면 가장 가까운 예정 버전 제공 | 현재 적용 정책 안내 |
| `/api/v4/policies/{slug}/{ref}` | `GET` | 버전 표시 또는 시행일로 특정 정책 버전 조회 | 이전·현재·예정 정책 확인 |
