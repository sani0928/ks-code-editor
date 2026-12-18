/**
 * 언어별 스켈레톤 코드 정의
 */

// solved.ac 로그인 버튼의 테마별 기본 색상
export const solvedAcLoginColors = {
  dark: { 'color-button-solved-ac-bg': '#36784d', 'color-button-solved-ac-text': '#ffffff' },
  light: { 'color-button-solved-ac-bg': '#17CE3A', 'color-button-solved-ac-text': '#102015' },
};

/**
 * 테마 템플릿 정의 (Dark, Light)
 */
export const themeTemplates = {
  dark: `/* ============================================
   테마 설정 파일
   ============================================
   
   📌 색상 변경 방법:
   아래 :root 블록에서 CSS 변수의 색상 값을 직접 수정하세요.
   
   🎨 CSS 변수 명명 규칙:
   - color-{타입}-{컴포넌트}-{속성}-{상태} 형식
   - 예: --color-bg-main, --color-text-button, --color-tab-hover-bg
   
   ============================================
   배경색 그룹
   ============================================
   - --color-bg-main: 메인 애플리케이션 배경색
   - --color-bg-sidebar: 사이드바 배경색
   - --color-bg-header: 헤더/타이틀바 배경색
   - --color-bg-tab: 탭 바 배경색
   - --color-bg-editor: 에디터 내부 배경색
   - --color-bg-input: 입력 폼 배경색
   - --color-bg-card: 카드/메시지 배경색 (챗봇 메시지 등)
   
   ============================================
   텍스트 색상 그룹
   ============================================
   - --color-text-primary: 주요 텍스트 색상
   - --color-text-secondary: 보조 텍스트 색상 (비활성 탭 등)
   - --color-text-editor: 에디터 텍스트 색상
   - --color-text-input: 입력 폼 텍스트 색상
   - --color-text-button: 버튼 텍스트 색상
   - --color-text-statusbar: 상태바 텍스트 색상
   
   ============================================
   테두리 및 구분선 그룹
   ============================================
   - --color-border-default: 기본 테두리 색상
   - --color-border-input: 입력 폼 테두리 색상
   - --color-border-focus: 포커스 상태 테두리 색상
   
   ============================================
   강조 색상 그룹
   ============================================
   - --color-accent-primary: 주요 강조 색상 (버튼, 링크 등)
   - --color-accent-file: 특수 파일 색상 (profile.html, problem.html, input.txt, style.css, 옜다정답.ai)
   
   ============================================
   탭 컴포넌트 색상
   ============================================
   - --color-tab-active-bg: 활성 탭 배경색
   - --color-tab-hover-bg: 탭 호버 배경색
   - --color-tab-close-hover-bg: 탭 닫기 버튼 호버 배경색
   - --color-tab-close-hover-text: 탭 닫기 버튼 호버 텍스트 색상
   - --color-tab-drag-indicator-color: 탭 드래그 시 표시되는 인디케이터 색상
   - --color-tab-drag-indicator-width: 탭 드래그 인디케이터 너비 (기본값: 2px)
   
   ============================================
   버튼 컴포넌트 색상
   ============================================
   - --color-button-primary-bg: 주요 버튼 배경색
   - --color-button-secondary-bg: 보조 버튼 배경색
   - --color-button-solved-ac-bg: solved.ac 로그인 버튼 배경색
   - --color-button-solved-ac-text: solved.ac 로그인 버튼 글자색
   
   ============================================
   파일 탐색기 색상
   ============================================
   - --color-file-item-hover-bg: 파일 아이템 호버 배경색
   
   ============================================
   스크롤바 색상
   ============================================
   - --color-scrollbar-track: 스크롤바 트랙 배경색
   - --color-scrollbar-thumb: 스크롤바 썸 색상
   - --color-scrollbar-thumb-hover: 스크롤바 썸 호버 색상
   
   ============================================
   슬라이더 색상
   ============================================
   - --color-slider-indicator-color: 그룹 너비 슬라이드 호버 시 인디케이터 색상
   
   💡 팁: 테마 토글 시 기존 테마로 돌아갈 수 있습니다!
   ============================================ */

  :root {
      /* ============================================
         배경색 그룹
         ============================================ */
      --color-bg-main: #1e1e1e;
      --color-bg-sidebar: #252526;
      --color-bg-header: #2d2d30;
      --color-bg-tab: #2d2d30;
      --color-bg-editor: #1e1e1e;
      --color-bg-input: #1e1e1e;
      --color-bg-card: #252526;
      
      /* ============================================
         텍스트 색상 그룹
         ============================================ */
      --color-text-primary: #cccccc;
      --color-text-secondary: #858585;
      --color-text-editor: #cccccc;
      --color-text-input: #cccccc;
      --color-text-button: #ffffff;
      --color-text-statusbar: #ffffff;
      
      /* ============================================
         테두리 및 구분선 그룹
         ============================================ */
      --color-border-default: #3e3e42;
      --color-border-input: #3e3e42;
      --color-border-focus: #007acc;
      
      /* ============================================
         강조 색상 그룹
         ============================================ */
      --color-accent-primary: #007acc;
      --color-accent-file: #4ec9b0;
      
      /* ============================================
         탭 컴포넌트 색상
         ============================================ */
      --color-tab-active-bg: #1e1e1e;
      --color-tab-hover-bg: #2a2d2e;
      --color-tab-close-hover-bg: #3e3e42;
      --color-tab-close-hover-text: #cccccc;
      --color-tab-drag-indicator-color: #007acc;
      --color-tab-drag-indicator-width: 2px;
      
      /* ============================================
         버튼 컴포넌트 색상
         ============================================ */
      --color-button-primary-bg: #007acc;
      --color-button-secondary-bg: #2d8474;
      --color-button-solved-ac-bg: ${solvedAcLoginColors.dark['color-button-solved-ac-bg']};
      --color-button-solved-ac-text: ${solvedAcLoginColors.dark['color-button-solved-ac-text']};
      
      /* ============================================
         파일 탐색기 색상
         ============================================ */
      --color-file-item-hover-bg: #2a2d2e;
      
      /* ============================================
         스크롤바 색상
         ============================================ */
      --color-scrollbar-track: #252526;
      --color-scrollbar-thumb: #424242;
      --color-scrollbar-thumb-hover: #4e4e4e;
      
      /* ============================================
         슬라이더 색상
         ============================================ */
      --color-slider-indicator-color: #007acc;
  }`,

  light: `/* ============================================
   테마 설정 파일
   ============================================
   
   📌 색상 변경 방법:
   아래 :root 블록에서 CSS 변수의 색상 값을 직접 수정하세요.
   
   🎨 CSS 변수 명명 규칙:
   - color-{타입}-{컴포넌트}-{속성}-{상태} 형식
   - 예: --color-bg-main, --color-text-button, --color-tab-hover-bg
   
   ============================================
   📦 배경색 그룹
   ============================================
   - --color-bg-main: 메인 애플리케이션 배경색
   - --color-bg-sidebar: 사이드바 배경색
   - --color-bg-header: 헤더/타이틀바 배경색
   - --color-bg-tab: 탭 바 배경색
   - --color-bg-editor: 에디터 내부 배경색
   - --color-bg-input: 입력 폼 배경색
   - --color-bg-card: 카드/메시지 배경색 (챗봇 메시지 등)
   
   ============================================
   📝 텍스트 색상 그룹
   ============================================
   - --color-text-primary: 주요 텍스트 색상
   - --color-text-secondary: 보조 텍스트 색상 (비활성 탭 등)
   - --color-text-editor: 에디터 텍스트 색상
   - --color-text-input: 입력 폼 텍스트 색상
   - --color-text-button: 버튼 텍스트 색상
   - --color-text-statusbar: 상태바 텍스트 색상
   
   ============================================
   🔲 테두리 및 구분선 그룹
   ============================================
   - --color-border-default: 기본 테두리 색상
   - --color-border-input: 입력 폼 테두리 색상
   - --color-border-focus: 포커스 상태 테두리 색상
   
   ============================================
   ⭐ 강조 색상 그룹
   ============================================
   - --color-accent-primary: 주요 강조 색상 (버튼, 링크 등)
   - --color-accent-file: 특수 파일 색상 (profile.html, problem.html, input.txt, style.css, 옜다정답.ai)
   
   ============================================
   📑 탭 컴포넌트 색상
   ============================================
   - --color-tab-active-bg: 활성 탭 배경색
   - --color-tab-hover-bg: 탭 호버 배경색
   - --color-tab-close-hover-bg: 탭 닫기 버튼 호버 배경색
   - --color-tab-close-hover-text: 탭 닫기 버튼 호버 텍스트 색상
   - --color-tab-drag-indicator-color: 탭 드래그 시 표시되는 인디케이터 색상
   - --color-tab-drag-indicator-width: 탭 드래그 인디케이터 너비 (기본값: 2px)
   
   ============================================
   🔘 버튼 컴포넌트 색상
   ============================================
   - --color-button-primary-bg: 주요 버튼 배경색
   - --color-button-secondary-bg: 보조 버튼 배경색
   - --color-button-solved-ac-bg: solved.ac 로그인 버튼 배경색
   - --color-button-solved-ac-text: solved.ac 로그인 버튼 글자색
   
   ============================================
   📁 파일 탐색기 색상
   ============================================
   - --color-file-item-hover-bg: 파일 아이템 호버 배경색
   
   ============================================
   📊 스크롤바 색상
   ============================================
   - --color-scrollbar-track: 스크롤바 트랙 배경색
   - --color-scrollbar-thumb: 스크롤바 썸 색상
   - --color-scrollbar-thumb-hover: 스크롤바 썸 호버 색상
   
   ============================================
   🎚️ 슬라이더 색상
   ============================================
   - --color-slider-indicator-color: 그룹 너비 슬라이드 호버 시 인디케이터 색상
   
   💡 팁: 테마 토글 시 기존 테마로 돌아갈 수 있습니다!
   ============================================ */

  :root {
      /* ============================================
         배경색 그룹
         ============================================ */
      --color-bg-main: #ffffff;
      --color-bg-sidebar: #f3f3f3;
      --color-bg-header: #e8e8e8;
      --color-bg-tab: #e8e8e8;
      --color-bg-editor: #ffffff;
      --color-bg-input: #ffffff;
      --color-bg-card: #f3f3f3;
      
      /* ============================================
         텍스트 색상 그룹
         ============================================ */
      --color-text-primary: #333333;
      --color-text-secondary: #666666;
      --color-text-editor: #333333;
      --color-text-input: #333333;
      --color-text-button: #ffffff;
      --color-text-statusbar: #ffffff;
      
      /* ============================================
         테두리 및 구분선 그룹
         ============================================ */
      --color-border-default: #d4d4d4;
      --color-border-input: #d4d4d4;
      --color-border-focus: #007acc;
      
      /* ============================================
         강조 색상 그룹
         ============================================ */
      --color-accent-primary: #007acc;
      --color-accent-file: #4ec9b0;
      
      /* ============================================
         탭 컴포넌트 색상
         ============================================ */
      --color-tab-active-bg: #ffffff;
      --color-tab-hover-bg: #f0f0f0;
      --color-tab-close-hover-bg: #d4d4d4;
      --color-tab-close-hover-text: #333333;
      --color-tab-drag-indicator-color: #007acc;
      --color-tab-drag-indicator-width: 2px;
      
      /* ============================================
         버튼 컴포넌트 색상
         ============================================ */
      --color-button-primary-bg: #007acc;
      --color-button-secondary-bg: #2d8474;
      --color-button-solved-ac-bg: ${solvedAcLoginColors.light['color-button-solved-ac-bg']};
      --color-button-solved-ac-text: ${solvedAcLoginColors.light['color-button-solved-ac-text']};
      
      /* ============================================
         파일 탐색기 색상
         ============================================ */
      --color-file-item-hover-bg: #f0f0f0;
      
      /* ============================================
         스크롤바 색상
         ============================================ */
      --color-scrollbar-track: #f3f3f3;
      --color-scrollbar-thumb: #cccccc;
      --color-scrollbar-thumb-hover: #b3b3b3;
      
      /* ============================================
         슬라이더 색상
         ============================================ */
      --color-slider-indicator-color: #007acc;
  }`,
};

