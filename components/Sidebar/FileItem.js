'use client';

import { useDrag } from 'react-dnd';
import Image from 'next/image';
import { GoCodeReview, GoSearch, GoShield } from 'react-icons/go';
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
  const isProblemHtml = filename.endsWith('.html') && filename !== 'style.css';
  const isStyleCss = filename === 'style.css';
  const isChatbot = filename === '옜다정답.ai';

  const getFileIcon = () => {
    if (isPython) {
      return <Image src="/icons/python.png" alt="Python" width={16} height={16} style={{ display: 'inline-block' }} />;
    }
    if (isC) {
      return <Image src="/icons/c.png" alt="C" width={16} height={16} style={{ display: 'inline-block' }} />;
    }
    if (isCpp) {
      return <Image src="/icons/cpp.png" alt="C++" width={16} height={16} style={{ display: 'inline-block' }} />;
    }
    if (isJava) {
      return <Image src="/icons/java.png" alt="Java" width={16} height={16} style={{ display: 'inline-block' }} />;
    }
    if (isJavaScript) {
      return <Image src="/icons/javascrpt.png" alt="JavaScript" width={16} height={16} style={{ display: 'inline-block' }} />;
    }
    if (isStyleCss) {
      return <Image src="/icons/css.png" alt="CSS" width={16} height={16} style={{ display: 'inline-block' }} />;
    }
    if (isChatbot) {
      return <GoCodeReview size={16} style={{ display: 'inline-block', color: 'white' }} />;
    }
    if (filename === '옜다추천.ai') return <GoSearch size={16} color="#fff" aria-hidden="true" />;
    if (isAdminTab) return <GoShield size={16} color="#b04b64" aria-hidden="true" />;
    if (isProblemHtml) return '🌐';
    if (isReadme) return '📝';
    return '📄';
  };

  return (
    <div
      ref={drag}
      data-code-file={isCodeFile(filename) || undefined}
      title={filename}
      style={{
        padding: '4px 10px',
        cursor: 'pointer',
        fontSize: '13px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        color: isSpecial ? 'var(--color-accent-file)' : 'var(--color-text-primary)',
        backgroundColor: isActive ? 'var(--color-bg-header)' : 'transparent',
        opacity: isDragging ? 0.5 : 1,
      }}
      onMouseEnter={(e) => {
        if (!isActive) {
          e.currentTarget.style.backgroundColor = 'var(--color-file-item-hover-bg)';
        }
      }}
      onMouseLeave={(e) => {
        if (!isActive) {
          e.currentTarget.style.backgroundColor = 'transparent';
        }
      }}
    >
      <button type="button" className="workspace-file-button" aria-current={isActive ? 'true' : undefined} onClick={onClick}>
        <span style={{ 
          marginRight: '6px', 
          width: '16px', 
          height: '16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0
        }}>
          {getFileIcon()}
        </span>
        <span>{isAdminTab ? adminTabLabel : filename}</span>
      </button>
      {onAction && isCodeFile(filename) && <FileActions filename={filename} onAction={onAction} />}
      {isStyleCss && onThemeToggle && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onThemeToggle();
          }}
          style={{
            padding: '2px 6px',
            fontSize: '10px',
            backgroundColor: 'transparent',
            border: '1px solid var(--color-border-default)',
            borderRadius: '3px',
            color: 'var(--color-text-primary)',
            cursor: 'pointer',
            transition: 'all 0.2s',
            whiteSpace: 'nowrap',
            marginLeft: '8px',
            flexShrink: 0
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = 'var(--color-bg-sidebar)';
            e.currentTarget.style.borderColor = 'var(--color-accent-primary)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'transparent';
            e.currentTarget.style.borderColor = 'var(--color-border-default)';
          }}
          title={currentThemeMode === 'custom' ? '테마 토글 (Custom → 이전 테마로 복원)' : '테마 토글 (Dark ↔ Light)'}
        >
          {currentThemeMode === 'dark' ? 'Dark' : currentThemeMode === 'light' ? 'Light' : 'Custom'}
        </button>
      )}
    </div>
  );
}

