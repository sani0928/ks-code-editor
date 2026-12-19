'use client';

import { useDrag } from 'react-dnd';
import Image from 'next/image';
import { GoCodeReview, GoSearch, GoShield, GoBook, GoGlobe, GoFile } from 'react-icons/go';
import { adminTabId, adminTabLabel } from '../../lib/editorTabs';
import { getLanguageFromFile, isCodeFile } from '../../lib/fileManager';
import { FileActions } from './FileDialog';

const ItemTypes = {
  FILE: 'file',
};

/**
 * 파일 아이템 컴포넌트
 */
export default function FileItem({ 
  filename, 
  isActive, 
  onClick, 
  onAction,
  isSpecial = false,
  currentThemeMode,
  onThemeToggle
}) {
  const isAdminTab = filename === adminTabId;
  const [{ isDragging }, drag] = useDrag({
    type: ItemTypes.FILE,
    item: { filename, type: 'file' },
    canDrag: !isAdminTab,
    collect: (monitor) => ({
      isDragging: monitor.isDragging(),
    }),
  });
  const language = getLanguageFromFile(filename);
  const isPython = language === 'python';
  const isC = language === 'c';
  const isCpp = language === 'cpp';
  const isJava = language === 'java';
  const isJavaScript = language === 'javascript';
  const isReadme = filename === 'README.md';
  const isProblemHtml = filename.endsWith('.html');
  const isStyleCss = filename === 'style.css';
  const isChatbot = filename === '옜다힌트.ai';

  const getFileIcon = () => {
    if (isPython) {
      return <Image src="/icons/python.png" alt="Python" width={16} height={16} />;
    }
    if (isC) {
      return <Image src="/icons/c.png" alt="C" width={16} height={16} />;
    }
    if (isCpp) {
      return <Image src="/icons/cpp.png" alt="C++" width={16} height={16} />;
    }
    if (isJava) {
      return <Image src="/icons/java.png" alt="Java" width={16} height={16} />;
    }
    if (isJavaScript) {
      return <Image src="/icons/javascrpt.png" alt="JavaScript" width={16} height={16} />;
    }
    if (isStyleCss) {
      return <Image src="/icons/css.png" alt="CSS" width={16} height={16} />;
    }
    if (isChatbot) {
      return <GoCodeReview size={16} color="var(--ks-hint-icon)" />;
    }
    if (filename === '옜다추천.ai') return <GoSearch size={16} color="var(--ks-recommend-icon)" aria-hidden="true" />;
    if (isAdminTab) return <GoShield size={16} color="var(--ks-error)" aria-hidden="true" />;
    if (isProblemHtml) return <GoGlobe />;
    if (isReadme) return <GoBook />;
    return <GoFile />;
  };

  return (
    <div
      ref={drag}
      data-code-file={isCodeFile(filename) || undefined}
      title={filename}
      className="workspace-file"
      data-special={isSpecial || undefined}
      data-dragging={isDragging || undefined}
    >
      <button type="button" className="workspace-file-button" aria-current={isActive ? 'true' : undefined} onClick={onClick}>
        <span className="file-icon" aria-hidden="true">
          {getFileIcon()}
        </span>
        <span>{isAdminTab ? adminTabLabel : filename}</span>
      </button>
      {onAction && isCodeFile(filename) && <FileActions filename={filename} onAction={onAction} />}
      {isStyleCss && onThemeToggle && (
        <select className="theme-toggle" aria-label="테마 선택" value={currentThemeMode}
          onClick={event => event.stopPropagation()}
          onChange={event => onThemeToggle(event.target.value)}>
          <option value="dark">Dark</option>
          <option value="light">Light</option>
          <option value="custom">Custom</option>
        </select>
      )}
    </div>
  );
}