export const skeletonCodes = {
  '파이쑝.py': `# Python 예제 코드
a, b = map(int, input().split())
print(f"{a} + {b} = {a + b}")`,

  '씨.c': `// C 예제 코드
#include <stdio.h>

int main() {
    int a, b;
    scanf("%d %d", &a, &b);
    printf("%d\\n", a + b);
    
    return 0;
}`,

  '씨쁠쁠.cpp': `// C++ 예제 코드
#include <iostream>
#include <vector>
#include <algorithm>
using namespace std;

int main() {
    ios_base::sync_with_stdio(false);
    cin.tie(NULL);
    
    int a, b;
    cin >> a >> b;
    cout << a + b << endl;
    
    return 0;
}`,

  '자바칩.java': `// Java 예제 코드
import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        
        int a = sc.nextInt();
        int b = sc.nextInt();
        System.out.println(a + b);
        
        sc.close();
    }
}`,

  '자바스크립뚜.js': `// JavaScript 예제 코드 (백준 스타일 - Node.js)
const input = require('fs').readFileSync('/dev/stdin').toString().trim().split('\\n');
const [a, b] = input[0].split(' ').map(Number);
console.log(a + b);`,

  'README.md': `# KS Code Editor 사용설명서

백준 문제를 불러와 코드를 작성하고, 예제를 실행해 결과를 비교할 수 있습니다.

## 문제를 풀고 제출하기

1. 상단에 백준 문제 번호를 입력하고 **백준 문제 가져오기**를 누릅니다. **problem.html** 자리에 문제 제목으로 된 HTML 파일이 열립니다. **HTML 소스 보기**를 누르거나 탭을 더블 클릭하면 소스와 미리보기를 전환할 수 있습니다.
2. 파일 탐색기에서 Python(.py), JavaScript(.js), C(.c), C++(.cpp), Java(.java) 파일을 열어 코드를 작성합니다.
3. **실행 결과 → 사용자 테스트 추가**에서 입력과 기대 출력을 작성합니다. 문제 없이도 추가할 수 있습니다. 빈 입력이나 빈 출력은 칸을 비우고 정답을 모르면 **기대 출력 미정**을 선택하세요. 기존 직접 입력은 이 양식의 **이전 입력 불러오기**로 가져옵니다.
4. OUTPUT 헤더의 **실행**으로 백준 예제, 사용자 테스트, AI 반례를 한 번에 실행합니다. 모바일 실행과 **Ctrl+Enter** 또는 **⌘+Enter**도 같습니다. 실행 중에는 같은 조작으로 중지합니다. 테스트가 없으면 추가 양식이 열립니다.
5. 테스트 행을 펼쳐 출력과 오류를 확인하고 복사합니다. **실패만 다시 실행**으로 실패한 테스트만 재시도합니다. 이전 코드와 미확인 결과는 통과 집계에서 제외됩니다. OUTPUT 헤더 오른쪽에서 음악 재생과 일시정지, 곡 전환을 할 수 있습니다.
6. Python은 로그인 없이 실행할 수 있고, JavaScript·C·C++·Java를 원격으로 실행하려면 solved.ac로 로그인합니다. 제출할 코드를 열고 **코드 복사**를 누릅니다. **백준 제출**로 이동한 다음 코드를 붙여넣어 제출합니다.

## 로그인과 작업 이어가기

- **solved.ac 로그인**을 누르면 내 프로필을 볼 수 있습니다. 프로필을 불러오면 **profile.html**이 **아이디.html**로 바뀌고, 상단의 **@아이디**를 눌러 열 수 있습니다.
- 비회원으로 작성한 코드는 이 브라우저에 저장됩니다. 같은 브라우저에서 로그인하고 계정에 저장된 작업공간이 아직 없다면, 새 작업을 시작하기 전에 **브라우저 작업 가져오기**를 누릅니다.
- 로그인하면 코드, 테스트, 마지막 문제와 편집한 HTML, **style.css**, 열린 탭과 에디터 그룹이 계정에 자동 저장됩니다. **클라우드에 저장됨**이 표시되면 다른 기기에서 같은 계정으로 이어서 작업할 수 있습니다.
- **문제 보관함**에서 이전 문제의 코드와 입력을 다시 열 수 있습니다. **더보기 → 백업·복원 → 저장 이력**에는 이 브라우저에서 편집한 최근 버전이 최대 20개까지 남습니다. 복원하기 직전의 작업도 이력에서 다시 열 수 있습니다.
- **저장 충돌**이 표시되면 **작업 선택**을 눌러 두 버전을 비교합니다. 지금 작업을 클라우드에 저장하려면 **현재 작업으로 덮어쓰기**를, 저장돼 있던 작업으로 돌아가려면 **클라우드 작업 열기**를 누릅니다. 두 버전 모두 이 브라우저의 저장 이력에 남습니다.
- 내려받은 파일은 **더보기 → 백업·복원 → 백업 파일 열기**에서 선택하고 **편집기에 불러오기**를 눌러 복원합니다. 기존 클라우드 저장본과 내용이 다르면 **현재 작업으로 덮어쓰기**를 눌러야 저장됩니다.

## 옜다정답 AI로 풀이 도움 받기

- 로그인 후 **옜다정답.ai**를 엽니다. 입력칸 위에서 **힌트 단계**를 선택하거나 모드에서 **반례 찾기**를 고릅니다. 답변 언어는 최근 코드에 맞춰 자동으로 선택되며 직접 바꿀 수도 있습니다. **5단계 정답**에서 확인 후 공개하고 **다시 가리기**로 잠글 수 있습니다.
- 어느 모드에서나 **현재 코드 첨부**를 선택하면 질문과 함께 코드를 보냅니다. 마지막 실행 결과가 있으면 함께 첨부합니다.
- 헤더의 **문제 번호**를 누르면 참조 중인 문제를 열 수 있습니다.
- 문제를 바꿔도 대화는 이 브라우저에 보관됩니다. 헤더의 시계 아이콘 **최근 대화**에서 이전 대화를 볼 수 있습니다.

## 옜다추천 AI로 문제 찾기

- 로그인 후 **옜다추천.ai**에서 **풀이 기록 연결**을 완료하고 원하는 난이도나 알고리즘을 질문하세요. 답변의 추천 카드를 누르면 문제를 바로 열 수 있습니다. 문제 화면의 **비슷한 문제 추천**이나 프로필의 **내 프로필로 문제 추천**에서도 시작할 수 있습니다. 예시와 제안은 초안에 들어가며 **보내기**로 요청합니다.
- **푼 문제 제외**는 기본으로 켜져 있습니다. 푼 문제도 추천받으려면 입력창 오른쪽 위에서 체크를 해제하세요. 연결을 끊으려면 헤더의 **풀이 기록 연결 해제** 아이콘을 두 번 누릅니다. 추천 대화는 같은 브라우저에서 다시 열 수 있습니다.

## 질문 보내기와 새 대화 시작하기

- 옜다정답과 옜다추천의 첫 화면에서 예시 질문 카드를 누르면 바로 전송됩니다. 직접 입력할 때는 **Enter**로 보내고 **Shift + Enter**로 줄을 바꿉니다.
- 긴 질문을 쓸 때는 작성 영역 위쪽의 손잡이를 위로 끌어 입력칸을 넓힐 수 있습니다.
- 헤더의 **+** 버튼은 한 번 누르면 색이 바뀌고, 한 번 더 누르면 새 대화를 시작합니다.

## 옜다평가

- 로그인하고 백준 문제를 가져온 뒤 코드를 실행하면 터미널의 **옜다평가**를 누를 수 있습니다. 코드를 수정하면 다시 실행해 주세요.
- 실행·로직·효율·가독성을 합산한 100점 만점 점수와 좋은 점, 개선할 점을 볼 수 있습니다. 실제 정답 여부는 백준에 제출해 확인하세요.
- 새 평가는 일일 AI 한도에서 1회를 사용합니다. 같은 문제·코드·실행 결과의 평가를 이 브라우저에서 다시 보면 한도가 차감되지 않습니다.

## 일일 AI 한도

- **코드 복사** 왼쪽에서 남은 횟수를 확인할 수 있습니다. 옜다정답·옜다추천·옜다평가는 계정당 기본 하루 50회를 공유하며 매일 자정에 한도가 초기화됩니다. 원격 실행은 횟수 제한 없이 이용할 수 있습니다.

## 화면과 단축키

- **style.css** 옆의 **Dark / Light** 버튼으로 테마를 바꿉니다. **style.css**를 열어 원하는 색을 직접 조정할 수도 있습니다.
- **Ctrl + S**를 누르면 열린 코드 파일을 다운로드합니다. **Ctrl + Z**는 실행 취소, **Ctrl + Shift + Z** 또는 **Ctrl + Y**는 다시 실행입니다. **Ctrl + 마우스 휠**로 에디터 글자 크기를 조절합니다.

문의 및 피드백은 kksan12@gmail.com으로 보내주세요.`,

  'profile.html': ``,

  'problem.html': ``,

  'input.txt': `10 20`,

  '옜다정답.ai': ``,
  '옜다추천.ai': ``,
  
  'style.css': themeTemplates.dark,
};

/**
 * EXPLORER에서 표시할 파일 순서
 */
export const fileOrder = [
  '파이쑝.py',
  '씨.c',
  '씨쁠쁠.cpp',
  '자바칩.java',
  '자바스크립뚜.js',
  'README.md',
  // 구분선 이후
  // problem.html, input.txt, style.css는 동적으로 추가
];

/**
 * 특수 파일 목록 (구분선 이후 표시)
 * 순서: profile.html, (문제이름).html, input.txt, style.css, 옜다정답.ai
 */
export const specialFiles = ['profile.html', 'input.txt', 'style.css', '옜다정답.ai', '옜다추천.ai'];

