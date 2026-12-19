'use client';

import FileItem from './FileItem';
import { getSortedFileList, specialFiles } from '../../lib/fileManager';
import { adminTabId } from '../../lib/editorTabs';

/**
 * 파일 탐색기 컴포넌트
 */
export default function FileExplorer({ 
  files, 
  currentFile, 
  onFileClick,
  onAction,
  canAdmin,
  currentThemeMode,
  onThemeToggle
}) {
  const sortedFiles = getSortedFileList(files).filter(file => file !== 'input.txt');
  
  // 구분선 위치 찾기 (첫 번째 특수 파일의 인덱스)
  const separatorIndex = sortedFiles.findIndex(f => 
    specialFiles.includes(f) || f.endsWith('.html')
  );
  
  const regularFiles = separatorIndex >= 0 ? sortedFiles.slice(0, separatorIndex) : sortedFiles;
  const special = separatorIndex >= 0 ? sortedFiles.slice(separatorIndex) : [];
  if (canAdmin) special.push(adminTabId);

  return (
    <div className="workspace-files">
      {regularFiles.map((filename) => (
        <FileItem
          key={filename}
          onAction={onAction}
          filename={filename}
          isActive={currentFile === filename}
          onClick={() => onFileClick(filename)}
          currentThemeMode={currentThemeMode}
          onThemeToggle={onThemeToggle}
        />
      ))}
      {special.length > 0 && (
        <>
          <hr />
          {special.map((filename) => (
            <FileItem
              key={filename}
              filename={filename}
              isActive={currentFile === filename}
              onClick={() => onFileClick(filename)}
              isSpecial={true}
              currentThemeMode={currentThemeMode}
              onThemeToggle={onThemeToggle}
            />
          ))}
        </>
      )}
    </div>
  );
}

