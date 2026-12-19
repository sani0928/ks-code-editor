/**
 * 언어별 스켈레톤 코드 정의
 */

// solved.ac 로그인 버튼의 테마별 기본 색상
export const solvedAcLoginColors = {
  dark: { 'color-button-solved-ac-bg': '#36784d', 'color-button-solved-ac-text': '#ffffff' },
  light: { 'color-button-solved-ac-bg': '#17CE3A', 'color-button-solved-ac-text': '#102015' },
};

// 2.3 이전의 33개 키를 그대로 비교해 저장된 기본 파일을 구분한다.
export const previousPalette = {
  "dark": {
    "color-bg-main": "#1e1e1e",
    "color-bg-sidebar": "#252526",
    "color-bg-header": "#303031",
    "color-bg-tab": "#29292a",
    "color-bg-editor": "#1e1e1e",
    "color-bg-input": "#1e1e1e",
    "color-bg-card": "#252526",
    "color-text-primary": "#cccccc",
    "color-text-secondary": "#a4a4a8",
    "color-text-editor": "#cccccc",
    "color-text-input": "#cccccc",
    "color-text-button": "#ffffff",
    "color-text-statusbar": "#a4a4a8",
    "color-border-default": "#3b3b3d",
    "color-border-input": "#49494b",
    "color-border-focus": "#ababaf",
    "color-accent-primary": "#c8c8ca",
    "color-accent-file": "#acacb0",
    "color-tab-active-bg": "#1e1e1e",
    "color-tab-hover-bg": "#323233",
    "color-tab-close-hover-bg": "#3b3b3d",
    "color-tab-close-hover-text": "#cccccc",
    "color-tab-drag-indicator-color": "#c8c8ca",
    "color-tab-drag-indicator-width": "2px",
    "color-button-primary-bg": "#34669d",
    "color-button-secondary-bg": "#39393b",
    "color-button-solved-ac-bg": "#36784d",
    "color-button-solved-ac-text": "#ffffff",
    "color-file-item-hover-bg": "#303031",
    "color-scrollbar-track": "#252526",
    "color-scrollbar-thumb": "#565e6c",
    "color-scrollbar-thumb-hover": "#7a869a",
    "color-slider-indicator-color": "#c8c8ca"
  },
  "light": {
    "color-bg-main": "#f4f6f8",
    "color-bg-sidebar": "#ffffff",
    "color-bg-header": "#edf0f4",
    "color-bg-tab": "#edf0f4",
    "color-bg-editor": "#f4f6f8",
    "color-bg-input": "#f4f6f8",
    "color-bg-card": "#ffffff",
    "color-text-primary": "#1f2733",
    "color-text-secondary": "#526073",
    "color-text-editor": "#1f2733",
    "color-text-input": "#1f2733",
    "color-text-button": "#ffffff",
    "color-text-statusbar": "#526073",
    "color-border-default": "#d4d9e1",
    "color-border-input": "#c6c6c9",
    "color-border-focus": "#616167",
    "color-accent-primary": "#37373b",
    "color-accent-file": "#58585d",
    "color-tab-active-bg": "#f4f6f8",
    "color-tab-hover-bg": "#e7e7e9",
    "color-tab-close-hover-bg": "#d4d9e1",
    "color-tab-close-hover-text": "#1f2733",
    "color-tab-drag-indicator-color": "#37373b",
    "color-tab-drag-indicator-width": "2px",
    "color-button-primary-bg": "#2f639d",
    "color-button-secondary-bg": "#e7e7ea",
    "color-button-solved-ac-bg": "#17CE3A",
    "color-button-solved-ac-text": "#102015",
    "color-file-item-hover-bg": "#edf0f4",
    "color-scrollbar-track": "#ffffff",
    "color-scrollbar-thumb": "#a1aab6",
    "color-scrollbar-thumb-hover": "#758193",
    "color-slider-indicator-color": "#37373b"
  }
};

