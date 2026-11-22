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

  'README.md': `# KS Code Editor
KS Code Editor는 백준(https://www.acmicpc.net) 문제를 편리하게 풀 수 있도록 도와주는 웹 기반 코드 에디터입니다.

## 주의사항
- solved.ac로 로그인하면 내 프로필과 맞춤형 챗봇을 이용할 수 있습니다.
- 전체화면을 권장합니다. (중앙 상단의 타이틀 혹은 F11 키 누르면 전체화면 가능)

## 키보드 단축키

### 편집 단축키
- Ctrl + Z: 실행 취소 (Undo)
- Ctrl + Shift + Z: 다시 실행 (Redo)
- Ctrl + Y: 다시 실행 (Redo)
- Ctrl + 휠: 에디터 확대/축소

### 파일 단축키
- Ctrl + S: 코드 파일 다운로드

## 기능

### 에디터 기능
- Monaco Editor 기반
- 다중 파일 편집
- 구문 강조
- 자동 완성
- 코드 폴딩
- 탭 드래그 앤 드롭
- 에디터 그룹 너비 조절
- 터미널 패널 펼치고 접기

### 백준 문제 풀이
- 백준 문제 번호로 문제 정보 자동 불러오기
- 문제 HTML 미리보기 (탭 더블 클릭으로 미리보기/코드 전환)
- input.txt에 자동 입력 (예제 입력 1)
- 백준 제출 페이지로 코드 복사 및 이동

### AI 챗봇 (옜다정답 AI)
- 유저 프로필과 문제 정보를 반영한 맞춤형 설명 제공
- 실력 향상을 위한 정답 가리기 모드 (직접적인 정답 제공 X)

### 접근성·사용성 강화
- 백준 유저 프로필 미리보기 (탭 더블 클릭으로 미리보기/코드 전환)
- 커스텀 테마 설정 (Dark/Light 기본 테마 제공)
- 마지막으로 풀던 문제 저장
- 코딩과 어울리는 다양한 음악 제공 (Track 7이 최고)

## EXPLORER 탭 파일 정보

### 코드 실행
- **파이쑝.py**: Python 3.10
- **씨.c**: C 10.2.0
- **씨쁠쁠.cpp**: C++ 10.2.0
- **자바칩.java**: Java 15.0.2
- **자바스크립뚜.js**: JavaScript 18.15.0

### 그 외
- **README.md**: KS Code Editor 설명서
- **profile.html**: 로그인 후 아이디.html로 바뀌는 solved.ac 프로필
- **problem.html**: 가져온 백준 문제
- **input.txt**: 코드 실행 시 넣을 입력 값이 저장된 txt 파일
- **style.css**: 세부적인 커스텀 테마 색상 설정
- **옜다정답.ai**: 문제 풀이를 도와주는 AI 챗봇

*문의 및 피드백: kksan12@gmail.com*`,

  'profile.html': ``,

  'problem.html': ``,

  'input.txt': `10 20`,

  '옜다정답.ai': ``,
  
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
export const specialFiles = ['profile.html', 'input.txt', 'style.css', '옜다정답.ai'];

