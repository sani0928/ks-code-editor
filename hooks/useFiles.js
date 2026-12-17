'use client';

import { useState, useEffect } from 'react';
import { restoreFiles } from '../lib/workspaceRecovery';
import { firstWorkspaceFile } from '../lib/workspaceSnapshot';
import { 
  loadTheme,
  loadFiles,
  loadCurrentFile,
  loadOpenTabs
} from '../lib/storage';

/**
 * 파일 관리 훅
 */
export function useFiles(initialSnapshot) {
  const [files, setFiles] = useState(null);
  const [currentFile, setCurrentFile] = useState('파이쑝.py');
  const [openTabs, setOpenTabs] = useState(['파이쑝.py']);
  const isInitialized = files !== null;
  const guest = initialSnapshot === undefined;

  // 초기 로드: localStorage에서 파일 로드
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedFiles = guest ? loadFiles() : initialSnapshot?.files;
      const savedTheme = guest ? loadTheme() : savedFiles?.['style.css'];
      const restoredFiles = restoreFiles(savedFiles, savedTheme, initialSnapshot?.solutions);

      // 저장소는 첫 클라이언트 렌더 이후에 읽습니다.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFiles(restoredFiles);

      const savedCurrentFile = guest ? loadCurrentFile() : initialSnapshot?.currentFile;
      const fallback = firstWorkspaceFile(restoredFiles);
      setCurrentFile(savedCurrentFile && (Object.hasOwn(restoredFiles, savedCurrentFile)
        || savedCurrentFile === initialSnapshot?.problem?.filename) ? savedCurrentFile : fallback);
      
      const savedOpenTabs = guest ? loadOpenTabs() : initialSnapshot?.openTabs;
      setOpenTabs(Array.isArray(savedOpenTabs) && (!guest || savedOpenTabs.length > 0) ? savedOpenTabs : [fallback]);
      
    }
  }, [guest, initialSnapshot]);

  const updateFile = (filename, content) => {
    setFiles(prev => !prev || !Object.hasOwn(prev, filename) || prev[filename] === content
      ? prev : { ...prev, [filename]: content });
  };

  const openFile = (filename) => {
    if (!files || !Object.hasOwn(files, filename)) return false;
    setOpenTabs(tabs => tabs.includes(filename) ? tabs : [...tabs, filename]);
    setCurrentFile(filename);
    return true;
  };

  // files가 null이면 빈 객체 반환 (hydration 에러 방지)
  return {
    files: files || {},
    currentFile,
    openTabs,
    setFiles,
    setCurrentFile,
    setOpenTabs,
    updateFile,
    openFile,
    isInitialized
  };
}