const groups = [
  ['코드 에디터', {
    'editor-font-size': ['14px', '14px', '글자 크기 10~32px'],
    'editor-line-height': ['19px', '19px', '줄 높이 14~64px, 글자보다 최소 2px 크게'],
    'editor-font-family': ["'Consolas', 'Courier New', monospace", "'Consolas', 'Courier New', monospace", '설치된 글꼴을 우선순위대로 입력'],
    'color-bg-editor': '코드 배경', 'color-text-editor': '기본 글자',
    'editor-cursor-color': ['#c8c8ca', '#37373b', '커서'],
    'editor-selection-bg': ['#49494a', '#c4c6ca', '선택 영역'],
    'editor-line-highlight': ['#303031', '#edf0f4', '현재 줄'],
    'editor-line-number': ['#a4a4a8', '#526073', '줄 번호'],
  }],
  ['작업공간', {
    'color-bg-main': '기본 배경', 'color-bg-sidebar': '사이드바',
    'color-bg-header': ['#252526', '#ffffff', '상단 헤더'],
    'color-bg-output': ['#1e1e1e', '#f4f6f8', 'OUTPUT'],
    'color-bg-dialog': ['#1e1e1e', '#f4f6f8', '대화 상자'],
    'color-bg-card': '대화 카드', 'color-bg-input': '입력란',
    'color-bg-hover': ['#2f2f30', '#f2f2f3', '마우스를 올린 항목'],
    'color-bg-selected': ['#39393a', '#e4e5e7', '선택한 항목'],
    'color-bg-tab': '탭 영역', 'color-tab-active-bg': '활성 탭',
  }],
  ['글자와 버튼', {
    'color-text-primary': '본문', 'color-text-secondary': '보조 문구',
    'color-text-input': '입력란 글자', 'color-text-statusbar': '하단 상태 표시줄',
    'color-accent-primary': '강조와 드래그 표시', 'color-accent-file': '문제 파일 아이콘',
    'color-button-primary-bg': '주요 버튼', 'color-button-secondary-bg': ['#252526', '#ffffff', '가져오기와 문제 보관함 버튼'],
    'color-text-button': '주요 버튼 글자',
  }],
  ['옜다 시리즈', {
    'color-ai-hint': ['#8cbcff', '#1958a8', '옜다힌트 아이콘'],
    'color-ai-recommend': ['#85d89c', '#256837', '옜다추천 아이콘'],
    'color-ai-evaluation': ['#7048c3', '#7048c3', '옜다평가 버튼'],
    'color-ai-counterexample': ['#ac5137', '#ac5137', '옜다반례 버튼'],
  }],
  ['상태와 테두리', {
    'color-success': ['#8cbea0', '#11653e', '성공'],
    'color-warning': ['#cfb47f', '#875100', '주의'],
    'color-error': ['#d99999', '#b12639', '오류'],
    'color-border-default': '구분선', 'color-border-input': '입력란 테두리',
    'color-border-focus': '포커스 테두리',
    'color-scrollbar-track': '스크롤바 배경', 'color-scrollbar-thumb': '스크롤바 손잡이',
  }],
];

export function themeFile(mode, custom) {
  const name = mode === 'dark' ? 'Dark' : 'Light';
  const extra = new Map(Object.entries(custom ?? {}));
  extra.delete('custom-theme'); // 이전 Custom 구분용 변수

  const lines = [
    '/* KS Code Editor · ' + (custom ? 'Custom (' + name + ')' : name) + ' */',
    '/* 색상은 #RGB, #RRGGBB 또는 rgb(0, 0, 0) 형식으로 입력하세요. */',
    '/* 잘못된 값은 기본값으로 표시해요. Custom은 테마 전환 시 이 기기에 보관돼요. */',
    ':root {',
  ];
  for (const [section, fields] of groups) {
    lines.push('  /* ' + section + ' */');
    for (const [key, entry] of Object.entries(fields)) {
      const [value, label] = typeof entry === 'string'
        ? [previousPalette[mode][key], entry] : [entry[mode === 'dark' ? 0 : 1], entry[2]];
      const field = extra.get(key) ?? value;
      extra.delete(key);
      lines.push(('  --' + key + ': ' + field + ';').padEnd(47) + ' /* ' + label + ' */');
    }
    lines.push('');
  }
  if (extra.size) {
    lines.push('  /* 이전 설정과 사용자 추가 변수 */');
    for (const [key, value] of extra) lines.push('  --' + key + ': ' + value + ';');
  } else lines.pop();
  return [...lines, '}'].join('\n');
}

