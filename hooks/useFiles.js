'use client';

import { useState, useEffect } from 'react';
import { restoreFiles } from '../lib/workspaceRecovery.js';
import { loadTheme, loadFiles } from '../lib/storage.js';

export function useFiles(initialSnapshot) {
  const [files, setFiles] = useState(null);
  const guest = initialSnapshot === undefined;

  useEffect(() => {
    const savedFiles = guest ? loadFiles() : initialSnapshot?.files;
    const savedTheme = guest ? loadTheme() : savedFiles?.['style.css'];
    // 저장소는 첫 클라이언트 렌더 이후에 읽습니다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFiles(restoreFiles(savedFiles, savedTheme, initialSnapshot?.solutions));
  }, [guest, initialSnapshot]);

  function updateFile(filename, content) {
    setFiles(prev => !prev || !Object.hasOwn(prev, filename) || prev[filename] === content
      ? prev : { ...prev, [filename]: content });
  }

  return { files: files ?? {}, setFiles, updateFile, isInitialized: files !== null };
}
