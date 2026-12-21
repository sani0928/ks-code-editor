'use client';

import { editorTypography, resolveTheme } from '../../lib/theme.js';
import { useState, useRef, useMemo } from 'react';
import { useDrop } from 'react-dnd';
import MonacoEditor from './MonacoEditor';
import EditorTabs, { editorTabId } from './EditorTabs';
import AdminDashboard from './AdminDashboard';
import ProblemViewer from '../viewers/ProblemViewer';
import ChatbotViewer from '../viewers/ChatbotViewer';
import ChatbotTranscript from '../viewers/ChatbotTranscript';
import ChatHeaderStatus from '../viewers/ChatHeaderStatus';
import ChatbotWelcome from '../viewers/ChatbotWelcome';
import RecommendationViewer from '../viewers/RecommendationViewer';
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
  account,
  loginAvailable,
  isLoadingProfile,
  problemInfo,
  onOpenProblem,
  onLoadRecommendedProblem,
  onAskRecommendation,
  recommendationSuggestion,
  recommendationConnection,
  isLoadingProblem,
  chatAvailable,
  groupVisible = true,
  hideTabBar, mobileSideFile,
  onMobileCursorChange,
  codeLanguage,
  currentCode,
  lastExecution,
  dailyUsage,
  exampleHint,
  onExampleAttached,
  currentProblemNumber,
  currentThemeMode,
  themeCss,
  isNewGroupDropZoneVisible = false,
}) {
  const typography = useMemo(() => editorTypography(resolveTheme(themeCss).variables), [themeCss]);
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
  const isProblemHtml = activeFile && activeFile === problemInfo?.filename;

  return (
    <div
      ref={drop}
      className="workspace-editor-group"
      data-active={isActive}
      data-mobile-pane={mobilePane}
      data-over={isOver || undefined}
      style={{ '--group-size': parseFloat(group.width) || 1 }}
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
        hidden={hideTabBar}
      >
        {group.tabs.map((filename, index) => {
          const shouldEnableDoubleClick = filename === 'style.css' || filename === problemInfo?.filename;
          
          const showIndicator = isOver && hoverIndex === index;
          const isLastTab = index === group.tabs.length - 1;
          const showIndicatorAfter = isOver && isLastTab && hoverIndex === group.tabs.length;
          
          return (
            <div key={filename} className="workspace-tab-slot"
              data-drop-before={showIndicator || undefined} data-drop-after={showIndicatorAfter || undefined}>
              <EditorTabs
                filename={filename}
                groupId={group.id}
                isActive={group.activeTab === filename}
                onClose={(e) => onTabClose(filename, e, group.id)}
                onClick={() => onTabClick(filename, group.id)}
                onDoubleClick={shouldEnableDoubleClick ? () => onTabDoubleClick(filename) : undefined}
              />

            </div>
          );
        })}
      </div>

      {isProblemHtml && (
        <div className="workspace-preview-controls">
          <button type="button" className="workspace-view-toggle" onClick={() => onTabDoubleClick(activeFile)}>
            {problemHtmlViewMode ? 'HTML 소스 보기' : '미리보기'}
          </button>
          {/* 추천은 미리보기에서만, 전환 버튼 오른쪽 같은 행에 둔다. */}
          {problemHtmlViewMode && <button type="button" onClick={() => onAskRecommendation(`백준 ${problemInfo.problemId}번과 비슷한 문제를 추천해줘`)}>
            비슷한 문제 추천
          </button>}
        </div>
      )}
      {/* 에디터 영역 */}
      <div className="workspace-editor-stack"
        onClickCapture={() => {
          if (!mobileSideFile && onEditorClick && group.activeTab && group.activeTab !== adminTabId) {
            onEditorClick(group.activeTab, group.id);
          }
        }}
      >
        {group.tabs.length === 0 ? (
          <div className="workspace-empty-editor">
            파일을 열어주세요
          </div>
        ) : (
          group.tabs.map((filename) => {
            if (filename !== adminTabId && !Object.hasOwn(files, filename)) return null;
            const isActive = activeFile === filename;
            const sideCode = mobileSideFile === filename;
            const fileLanguage = getLanguageFromFile(filename);
            const fileIsChatbot = filename === '옜다힌트.ai';
            const fileIsProblemHtml = filename === problemInfo?.filename;

            // 모든 탭의 에디터를 렌더링하되, 활성 탭만 표시 (undo/redo 히스토리 유지)

            const tabId = editorTabId(group.id, filename);
            const panelProps = { id: `${tabId}-panel`, role: hideTabBar ? 'region' : 'tabpanel', 'aria-labelledby': hideTabBar ? undefined : tabId,
              'aria-label': hideTabBar ? (filename === adminTabId ? '관리자' : filename) : undefined,
              'data-mobile-code': sideCode || undefined, className: 'workspace-editor-panel', hidden: !isActive && !sideCode };
            if (filename === adminTabId) {
              return account?.isAdmin === true ? (
                <div key={filename} {...panelProps}>
                  <AdminDashboard active={isActive} onAccessDenied={onAdminAccessDenied} themeMode={currentThemeMode}
                    onClose={hideTabBar ? event => {
                      onTabClose(filename, event, group.id);
                      document.querySelector('[popovertarget="workspace-more"]')?.focus();
                    } : undefined} />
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
                    <section className="chat-workspace chat-tutor" aria-label="옜다힌트 AI">
                      <header>
                        <strong>옜다힌트 AI</strong>
                        <div className="chat-header-actions">
                          <ChatHeaderStatus status={checkingProfile ? '프로필 확인 중' : ''} error={profileError}
                            detail={account && profileError ? '상단의 @아이디를 눌러 프로필을 다시 불러와 주세요.' : undefined}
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
            } else if (fileIsProblemHtml) {
              return problemHtmlViewMode ? (
                <div key={`${group.id}-${filename}-problem`} {...panelProps}>
                  <ProblemViewer 
                    html={files[filename] || ''} 
                    css={themeCss || ''}
                    problemNumber={currentProblemNumber}
                    memberId={account?.id} visible={groupVisible && isActive}
                    themeMode={currentThemeMode}
                  />
                </div>
              ) : (
                <div key={`${group.id}-${filename}`} {...panelProps}>
                  <MonacoEditor
                    options={typography}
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
                    options={typography}
                    memberId={account?.id}
                    editorKey={`${group.id}-${filename}`}
                    value={filename === 'style.css' ? themeCss : files[filename] || ''}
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