export const themeTemplates = { dark: themeFile('dark'), light: themeFile('light') };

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

처음이라면 백준 1000번으로 시작해 보세요. Python은 로그인 없이 실행할 수 있습니다.
새 기능과 화면 예시는 **더보기 → 업데이트 내역**에서 볼 수 있습니다.

## 1. 첫 문제 풀기 · 1000번 A+B

1. 상단에 **1000**을 입력하고 **백준 문제 가져오기**를 누릅니다.
2. 왼쪽에서 **파이쑝.py**를 열고 아래 코드로 바꿉니다.

~~~python
a, b = map(int, input().split())
print(a + b)
~~~

3. OUTPUT의 **실행**을 누릅니다. 예제 입력이 1 2라면 출력은 3입니다.
4. **코드 복사 → 백준 제출**을 누르고 백준에서 코드를 붙여넣어 제출합니다.

예제 통과는 백준 정답 판정과 다릅니다. 채점 결과는 백준에서 확인하세요.
JavaScript, C, C++, Java는 solved.ac로 로그인한 뒤 원격으로 실행할 수 있습니다.

## 2. 테스트 추가와 실행

- **실행**은 백준 예제, 사용자 테스트, 목록에 추가한 AI 반례를 모두 실행합니다.
- **사용자 테스트 추가**에서 입력과 기대 출력을 작성하세요. 문제를 열지 않아도 됩니다.
- 입력이나 정답이 빈 문자열이면 해당 칸을 비우세요. 정답을 모르면 **기대 출력 미정**을 선택합니다.
- 예전 input.txt에 작성한 내용은 추가 양식에서 **이전 입력 불러오기**로 가져올 수 있습니다.
- 테스트를 펼치면 기대 출력과 실제 출력을 비교하고 출력이나 오류를 복사할 수 있습니다.
- 실행 중에는 **중지**, 수정한 뒤에는 **실패만 다시 실행**을 사용하세요.
- 이전 코드의 결과와 정답을 확인할 수 없는 결과는 통과 집계에서 제외됩니다.

## 3. AI로 문제 찾기와 풀이 점검하기

solved.ac로 로그인하세요. 왼쪽 탐색기에서 **옜다추천**과 **옜다힌트**를, OUTPUT에서 **옜다평가**와 **옜다반례**를 열 수 있습니다.

### 옜다추천.ai · 다음 문제 찾기

- 회원 로그인에는 solved.ac 풀이 기록 조회 동의가 필요합니다.
- 원하는 조건을 적고 **보내기**를 누릅니다.
- 예시 질문이나 **비슷한 문제 추천**을 누르면 초안이 채워집니다. 전송 전에 수정할 수 있습니다.
- 예시: 아직 풀지 않은 너비 우선 탐색 문제를 쉬움, 적정, 도전 난이도로 하나씩 추천해 줘.
- **푼 문제 제외**는 기본으로 켜져 있습니다. 추천 이유를 읽고 카드를 눌러 문제를 여세요.

### 옜다힌트.ai · 필요한 만큼 힌트 받기

- **문제 이해 → 풀이 방향 → 알고리즘 → 의사코드 → 정답** 중 원하는 단계를 선택합니다.
- 5단계는 확인한 뒤에만 정답을 공개합니다. **다시 가리기**로 숨길 수 있습니다.
- **현재 코드 첨부**로 코드를 보내거나 **코드·실행 결과 첨부**로 실패한 테스트까지 함께 질문하세요.
- **반례 질문**으로 놓친 조건을 물어보고, **최근 대화**에서 문제별 질문을 다시 열 수 있습니다.

### 옜다평가 · 내 코드 분석하기

- 문제를 열고 테스트를 실행한 뒤 OUTPUT에서 **옜다평가**를 누릅니다. 코드를 고쳤다면 다시 실행하세요.
- 실행·로직·효율·가독성 점수와 감점 이유를 확인하고, 실행 근거와 AI 분석을 구분해 읽어 보세요.

