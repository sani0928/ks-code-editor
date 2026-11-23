'use client';

import { useState, useEffect } from 'react';
import { createInitialFiles } from '../lib/fileManager';
import { addMissingLoginButtonColors } from '../lib/theme';
import { 
  saveFiles,
  loadTheme,
  loadFiles, 
  saveCurrentFile, 
  loadCurrentFile,
  saveOpenTabs,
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
      const initialFiles = createInitialFiles();
      const savedTheme = guest ? loadTheme() : savedFiles?.['style.css'];
      const restoredFiles = { ...initialFiles, ...savedFiles };
      if (savedTheme) restoredFiles["style.css"] = addMissingLoginButtonColors(savedTheme);

      // 저장소는 첫 클라이언트 렌더 이후에 읽습니다.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFiles(restoredFiles);

      const savedCurrentFile = guest ? loadCurrentFile() : initialSnapshot?.currentFile;
      if (savedCurrentFile) {
        setCurrentFile(savedCurrentFile);
      }
      
      const savedOpenTabs = guest ? loadOpenTabs() : initialSnapshot?.openTabs;
      if (savedOpenTabs && (!guest || savedOpenTabs.length > 0)) {
        setOpenTabs(savedOpenTabs);
      }
      
    }
  }, [guest, initialSnapshot]);

  useEffect(() => {
    if (guest && isInitialized) {
      saveCurrentFile(currentFile);
    }
  }, [currentFile, guest, isInitialized]);

  useEffect(() => {
    if (guest && isInitialized) {
      saveOpenTabs(openTabs);
    }
  }, [openTabs, guest, isInitialized]);

  useEffect(() => {
    if (guest && files !== null) saveFiles(files);
  }, [files, guest]);

  const updateFile = (filename, content) => {
    setFiles(prev => prev?.[filename] === content ? prev : { ...prev, [filename]: content });
  };

  const addFile = (filename, content = '') => {
    setFiles(prev => ({
      ...prev,
      [filename]: content
    }));
  };

  const openFile = (filename) => {
    setFiles(previous => previous && Object.hasOwn(previous, filename) ? previous : { ...previous, [filename]: '' });
    setOpenTabs(tabs => tabs.includes(filename) ? tabs : [...tabs, filename]);
    setCurrentFile(filename);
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
    addFile,
    openFile,
    isInitialized
  };
}

