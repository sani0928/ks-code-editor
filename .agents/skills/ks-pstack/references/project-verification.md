# KS Code Editor 검증 경로

경로는 저장소 루트 기준이다. 요청에 닿는 항목부터 확인하고, 진입점이 이동했으면 호출자를 다시 찾는다.

## 파일, 탭, 그룹

- `app/page.js`가 활성 그룹, 탭 이동과 닫기, 단축키를 연결한다. 파일 및 탭 데이터는 `hooks/useFiles.js`, 저장은 `lib/storage.js`, 파일 유형과 초기 상태는 `lib/fileManager.js`를 확인한다. UI의 이벤트와 Monaco 연결은 `components/Editor/`에 있다.
- 탭 동작을 바꿀 때는 관련 그룹에서 파일을 편집하고 탭을 이동하거나 닫는다. 활성 그룹, 활성 탭, 에디터 내용이 함께 맞는지 확인한다. 저장을 건드렸다면 기존 저장 데이터가 있는 별도 브라우저 상태에서 새로고침하고, 파일·탭·그룹 중 영향받은 값이 복원되는지 확인한다.
- 파일 내용 저장은 코드 파일 유형에 따라 달라진다. 파일이나 탭 저장이 바뀌면 기존 키와 저장 형식을 확인하고 복원과 저장이 맞물리는 시점을 점검한다.

## 코드 실행과 백준 제출

- `app/page.js`의 `handleRunCode`에서 활성 그룹의 파일과 `input.txt`를 읽는다. `lib/codeRunner.js`에서 Python은 브라우저 Pyodide로, JavaScript·C·C++·Java는 `app/api/execute-code/route.js`를 거쳐 Piston으로 실행한다.
- 실행 변경은 브라우저의 Run과 OUTPUT에서 확인한다. 공통 실행 흐름을 바꿨으면 Python과 Piston 경로별로 대표 입력을 쓴다. 출력, 실패 메시지, 실행 중 상태의 해제를 확인하고, 입력 처리 변경이면 줄바꿈과 빈 입력 경계를 포함한다. 실행 확인에는 짧고 무해한 예제 코드를 쓴다.
- 제출 버튼 변경은 `app/page.js`의 `handleSubmitToBOJ`에서 선택한 소스의 복사와 문제 번호에 맞는 링크를 확인한다. 제출 경로 검증은 새 탭과 복사 결과를 확인하는 데서 끝낸다.

## 백준 문제와 solved.ac 프로필

- `app/page.js`의 버튼 동작과 초기 복원 흐름, `app/api/crawl-problem/route.js`, `app/api/crawl-userprofile/route.js`, `components/viewers/ProblemViewer.js`와 `ProfileViewer.js`에서 UI, 응답 데이터, 미리보기를 연결한다. 문제 경로는 백준 HTML과 solved.ac 정보를 함께 사용한다.
- 해당 기능에서 정상 응답의 HTML 탭 생성·갱신과 오류 응답의 화면 상태를 확인한다. 문제 흐름에서 예제 입력이나 재불러오기를 바꿨다면 `input.txt`에 들어간 값과 기존 탭의 처리도 확인한다.
- 외부 서비스 연결이 막혔으면 테스트 응답으로 UI와 응답 처리 범위까지 확인할 수 있다. 실제 연동 확인 여부는 별도로 기록한다.

## AI 챗봇

- `components/viewers/ChatbotViewer.js`에서 문제·프로필·언어·정답 가리기 설정과 함께 메시지를 준비하고 SSE를 읽는다. `app/api/chatbot/route.js`에서 OpenAI 응답을 SSE로 보낸다. 사용자 설정과 대화 기록은 `lib/storage.js`의 저장 경로를 확인한다.
- 스트리밍을 바꿨다면 한글을 포함한 응답, 여러 조각으로 나뉜 이벤트, 완료 이벤트, 오류에서 화면의 응답과 대기 상태를 확인한다. 정답 가리기를 바꿨다면 요청 맥락과 화면에 나타나는 동작을 확인한다.
- 실연동에는 서버의 `OPENAI_API_KEY`가 필요하다. 키나 개인 대화를 출력에 남기지 않는다. 테스트 SSE를 썼으면 확인 범위를 화면 및 이벤트 처리로 명시한다.

## 실행 명령

- `npm run dev`로 변경된 화면을 확인한다. `npm run build`는 프로덕션 빌드가 관련된 경우 실행한다. `npm run lint`가 설정 입력을 기다리면 그 상태를 기록하고 범위 밖의 설정 추가 없이 가능한 검증을 진행한다.
- 파일 저장 시나리오는 임시 브라우저 상태를 사용해 작업 중인 브라우저의 기존 코드를 보존한다.