### 옜다반례 · 놓친 입력 확인하기

- OUTPUT에서 **옜다반례**를 열고 새 입력을 탐색하세요. 새로 탐색할 때만 AI 한도 1회를 사용합니다.
- 옜다평가와 옜다반례는 같은 문제에서 발견한 반례를 공유합니다. **저장된 반례**에서 다시 실행하거나 **테스트에 추가**해 전체 테스트에 포함하세요.
- **현재 코드로 자동 실행**은 Python에서 기본으로 켜져 있습니다. 원격 언어는 직접 켜야 하며 실행 사용량이 발생합니다.
- 기존 테스트 실패와 AI 제안을 구분해 확인하세요. AI 예상과 실제 출력이 달라도 기대 출력이 검증되지 않으면 오답으로 판정하지 않습니다.

상단 프로필 옆 **AI 일일 한도**는 남은 횟수/전체 한도입니다. 잔여량이 60% 이상이면 초록, 20% 이상 60% 미만이면 주황, 20% 미만이면 빨강으로 표시됩니다.
옜다힌트, 옜다추천, 옜다평가, 옜다반례와 AI 커리큘럼이 한도를 공유하며 한국 시간으로 매일 자정에 초기화됩니다.

## 4. 내 학습 · 기록과 복습

로그인 후 **더보기 → 내 학습**을 엽니다.

- **대시보드**에서 월간 학습 달력, 연속 학습일, 알고리즘별 기록을 확인합니다.
- **학습 목표**에서 주간 목표 문제 수를 정합니다. 위젯과 앱 내 알림은 각각 켤 수 있습니다.
- **오답노트**에 남기려면 실패한 테스트 옆의 **오답 기록**을 누르세요. 복습일과 메모를 정하고, 같은 입력으로 재도전해 두 풀이를 비교할 수 있습니다.
- **커리큘럼**에서 목표 티어와 주당 학습 시간을 정합니다. 일정만 수정하거나, 완료한 주차를 유지하고 남은 계획만 AI에 다시 요청할 수 있습니다.
- 해결을 확인하면 문제 제목 옆에 **✓ 해결**이 표시됩니다. 커리큘럼은 solved.ac에서 해결한 새 문제와 오답노트 재도전을 통과한 복습을 집계합니다.
- 모든 과제를 마친 뒤 **주차 완료**를 눌러 확정하세요. 반영이 늦으면 **진행률 새로고침**을 누르세요. AI 한도는 차감되지 않습니다.
- 완료하거나 건너뛴 주차는 5초 동안 **실행 취소**로 되돌릴 수 있습니다. 이후에도 가장 최근 주차부터 취소할 수 있으며 AI 이용 횟수는 차감되지 않습니다.
- 4주를 마치면 **새 커리큘럼 시작**을 선택하세요. 새 계획을 저장하면 기존 계획은 **이전 계획 보기**에 보관됩니다.
- **프로필**에서 solved.ac 티어와 레이팅 구성, 스트릭, 최근 해결 문제를 확인하세요. 상단 **@아이디**로 바로 열 수 있습니다.
- 최근 문제를 누르면 에디터에 열립니다. **내 프로필로 문제 추천**을 누르면 옜다추천.ai에 질문 초안이 채워집니다.

## 5. 에디터 펫 · 풀이와 함께 성장하기

- **더보기 → 에디터 펫**에서 아기 드래곤과 아기 고양이를 미리 보세요. solved.ac 브론즈 이상 회원은 **OUTPUT 위에 표시**를 켜서 펫을 만날 수 있습니다.
- **내 티어 자동 착용**을 선택하거나 이미 해금한 외형을 직접 고르세요. 설정은 변경하면 자동으로 저장됩니다.
- **성장과 장식**에서 스킨마다 다른 이름을 지어 주세요. 레벨과 친밀도는 두 스킨이 공유합니다.
- **더보기 → 데이터 관리 → 동기화**에서 에디터 펫의 저장 상태를 확인하고 **전체 새로고침**으로 다른 기기의 변경을 불러오세요.
- 펫을 끌어 위치를 옮기거나 **자유롭게 움직이기**를 끄면 한곳에 머물게 할 수 있습니다.
- 설정 창의 펫 그림을 누르면 하루 한 번 친밀도가 올라갑니다. 학습과 주간 목표로 얻은 보상은 **성장과 장식**에서 확인하세요.

