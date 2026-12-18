'use client';

import { useState, useRef } from 'react';
import { useDrop } from 'react-dnd';
import MonacoEditor from './MonacoEditor';
import EditorTabs, { editorTabId } from './EditorTabs';
import AdminDashboard from './AdminDashboard';
import ProblemViewer from '../viewers/ProblemViewer';
import ProfileViewer from '../viewers/ProfileViewer';
import ChatbotViewer from '../viewers/ChatbotViewer';
import ChatbotTranscript from '../viewers/ChatbotTranscript';
import ChatHeaderStatus from '../viewers/ChatHeaderStatus';
import ChatbotWelcome from '../viewers/ChatbotWelcome';
import RecommendationViewer from '../viewers/RecommendationViewer';
import ProblemSolveStatus from '../viewers/ProblemSolveStatus';
import { getLanguageFromFile } from '../../lib/fileManager';
import { adminTabId } from '../../lib/editorTabs';

const ItemTypes = {
  TAB: 'tab',
  FILE: 'file',
};

/**
 * 에디터 그룹 컴포넌트
 */
export default function EditorGroup({
  group,
  files,
  onEditorChange,
  onEditorMount,
  onTabClick,
  onTabClose,
  onTabDoubleClick,
  onTabDrop,
  onTabReorder,
  onFileDrop,
  onEditorClick,
  onAdminAccessDenied,
  isActive,
  problemHtmlViewMode,
  profileHtmlViewMode,
  account,
  loginAvailable,
  profileFilename,
  isLoadingProfile,
  problemInfo,
  onOpenProblem,
  onLoadRecommendedProblem,
  onAskRecommendation,
  recommendationSuggestion,
  recommendationConnection,
  isLoadingProblem,
  profileInfo,
  chatAvailable,
  groupVisible = true,
  singleMobileTab, mobileSideFile,
  onMobileCursorChange,
  codeLanguage,
  currentCode,
  lastExecution,
  dailyUsage,
  exampleHint,
  onExampleAttached,
  currentProblemNumber,
  currentThemeMode,
  isNewGroupDropZoneVisible = false,
}) {
  const [hoverIndex, setHoverIndex] = useState(null);
  const tabBarRef = useRef(null);

  const [{ isOver }, drop] = useDrop({
    accept: [ItemTypes.TAB, ItemTypes.FILE],
    drop: (item, monitor) => {
      if (item.type === 'file') {
        // 파일을 드롭한 경우 - hoverIndex 전달
        const insertIndex = hoverIndex !== null ? hoverIndex : group.tabs.length;
        onFileDrop(item.filename, group.id, insertIndex);
      } else if (item.groupId !== group.id) {
        // 다른 그룹에서 탭을 드롭한 경우 - hoverIndex 전달
        const insertIndex = hoverIndex !== null ? hoverIndex : group.tabs.length;
        onTabDrop(item, group.id, insertIndex);
      } else if (item.groupId === group.id && hoverIndex !== null) {
        // 같은 그룹 내에서 탭 순서 변경
        onTabReorder(item.filename, group.id, hoverIndex);
      }
      setHoverIndex(null);
    },
    hover: (item, monitor) => {
      // 실제로 이 drop target 위에 있는지 확인
      const isOverThisTarget = monitor.isOver({ shallow: true });
      if (!isOverThisTarget) {
        setHoverIndex(null);
        return;
      }

      if (!tabBarRef.current) return;

      const clientOffset = monitor.getClientOffset();
      if (!clientOffset) return;

      const tabBarRect = tabBarRef.current.getBoundingClientRect();
      
      // 마우스가 실제로 이 탭 바 영역 내에 있는지 확인
      const x = clientOffset.x - tabBarRect.left;
      const y = clientOffset.y - tabBarRect.top;
      
      if (x < 0 || x > tabBarRect.width || y < 0 || y > tabBarRect.height) {
        // 탭 바 영역 밖이면 인디케이터 표시하지 않음
        // 단, 새 그룹 드롭 존이 활성화되어 있고 탭 바 영역 밖이면 인디케이터 숨김
        if (isNewGroupDropZoneVisible) {
          setHoverIndex(null);
        }
        return;
      }
      
      // 탭 바 영역 내에 있으면 새 그룹 드롭 존이 활성화되어 있어도 인디케이터 표시

      // 각 탭의 위치를 계산하여 hover 인덱스 결정
      const tabs = Array.from(tabBarRef.current.children);
      let insertIndex = tabs.length;

      for (let i = 0; i < tabs.length; i++) {
        const tabRect = tabs[i].getBoundingClientRect();
        const tabLeft = tabRect.left - tabBarRect.left;
        const tabCenter = tabLeft + tabRect.width / 2;

        if (x < tabCenter) {
          insertIndex = i;
          break;
        }
      }

      // 파일을 드래그하는 경우 (EXPLORER에서)
      if (item.type === 'file') {
        // 파일은 항상 인덱스 표시
        setHoverIndex(insertIndex);
        return;
      }

      // 탭을 드래그하는 경우
      if (item.type === 'tab') {
        // 같은 그룹 내에서 드래그하는 경우
        if (item.groupId === group.id) {
          const currentIndex = group.tabs.indexOf(item.filename);
          // 같은 위치에 드롭하려는 경우는 무시
          if (insertIndex === currentIndex || insertIndex === currentIndex + 1) {
            setHoverIndex(null);
          } else {
            setHoverIndex(insertIndex);
          }
        } else {
          // 다른 그룹에서 드래그하는 경우 - 항상 인덱스 표시
          setHoverIndex(insertIndex);
        }
      }
    },
    collect: (monitor) => ({
      isOver: monitor.isOver({ shallow: true }),
    }),
  });

  const activeFile = group.activeTab;
  const hasSideCode = mobileSideFile && group.tabs.includes(mobileSideFile);
  const mobilePane = mobileSideFile && (isActive ? (hasSideCode ? 'both' : 'ai') : hasSideCode ? 'code' : undefined);
  const language = activeFile ? getLanguageFromFile(activeFile) : 'plaintext';
  const isProfileHtml = activeFile === profileFilename && Boolean(profileInfo && account);
  const isChatbot = activeFile === '옜다정답.ai';
  const isProblemHtml = activeFile && 
    !isProfileHtml &&
    !isChatbot &&
    activeFile.endsWith('.html') && 
    (activeFile === problemInfo?.filename || files[activeFile]?.includes('<!DOCTYPE html>') || files[activeFile]?.includes('<html'));

  return (
    <div
      ref={drop}
      className="workspace-editor-group"
      data-active={isActive}
      data-mobile-pane={mobilePane}
      style={{
        flex: `${parseFloat(group.width) || 1} 1 0px`,
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        backgroundColor: (isOver || isActive) ? 'var(--color-bg-header)' : 'var(--color-bg-main)',
        cursor: 'default',
        overflow: 'hidden'
      }}
    >
      {/* 탭 바 */}
      <div 
        ref={(node) => {
          tabBarRef.current = node;
          drop(node);
        }}
        className="tab-bar-container"
        role="tablist"
        aria-label={`편집기 그룹 ${group.id + 1} 탭`}
        style={{
          height: '35px',
          backgroundColor: 'var(--color-bg-tab)',
          display: singleMobileTab ? 'none' : 'flex',
          alignItems: 'flex-end',
          overflowX: 'auto',
          overflowY: 'hidden',
          borderBottom: '1px solid var(--color-border-default)',
          position: 'relative'
        }}
      >
        {group.tabs.map((filename, index) => {
          const shouldEnableDoubleClick = (filename === 'style.css') || 
            (filename && filename.endsWith('.html') && files[filename] && 
             (files[filename].includes('<!DOCTYPE html>') || files[filename].includes('<html')));
          
          const showIndicator = isOver && hoverIndex === index;
          const isLastTab = index === group.tabs.length - 1;
          const showIndicatorAfter = isOver && isLastTab && hoverIndex === group.tabs.length;
          
          return (
            <div key={filename} style={{ position: 'relative' }}>
              {showIndicator && (
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    bottom: 0,
                    width: 'var(--color-tab-drag-indicator-width, 2px)',
                    backgroundColor: 'var(--color-tab-drag-indicator-color, var(--color-accent-primary))',
                    zIndex: 10,
                    pointerEvents: 'none'
                  }}
                />
              )}
              <EditorTabs
                filename={filename}
                groupId={group.id}
                isActive={group.activeTab === filename}
                onClose={(e) => onTabClose(filename, e, group.id)}
                onClick={() => onTabClick(filename, group.id)}
                onDoubleClick={shouldEnableDoubleClick ? () => onTabDoubleClick(filename) : undefined}
              />
              {showIndicatorAfter && (
                <div
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: 0,
                    bottom: 0,
                    width: 'var(--color-tab-drag-indicator-width, 2px)',
                    backgroundColor: 'var(--color-tab-drag-indicator-color, var(--color-accent-primary))',
                    zIndex: 10,
                    pointerEvents: 'none'
                  }}
                />
              )}
            </div>
          );
        })}
      </div>

      {(isProblemHtml || isProfileHtml) && (
        <div className="workspace-preview-controls">
          <button type="button" onClick={() => onTabDoubleClick(activeFile)}>
            {(isProfileHtml ? profileHtmlViewMode : problemHtmlViewMode) ? 'HTML 소스 보기' : '미리보기'}
          </button>
        </div>
      )}
      {/* 에디터 영역 */}
      <div 
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          overflow: 'hidden',
          position: 'relative'
        }}
        onClickCapture={() => {
          if (!mobileSideFile && onEditorClick && group.activeTab && group.activeTab !== adminTabId) {
            onEditorClick(group.activeTab, group.id);
          }
        }}
      >
        {group.tabs.length === 0 ? (
          <div style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--empty-editor-text)',
            fontSize: '14px'
          }}>
            파일을 열어주세요
          </div>
        ) : (
          group.tabs.map((filename) => {
            if (filename !== adminTabId && !Object.hasOwn(files, filename)) return null;
            const isActive = activeFile === filename;
            const sideCode = mobileSideFile === filename;
            const fileLanguage = getLanguageFromFile(filename);
            const fileIsProfileHtml = filename === profileFilename;
            const fileIsChatbot = filename === '옜다정답.ai';
            const fileIsProblemHtml = filename && 
              !fileIsProfileHtml &&
              !fileIsChatbot &&
              filename.endsWith('.html') && 
              (filename === problemInfo?.filename
                || files[filename]?.includes('<!DOCTYPE html>') || files[filename]?.includes('<html'));

            // 모든 탭의 에디터를 렌더링하되, 활성 탭만 표시 (undo/redo 히스토리 유지)
            const containerStyle = {
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              display: isActive || sideCode ? 'flex' : 'none',
              flexDirection: 'column'
            };

            const tabId = editorTabId(group.id, filename);
            const panelProps = { id: `${tabId}-panel`, role: 'tabpanel', 'aria-labelledby': singleMobileTab ? undefined : tabId,
              'aria-label': singleMobileTab ? filename : undefined,
              'data-mobile-code': sideCode || undefined, style: containerStyle };
            if (filename === adminTabId) {
              return account?.isAdmin === true ? (
                <div key={filename} {...panelProps}>
                  <AdminDashboard onAccessDenied={onAdminAccessDenied} themeMode={currentThemeMode} />
                </div>
              ) : null;
            }
            if (fileIsChatbot) {
              const checkingProfile = account !== null && (account === undefined || isLoadingProfile);
              const profileError = account === null
                ? (!loginAvailable ? 'solved.ac 로그인 불가' : '')
                : (!checkingProfile ? '프로필 확인 필요' : '');
              return (
                <div key={`${group.id}-${filename}-chatbot`} {...panelProps}>
                  {chatAvailable ? (
                    <ChatbotViewer key={`${account.id}:${problemInfo?.problemId || 'general'}`} memberId={account.id}
                      problem={problemInfo} onOpenProblem={onOpenProblem} exampleHint={exampleHint}
                      onExampleAttached={onExampleAttached} dailyUsage={dailyUsage}
                      codeLanguage={codeLanguage} currentCode={currentCode} lastExecution={lastExecution} isVisible={groupVisible && isActive} />
                  ) : (
                    <section className="chat-workspace chat-tutor" aria-label="옜다정답 AI">
                      <header>
                        <strong>옜다정답 AI</strong>
                        <div className="chat-header-actions">
                          <ChatHeaderStatus status={checkingProfile ? '프로필 확인 중' : ''} error={profileError}
                            detail={account && profileError ? '상단의 계정 버튼에서 solved.ac 프로필을 불러와 주세요.' : undefined}
                            loading={checkingProfile} />
                        </div>
                      </header>
                      <ChatbotTranscript>
                        {account === null && <ChatbotWelcome loginAvailable={loginAvailable} />}
                      </ChatbotTranscript>
                    </section>
                  )}
                </div>
              );
            } else if (filename === '옜다추천.ai') {
              return (
                <div key={filename} {...panelProps}>
                  <RecommendationViewer key={account?.id ?? 'guest'} account={account} loginAvailable={loginAvailable} dailyUsage={dailyUsage}
                    suggestion={recommendationSuggestion} connectionResult={recommendationConnection}
                    onLoadProblem={onLoadRecommendedProblem} isLoadingProblem={isLoadingProblem} isVisible={groupVisible && isActive} />
                </div>
              );
            } else if (fileIsProfileHtml) {
              if (!account || !profileInfo) {
                return (
                  <div key={`${group.id}-${filename}`} {...panelProps}>
                    <div className="chat-history"><p>{account === undefined || isLoadingProfile ? '프로필을 불러오는 중입니다.'
                      : account ? '상단의 계정 버튼에서 프로필을 다시 불러와 주세요.'
                        : 'solved.ac로 로그인하면 내 프로필이 여기에 표시됩니다.'}</p></div>
                  </div>
                );
              }
              return profileHtmlViewMode ? (
                <div key={`${group.id}-${filename}-profile`} {...panelProps}>
                  <ProfileViewer 
                    html={files[filename] || ''} 
                    css={files['style.css'] || ''}
                    userId={account.handle}
                    themeMode={currentThemeMode}
                  />
                  <div className="workspace-preview-controls">
                    <button type="button" onClick={() => onAskRecommendation('내 프로필에서 덜 풀어본 알고리즘 문제를 추천해줘')}>
                      내 프로필로 문제 추천
                    </button>
                  </div>
                </div>
              ) : (
                <div key={`${group.id}-${filename}`} {...panelProps}>
                  <MonacoEditor
                    memberId={account?.id}
                    editorKey={`${group.id}-${filename}`}
                    value={files[filename] || ''}
                    language="html"
                    onChange={(value) => onEditorChange(value, filename)}
                    onMount={(editor) => onEditorMount(editor, group.id, filename)}
                  />
                </div>
              );
            } else if (fileIsProblemHtml) {
              return problemHtmlViewMode ? (
                <div key={`${group.id}-${filename}-problem`} {...panelProps}>
                  <ProblemViewer 
                    html={files[filename] || ''} 
                    css={files['style.css'] || ''}
                    problemNumber={currentProblemNumber}
                    themeMode={currentThemeMode}
                  />
                  {filename === problemInfo?.filename && <div className="workspace-preview-controls">
                    <ProblemSolveStatus problemId={problemInfo.problemId} memberId={account?.id} visible={isActive} />
                    <button type="button" onClick={() => onAskRecommendation(`백준 ${problemInfo.problemId}번과 비슷한 문제를 추천해줘`)}>
                      비슷한 문제 추천
                    </button>
                  </div>}
                </div>
              ) : (
                <div key={`${group.id}-${filename}`} {...panelProps}>
                  <MonacoEditor
                    memberId={account?.id}
                    editorKey={`${group.id}-${filename}`}
                    value={files[filename] || ''}
                    language="html"
                    onChange={(value) => onEditorChange(value, filename)}
                    onMount={(editor) => onEditorMount(editor, group.id, filename)}
                  />
                </div>
              );
            } else {
              return (
                <div key={`${group.id}-${filename}`} {...panelProps}>
                  <MonacoEditor
                    memberId={account?.id}
                    editorKey={`${group.id}-${filename}`}
                    value={files[filename] || ''}
                    language={fileLanguage}
                    onMobileCursorChange={sideCode || (isActive && groupVisible) ? onMobileCursorChange : undefined}
                    onChange={(value) => onEditorChange(value, filename)}
                    onMount={(editor) => onEditorMount(editor, group.id, filename)}
                  />
                </div>
              );
            }
          })
        )}
      </div>
    </div>
  );
}

