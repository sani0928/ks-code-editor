'use client';

import AiProgress from '../UI/AiProgress.js';
import { progressHeaders } from '../../lib/aiProgress.js';
import Skeleton from '../UI/Skeleton.js';
import { Select, Checkbox } from '../UI/Controls';
import { memo, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import katex from 'katex';
import { GoArrowDown, GoArrowLeft, GoHistory } from 'react-icons/go';
import { chatRunEvidence, clipForContext, finishTurn, hintStages, interruptTurn, resumeHintThread, visibleHistory } from '../../lib/chatHints';
import { handleChatInputKeyDown } from '../../lib/chatInput';
import { readChatStream } from '../../lib/chatStream';
import { createChatTyping } from '../../lib/chatTyping';
import { getLanguageFromFile } from '../../lib/fileManager';
import { imagesFromProblem } from '../../lib/problemImages';
import { listChatbotThreads, loadChatbotThread, saveChatbotThread, watchChat } from '../../lib/storage';
import { editorPreferences } from '../../lib/completionPreferences.js';
import ChatHeaderStatus from './ChatHeaderStatus';
import ChatPromptResizer from './ChatPromptResizer';
import ChatbotTranscript from './ChatbotTranscript';
import NewChatButton from './NewChatButton';
import HintSteps from './HintSteps';
import styles from './HintSteps.module.css';

const languages = { python: 'Python', javascript: 'JavaScript', c: 'C', cpp: 'C++', java: 'Java' };
const languageOptions = Object.values(languages);

function threadLabel({ id, title }) {
  if (id === 'general') return '일반 질문';
  const label = `문제 ${id}번`;
  return title ? `${label}: ${title}` : label;
}

function restoreThread(memberId, problemId) {
  return resumeHintThread(loadChatbotThread(memberId, problemId));
}

const ChatMath = memo(function ChatMath({ formula, displayMode }) {
  let html;
  try {
    html = katex.renderToString(formula, { displayMode, trust: false, maxExpand: 500, maxSize: 25 });
  } catch {
    html = null;
  }
  return html === null ? <code>{formula}</code>
    : <span className={displayMode ? 'chat-math-display' : undefined} dangerouslySetInnerHTML={{ __html: html }} />;
});

function formatReply(text) {
  return text.split(/(`[^`\r\n]+`|(?<![\\*])\*\*(?=\S)(?:`[^`\r\n]+`|[^`*\r\n]|\*(?!\*))+(?<=\S)\*\*(?!\*)|(?<![\\$])\$\$[\s\S]+?\$\$|(?<![\\$])\$(?![\s$])(?:\\.|[^$\\\r\n])+?(?<!\s)\$(?![$\d])|\\\[[\s\S]+?\\\]|\\\([^\r\n]+?\\\))/).map((part, index) => {
    if (index % 2 === 0) return part;
    if (part.startsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>;
    if (part.startsWith('**')) return <strong key={index}>{formatReply(part.slice(2, -2))}</strong>;

    const delimiterLength = part.startsWith('$$') || part.startsWith('\\') ? 2 : 1;
    const displayMode = part.startsWith('$$') || part.startsWith('\\[');
    return <ChatMath key={index} formula={part.slice(delimiterLength, -delimiterLength)} displayMode={displayMode} />;
  });
}

const Message = memo(function Message({ content, role, interrupted, typing, hintStage }) {
  return (
    <article className="chat-message" data-role={role} aria-busy={typing || undefined}>
      {role === 'assistant' && <strong>옜다힌트 AI · {hintStage}단계 {hintStages[hintStage - 1].name}{interrupted && ' · 중지됨'}</strong>}
      {content.split(/(```[^\r\n]*\r?\n[\s\S]*?(?:```|$))/).map((part, index) => {
        if (!part) return null;
        if (index % 2 === 0) return <div key={index}>{role === 'assistant' ? formatReply(part) : part}</div>;
        const code = part.replace(/^```[^\r\n]*\r?\n/, '').replace(/```$/, '');
        return <pre key={index}><code>{code}</code></pre>;
      })}
    </article>
  );
});

export default function ChatbotViewer({ memberId, problem, onOpenProblem, exampleHint, onExampleAttached,
  dailyUsage, codeLanguage, currentCode, lastExecution, isVisible }) {
  const problemId = String(problem?.problemId || 'general');
  const [thread, setThread] = useState(() => restoreThread(memberId, problemId));
  const { messages, hintStage } = thread;
  const preferences = editorPreferences(memberId);
  const { language: languageOverride } = useSyncExternalStore(preferences.subscribe, preferences.read, preferences.server);
  const [counterexample, setCounterexample] = useState(false);
  const revealDialog = useRef(null);
  const previousStage = useRef(hintStage);
  const [pending, setPending] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [attachedExample, setAttachedExample] = useState(null);
  const [includeCurrentCode, setIncludeCurrentCode] = useState(false);
  const [showLatest, setShowLatest] = useState(false);
  const [recentThreads, setRecentThreads] = useState([]);
  const [recentOpen, setRecentOpen] = useState(false);
  const [review, setReview] = useState(null);
  const requestRef = useRef(null);
  const lastExample = useRef(null);
  const historyRef = useRef(null);
  const questionRef = useRef(null);
  const recentPickerRef = useRef(null);
  const recentButtonRef = useRef(null);
  const recentListId = useId();
  const questionId = useId();
  const followsLatest = useRef(true);
  const { usage, refresh, markExhausted } = dailyUsage;
  const quotaExhausted = usage?.remaining === 0;
  const canAttachCode = Boolean(currentCode?.code?.trim());
  const contextFile = includeCurrentCode && canAttachCode ? currentCode.filename : attachedExample?.filename;
  const autoLanguage = (contextFile && languages[getLanguageFromFile(contextFile)]) ?? languages[codeLanguage] ?? languages.python;
  const language = languageOverride || autoLanguage;
  const problemLabel = problem && `문제 ${problemId}번`;
  const active = review ?? thread;
  const stage = active.hintStage;
  const visible = visibleHistory(active.messages, stage);
  const draft = active.draftStage <= stage ? active.draft : '';
  const question = pending ? '' : draft;
  const hidden = visible.length < active.messages.length || Boolean(active.draft && !draft);
  const suggestStage = !review && !pending && !visible.some(message => message.hintStage === stage);
  const purpose = counterexample ? 'counterexample' : hintStage === 1 ? 'understand' : 'hint';
  const starter = hintStages[hintStage - 1].prompt;
  const preparing = !review && Boolean(pending && !pending.answer);
  const headerStatus = review ? '이전 대화' : preparing ? '답변 준비 중' : status;
  const replyError = !review && !quotaExhausted ? error : '';

  function lockAnswer() {
    if (hintStage !== 5) return;
    const request = requestRef.current;
    requestRef.current = null;
    const saved = request ? interruptTurn(request) : thread;
    if (request) saveChatbotThread(memberId, problemId, saved);
    setPending(null);
    setThread(resumeHintThread(saved));
  }

  // Tabs stay mounted when hidden. End the reveal when this visible session closes.
  const lockOnLeave = useEffectEvent(() => {
    revealDialog.current?.close();
    if (review?.hintStage === 5) setReview({ ...review, ...resumeHintThread(review) });
    lockAnswer();
  });

  useLayoutEffect(() => {
    if (isVisible) return () => lockOnLeave();
  }, [isVisible]);

  useEffect(() => {
    if (!recentOpen) return;
    const picker = recentPickerRef.current;
    if (!picker) return;
    picker.querySelector('li button')?.focus();

    function closeOutside(event) {
      if (!picker.contains(event.target)) setRecentOpen(false);
    }

    function closeOnEscape(event) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setRecentOpen(false);
      recentButtonRef.current?.focus();
    }

    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [recentOpen]);

  useEffect(() => {
    // The editor keys this component by member and problem.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRecentThreads(listChatbotThreads(memberId).filter(thread => thread.id !== problemId));
    const unsubscribe = watchChat(memberId, 'hints', 'restore', changedId => {
      setRecentThreads(listChatbotThreads(memberId).filter(thread => thread.id !== problemId));
      if (changedId && changedId !== problemId) {
        setReview(current => current?.id === changedId ? null : current);
        return;
      }
      requestRef.current?.controller.abort();
      requestRef.current = null;
      revealDialog.current?.close();
      setPending(null);
      setReview(null);
      setError('');
      setStatus('');
      setThread(restoreThread(memberId, problemId));
    });
    return () => {
      unsubscribe();
      const request = requestRef.current;
      requestRef.current = null;
      if (request) saveChatbotThread(memberId, problemId, interruptTurn(request));
    };
  }, [memberId, problemId]);

  useEffect(() => {
    if (!exampleHint) {
      lastExample.current = null;
      return;
    }
    if (exampleHint.problemId !== problemId || lastExample.current === exampleHint) return;
    lastExample.current = exampleHint;
    // 실행 패널에서 사용자가 선택한 예제로 일회성 초안을 엽니다.
    setAttachedExample(exampleHint);
    setReview(null);
    setStatus('');
    setError('');
    setIncludeCurrentCode(false);
    setCounterexample(false);
    const request = requestRef.current;
    requestRef.current = null;
    const current = request ? interruptTurn(request) : thread;
    setPending(null);
    const next = {
      ...current, title: problem?.title,
      draft: '이 예제에서 기대 출력과 내 출력이 다른 이유를 찾을 수 있도록 힌트를 주세요.',
      draftStage: current.hintStage,
    };
    setThread(next);
    saveChatbotThread(memberId, problemId, next);
    onExampleAttached?.();
  }, [exampleHint, memberId, problemId, problem?.title, onExampleAttached, thread]);

  useLayoutEffect(() => {
    const history = historyRef.current;
    if (isVisible && followsLatest.current && history?.clientHeight) {
      history.scrollTop = messages.length || pending || review ? history.scrollHeight : 0;
    }
  }, [isVisible, pending, messages, review, stage]);

  function jumpToLatest() {
    followsLatest.current = true;
    setShowLatest(false);
    const history = historyRef.current;
    if (history) history.scrollTop = history.scrollHeight;
  }

  function handleHistoryScroll(event) {
    if (!messages.length && !pending && !review) return;
    const { clientHeight, scrollHeight, scrollTop } = event.currentTarget;
    if (!clientHeight) return;
    const nearBottom = scrollHeight - clientHeight - scrollTop <= 40;
    followsLatest.current = nearBottom;
    setShowLatest(!nearBottom);
  }

  function persist(next) {
    setThread(next);
    saveChatbotThread(memberId, problemId, next);
  }

  function updateQuestion(draft) {
    setStatus('');
    persist({ ...thread, title: problem?.title, draft, draftStage: hintStage });
  }

  function openThread(entry) {
    const saved = restoreThread(memberId, entry.id);
    if (!saved.messages.length && !saved.draft) {
      setRecentThreads(current => current.filter(item => item.id !== entry.id));
      return;
    }
    lockAnswer();
    setReview({ ...saved, id: entry.id, title: entry.title, hintStage: Math.min(saved.hintStage, hintStage, 4) });
    setStatus('');
    jumpToLatest();
  }

  function stopRequest() {
    const request = requestRef.current;
    if (!request) return thread;
    requestRef.current = null;
    setPending(null);
    setStatus('답변 중지');
    return interruptTurn(request);
  }

  function selectStage(next) {
    if (next === 5 && stage !== 5) previousStage.current = stage;
    if (review) {
      setReview({ ...review, hintStage: next, locked: false });
    } else {
      if (next === hintStage && !thread.locked) return;
      setError('');
      setStatus('');
      persist({ ...stopRequest(), hintStage: next, locked: false });
    }
    jumpToLatest();
  }

  function startNewChat() {
    requestRef.current?.controller.abort();
    requestRef.current = null;
    setPending(null);
    persist({ messages: [], draft: '', hintStage: 1 });
    setError('');
    setStatus('새 대화 시작');
    setAttachedExample(null);
    setIncludeCurrentCode(false);
    setCounterexample(false);
    questionRef.current?.focus();
    jumpToLatest();
  }

  async function send(text, mode = purpose) {
    const content = text.trim();
    if (!content || requestRef.current || quotaExhausted) return;
    const controller = new AbortController();
    const userMessage = { role: 'user', content, hintStage };
    const request = {
      controller, question: userMessage, answer: '',
      thread: { ...thread, title: problem?.title, draft: text, draftStage: hintStage },
    };
    requestRef.current = request;
    persist(request.thread);
    setCounterexample(mode === 'counterexample');
    setError('');
    setStatus('');
    setPending({ question: content, answer: '' });
    jumpToLatest();
    const typing = createChatTyping(value => {
      request.answer = value;
      setPending({ question: content, answer: value });
    }, controller.signal);
    try {
      const { images, incomplete } = imagesFromProblem(problem);
      const codeSnapshot = includeCurrentCode && canAttachCode ? {
        filename: currentCode.filename, code: clipForContext(currentCode.code, 4000),
      } : undefined;
      const runEvidence = codeSnapshot && lastExecution?.run ? chatRunEvidence({
        ...lastExecution, filename: lastExecution.run.filename, input: lastExecution.run.inputText,
        expected: lastExecution.comparison?.expected ?? lastExecution.expected,
      }) : undefined;
      const response = await fetch('/api/chatbot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...progressHeaders },
        signal: controller.signal,
        body: JSON.stringify({
          messages: [...visibleHistory(messages, hintStage), userMessage],
          problem: problem ? {
            id: problemId, title: problem.title, tier: problem.tier,
            description: clipForContext(problem.problemText, 5500), input: clipForContext(problem.inputText, 1500),
            output: clipForContext(problem.outputText, 1500), timeLimit: problem.statistics?.timeLimit,
            memoryLimit: problem.statistics?.memoryLimit, images, imagesIncomplete: incomplete,
            examples: problem.sampleInputs?.slice(0, 3).map((input, index) => ({
              input: clipForContext(input, 400), output: clipForContext(problem.sampleOutputs?.[index], 400),
            })),
          } : undefined,
          language,
          purpose: mode,
          hintStage, hideAnswer: hintStage < 5,
          codeSnapshot,
          runEvidence,
          sample: attachedExample ? {
            input: attachedExample.input.slice(0, 1500), expected: attachedExample.expected.slice(0, 1500),
            actual: attachedExample.actual.slice(0, 1500), filename: attachedExample.filename,
          } : undefined,
        }),
      });
      if (response.ok) void refresh();
      const answer = await readChatStream(response, typing.push, progress => {
        if (!controller.signal.aborted) setPending(previous => previous && { ...previous, progress });
      });
      request.completedAnswer = answer;
      await typing.finish(answer);
      if (controller.signal.aborted) return;
      persist(finishTurn(request, answer));
      setAttachedExample(null);
      setIncludeCurrentCode(false);
    } catch (failure) {
      if (controller.signal.aborted) {
        void refresh();
      } else {
        if (failure.quota) markExhausted(failure.quota);
        else setError(failure.message || '답변을 받지 못했습니다.');
      }
    } finally {
      typing.stop();
      if (requestRef.current === request) {
        requestRef.current = null;
        setPending(null);
      }
    }
  }

  return (
    <section className={`chat-workspace chat-tutor ${styles.workspace}`} aria-label="옜다힌트 AI">
      <header className="chat-tutor-header">
        <div className="chat-header-title">
          <strong>옜다힌트 AI</strong>
          {problem && (problem.filename ? (
            <button type="button" className="chat-problem-link" title={problemLabel} onClick={onOpenProblem}>
              {problemLabel}
            </button>
          ) : <span className="chat-problem-link" title={problemLabel}>{problemLabel}</span>)}
        </div>
        <div className="chat-header-actions">
          <ChatHeaderStatus status={headerStatus} error={replyError ? '답변 실패' : undefined}
            detail={review ? threadLabel(review) : replyError} loading={preparing} />
          {review && <button type="button" className="chat-header-icon" aria-label="현재 대화로 돌아가기"
            title="현재 대화로 돌아가기" onClick={() => {
              setReview(null);
              jumpToLatest();
              recentButtonRef.current?.focus();
            }}>
            <GoArrowLeft aria-hidden="true" />
          </button>}
          <div ref={recentPickerRef} onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) setRecentOpen(false);
          }}>
            <button type="button" ref={recentButtonRef} className="chat-header-icon" title="최근 대화"
              aria-label="최근 대화" aria-expanded={recentOpen} aria-controls={recentOpen ? recentListId : undefined}
              disabled={recentThreads.length === 0} onClick={() => setRecentOpen(open => !open)}>
              <GoHistory aria-hidden="true" />
            </button>
            {recentOpen && (
              <ul id={recentListId} className="chat-recent-threads" aria-label="최근 대화 목록">
                {recentThreads.slice(0, 8).map(thread => (
                  <li key={thread.id}>
                    <button type="button" onClick={() => {
                      setRecentOpen(false);
                      recentButtonRef.current?.focus();
                      openThread(thread);
                    }}>{threadLabel(thread)}</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <NewChatButton disabled={Boolean(review) || (!messages.length && !pending && !thread.draft.trim() && hintStage === 1 && !thread.locked)}
            onConfirm={startNewChat} />
        </div>
      </header>
      <HintSteps stage={stage} locked={active.locked} reviewLabel={review && threadLabel(review)}
        dialogRef={revealDialog} onSelect={selectStage} onLock={() => selectStage(previousStage.current)} />
      <ChatbotTranscript>
        <div className="chat-history" ref={historyRef} onScroll={handleHistoryScroll}>
          {hidden && <p className={styles.notice}>이후 단계와 단계 정보가 없는 이전 대화는 가려 두었어요.</p>}
          {visible.map((message, index) => <Message key={index} {...message} />)}
          {suggestStage && !counterexample && !question && <div className={`chat-welcome ${styles.welcome}`}>
            {!visible.length && <>
              <h2>{hintStages[stage - 1].name}부터 시작해요</h2>
              <p>궁금한 점을 입력하거나 아래 질문을 바로 보내세요.</p>
            </>}
            <div className="chat-prompt-examples">
              <button type="button" disabled={quotaExhausted} onClick={() => {
                questionRef.current?.focus();
                void send(starter, stage === 1 ? 'understand' : 'hint');
              }}>{starter}</button>
            </div>
          </div>}
          {review && draft && <p className="chat-saved-draft"><strong>작성 중이던 질문</strong>{draft}</p>}
          {!review && pending && <>
            <Message role="user" content={pending.question} />
            {preparing && <AiProgress kind="hint" text={pending.progress}><Skeleton /></AiProgress>}
            {pending.answer && <Message role="assistant" content={pending.answer} hintStage={hintStage} typing />}
          </>}
        </div>
        {showLatest && (
          <button type="button" className="chat-jump-latest" aria-label="최신 답변으로" title="최신 답변으로" onClick={jumpToLatest}>
            <GoArrowDown aria-hidden="true" />
          </button>
        )}
      </ChatbotTranscript>
      {!review && <form onSubmit={event => {
        event.preventDefault();
        void send(question);
      }} className="chat-compose chat-resizable-compose">
        <ChatPromptResizer textareaRef={questionRef} textareaId={questionId} />
        {attachedExample && <div className="chat-attachment">
          <span>예제 {attachedExample.number}의 입력과 출력 첨부</span>
          <button type="button" onClick={() => setAttachedExample(null)}>첨부 해제</button>
        </div>}
        <div className="chat-compose-options">
          <div className="chat-compose-selects">
            {/* 단계는 위의 단계 트랙에서만 고른다. 반례 질문은 단계와 별개인 질문 방식이다. */}
            <button type="button" className="chat-mode-toggle" aria-pressed={counterexample} disabled={Boolean(pending)}
              title="예제는 맞는데 제출이 틀릴 때, 코드가 놓친 입력 조건을 묻습니다."
              onClick={() => setCounterexample(!counterexample)}>
              반례 질문{counterexample ? ' 켜짐' : ''}
            </button>
            <label className="chat-compose-language">
              <span>답변 언어</span>
              <Select value={languageOverride} onChange={event => {
                preferences.save({ language: event.target.value });
              }}>
                <option value="">자동({autoLanguage})</option>
                {languageOptions.map(value => <option key={value}>{value}</option>)}
              </Select>
            </label>
          </div>
          <div className="chat-compose-checks">
            <label title="현재 코드와 일치하는 실행 결과를 함께 첨부합니다.">
              <Checkbox checked={includeCurrentCode} disabled={Boolean(pending) || (!includeCurrentCode && !canAttachCode)}
                onChange={event => setIncludeCurrentCode(event.target.checked)} />
              {lastExecution ? '코드·실행 결과 첨부' : '현재 코드 첨부'}
            </label>
          </div>
        </div>
        <div>
          <textarea id={questionId} ref={questionRef} aria-label="질문" placeholder={counterexample ? '반례를 찾을 조건을 입력하세요' : `${stage}단계 질문을 입력하세요`} value={question} maxLength={2000}
            readOnly={Boolean(pending)}
            onChange={event => updateQuestion(event.target.value)}
            onKeyDown={handleChatInputKeyDown} />
          {pending
            ? <button key="stop" type="button" onClick={() => persist(stopRequest())}>중지</button>
            : <button key="send" type="submit" disabled={!question.trim() || quotaExhausted}>{error && !quotaExhausted ? '다시 시도' : '보내기'}</button>}
        </div>
      </form>}
    </section>
  );
}