## 6. 모의시험 · 시간 안에 풀기

1. **더보기 → 모의시험**을 열고 문제 번호를 쉼표나 공백으로 구분해 입력합니다.
2. 제한 시간, 언어, 코드 템플릿을 선택하고 **모의시험 시작**을 누릅니다.
3. 문제를 전환하며 답안을 작성하고, 다시 볼 문제에는 별표를 남깁니다.
4. **시험 종료** 후 결과에서 문제를 선택해 답안을 복습합니다.

시험을 접어도 시간은 계속 흐릅니다. 같은 브라우저에서 다시 열면 진행 중인 시험을 이어갈 수 있습니다.
답안은 일반 풀이와 별도로 이 브라우저에 저장됩니다. 작성한 문제 수는 정답 수와 다르며 백준에 자동 제출되지 않습니다.

## 7. 저장과 복구

- **비회원**의 작업은 현재 브라우저에 저장됩니다. 첫 로그인 후 계정에 작업이 없다면 **브라우저 작업 가져오기**를 선택하세요.
- **클라우드에 저장됨**을 확인하면 다른 기기에서도 같은 계정으로 작업을 이어갈 수 있습니다.
- 상단 **백준 문제 가져오기** 옆 **문제 보관함**에서 이전 문제의 코드와 테스트를 다시 엽니다.
- **더보기 → 데이터 관리 → 동기화**에서 회원 설정과 학습 자료의 동기화 상태를 확인합니다. 대화는 기기별로 직접 켤 수 있습니다.
- **더보기 → 데이터 관리 → 작업공간 이력**에서 최근 버전을 비교하고 복원합니다.
- **저장 충돌**이 발생하면 **작업 선택**에서 두 버전을 비교하세요. 어느 쪽을 남길지 확실하지 않다면 먼저 두 사본을 모두 내려받으세요.
- **더보기 → 데이터 관리 → 백업·복원**에서 작업공간을 JSON으로 내려받거나 **백업 파일 열기**로 불러옵니다. 학습 기록과 모의시험은 이 백업에 포함되지 않습니다.

## 8. 편집기 설정과 단축키

- **더보기 → 편집기 설정**에서 자동완성, 코드 템플릿, 사용자 스니펫, Vim 모드를 설정합니다.
- **style.css** 옆의 **Dark / Light / Custom**으로 테마를 선택하세요. 파일에서 색상·글꼴·줄 높이를 바꾸면 바로 적용되며, 전환 전 Custom은 이 브라우저에 계정별로 보관됩니다.
- 모바일에서는 **문제 · 코드 · 실행 결과 · 힌트 · 추천** 탭을 전환하고 코드 화면의 편집 보조 키를 사용하세요.
- **Ctrl+Enter / ⌘+Enter**로 전체 테스트를 실행하거나 중지합니다.
- **Ctrl+S**는 현재 코드 파일만 내려받습니다. 전체 작업은 **데이터 관리 → 백업·복원**을 사용하세요.
- **Ctrl+Z**는 실행 취소, **Ctrl+Shift+Z / Ctrl+Y**는 다시 실행입니다.
- **Ctrl+마우스 휠**로 편집기 글자 크기를 조절합니다.

로그아웃하려면 **더보기 → 로그아웃**을 누르고 버튼 색이 바뀌면 한 번 더 누르세요.

문의 및 피드백은 kksan12@gmail.com으로 보내주세요.`,

  'problem.html': ``,

  'input.txt': `10 20`,

  '옜다힌트.ai': ``,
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
 * 순서: (문제이름).html, input.txt, style.css, 옜다추천.ai, 옜다힌트.ai
 */
export const specialFiles = ['input.txt', 'style.css', '옜다추천.ai', '옜다힌트.ai'];

