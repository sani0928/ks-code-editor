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
export function useFiles() {
  const [files, setFiles] = useState(null);
  const [currentFile, setCurrentFile] = useState('파이쑝.py');
  const [openTabs, setOpenTabs] = useState(['파이쑝.py']);
  const isInitialized = files !== null;

  // 초기 로드: localStorage에서 파일 로드
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedFiles = loadFiles();
      const initialFiles = createInitialFiles();
      const savedTheme = loadTheme();
      if (savedTheme) initialFiles["style.css"] = addMissingLoginButtonColors(savedTheme);
      
      // 저장소는 첫 클라이언트 렌더 이후에 읽습니다.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFiles({ ...initialFiles, ...savedFiles });

      const savedCurrentFile = loadCurrentFile();
      if (savedCurrentFile) {
        setCurrentFile(savedCurrentFile);
      }
      
      const savedOpenTabs = loadOpenTabs();
      if (savedOpenTabs && savedOpenTabs.length > 0) {
        setOpenTabs(savedOpenTabs);
      }
      
    }
  }, []);

  useEffect(() => {
    if (isInitialized) {
      saveCurrentFile(currentFile);
    }
  }, [currentFile, isInitialized]);

  useEffect(() => {
    if (isInitialized) {
      saveOpenTabs(openTabs);
    }
  }, [openTabs, isInitialized]);

  useEffect(() => {
    if (files !== null) saveFiles(files);
  }, [files]);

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
    if (!files || !Object.hasOwn(files, filename)) {
      addFile(filename);
    }
    if (!openTabs.includes(filename)) {
      setOpenTabs(prev => [...prev, filename]);
    }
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

