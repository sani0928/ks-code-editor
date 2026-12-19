'use client';

import { adminTabId } from '../../lib/editorTabs';

/**
 * 하단 상태바 컴포넌트
 */
export default function StatusBar({ cursorPosition, language, filename }) {
  const isAdminTab = filename === adminTabId;
  // 언어 표시 이름 매핑
  const languageDisplayMap = {
    'cpp': 'C++',
    'css': 'CSS',
    'html': 'HTML',
    'javascript': 'JavaScript'
  };

  let displayLanguage;
  if (isAdminTab) {
    displayLanguage = '관리자 대시보드';
  } else if (filename?.endsWith('.ai')) {
    displayLanguage = 'AI';
  } else {
    // 매핑된 이름이 있으면 사용, 없으면 첫 글자만 대문자로 변환
    displayLanguage = languageDisplayMap[language] || 
      (language.charAt(0).toUpperCase() + language.slice(1));
  }

  return (
    <footer className="workspace-status">
      <div>
        {!isAdminTab && <>
          <span>{cursorPosition}</span>
          <span className="status-detail">Spaces: 4</span>
          <span className="status-detail">UTF-8</span>
        </>}
        <strong>{displayLanguage}</strong>
      </div>
      <a href="mailto:kksan12@gmail.com"><span>문의 및 피드백</span> kksan12@gmail.com</a>
    </footer>
  );
}
