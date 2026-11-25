'use client';

import { memo, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import katex from 'katex';
import { GoArrowDown, GoArrowLeft, GoHistory } from 'react-icons/go';
import { handleChatInputKeyDown } from '../../lib/chatInput';
import { readChatStream } from '../../lib/chatStream';
import { createChatTyping } from '../../lib/chatTyping';
import { getLanguageFromFile } from '../../lib/fileManager';
import { imagesFromProblem } from '../../lib/problemImages';
import { listChatbotThreads, loadChatbotSettings, loadChatbotThread, saveChatbotSettings, saveChatbotThread } from '../../lib/storage';
import ChatHeaderStatus from './ChatHeaderStatus';
import ChatPromptResizer from './ChatPromptResizer';
import ChatbotTranscript from './ChatbotTranscript';
import NewChatButton from './NewChatButton';

const purposes = [
  ['understand', '문제 이해'],
  ['hint', '다음 힌트'],
  ['counterexample', '반례 찾기'],
];
const examples = [
  ['understand', '이 문제에서 무엇을 구해야 하는지 예제로 설명해줘'],
  ['hint', '정답은 가리고 다음 단계 힌트를 줘'],
  ['counterexample', '놓치기 쉬운 조건과 반례를 알려줘'],
  ['hint', '예제 출력이 다를 때 어디부터 확인하면 좋을까?'],
];
const languages = { python: 'Python', javascript: 'JavaScript', c: 'C', cpp: 'C++', java: 'Java' };
const languageOptions = Object.values(languages);

function threadLabel({ id, title }) {
  if (id === 'general') return '일반 질문';
  const label = `문제 ${id}번`;
  return title ? `${label}: ${title}` : label;
}

function recentMessages(messages) {
  const selected = [];
  let length = 0;
  for (let index = messages.length - 1; index >= 0 && selected.length < 20; index--) {
    const message = messages[index];
    if (!['user', 'assistant'].includes(message?.role) || typeof message.content !== 'string' || !message.content.trim()) continue;
    const content = message.content.slice(0, 12000);
    if (length + content.length > 18000) break;
    length += content.length;
    selected.unshift({ role: message.role, content, ...(message.interrupted === true && { interrupted: true }) });
  }
  return selected;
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

function clipForContext(value, length) {
  return typeof value === 'string' && value.length > length ? value.slice(0, length) + '\n[이후 생략]' : value;
}

const Message = memo(function Message({ content, role, interrupted, typing }) {
  return (
    <article className="chat-message" data-role={role} aria-busy={typing || undefined}>
      {role === 'assistant' && <strong>옜다정답 AI{interrupted && ' · 중지됨'}</strong>}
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
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState('');
  const [languageOverride, setLanguageOverride] = useState('');
  const [purpose, setPurpose] = useState('hint');
  const [hideAnswer, setHideAnswer] = useState(true);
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
  const showWelcome = !review && !messages.length && !pending;
  const preparing = !review && Boolean(pending && !pending.answer);
  const headerStatus = review ? '이전 대화' : preparing ? '답변 준비 중' : status;
  const replyError = !review && !quotaExhausted ? error : '';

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
    const saved = loadChatbotThread(memberId, problemId);
    // 브라우저 저장소에서 선택한 문제의 대화를 복원합니다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMessages(recentMessages(saved?.messages ?? []));
    setQuestion(saved?.draft ?? '');
    setRecentThreads(listChatbotThreads(memberId).filter(thread => thread.id !== problemId));
    const settings = loadChatbotSettings();
    if (languageOptions.includes(settings?.language)) setLanguageOverride(settings.language);
    if (typeof settings?.hideAnswer === 'boolean') setHideAnswer(settings.hideAnswer);
    return () => {
      const request = requestRef.current;
      if (!request) return;
      request.controller.abort();
      const content = request.completedAnswer ?? request.answer;
      if (content.trim()) {
        const reply = { role: 'assistant', content, interrupted: !request.completedAnswer };
        saveChatbotThread(memberId, problemId, {
          messages: recentMessages([...request.history, request.question, reply]), draft: '', title: request.title,
        });
      }
    };
  }, [memberId, problemId]);

  useEffect(() => {
    if (!exampleHint || exampleHint.problemId !== problemId) return;
    // 실행 패널에서 사용자가 선택한 예제로 일회성 초안을 엽니다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAttachedExample(exampleHint);
    setReview(null);
    setStatus('');
    setIncludeCurrentCode(false);
    setPurpose('hint');
    const draft = '이 예제에서 기대 출력과 내 출력이 다른 이유를 찾을 수 있도록 힌트를 주세요.';
    setQuestion(draft);
    saveChatbotThread(memberId, problemId, {
      messages: loadChatbotThread(memberId, problemId)?.messages ?? [], draft, title: problem?.title,
    });
    onExampleAttached?.();
  }, [exampleHint, memberId, problemId, problem?.title, onExampleAttached]);

  useLayoutEffect(() => {
    const history = historyRef.current;
    if (isVisible && followsLatest.current && history?.clientHeight) {
      history.scrollTop = messages.length || pending || review ? history.scrollHeight : 0;
    }
  }, [isVisible, pending, messages, review]);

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

  function saveTurn(history, userMessage, reply) {
    const updated = recentMessages([...history, userMessage, reply]);
    setMessages(updated);
    saveChatbotThread(memberId, problemId, { messages: updated, draft: '', title: problem?.title });
    setAttachedExample(null);
    setIncludeCurrentCode(false);
  }

  function updateQuestion(draft) {
    setQuestion(draft);
    setStatus('');
    saveChatbotThread(memberId, problemId, { messages, draft, title: problem?.title });
  }

  function openThread(thread) {
    const saved = loadChatbotThread(memberId, thread.id);
    if (!saved || (!saved.messages.length && !saved.draft)) {
      setRecentThreads(current => current.filter(entry => entry.id !== thread.id));
      return;
    }
    setReview({ ...saved, id: thread.id, title: saved.title || thread.title, messages: recentMessages(saved.messages) });
    setStatus('');
    jumpToLatest();
  }

  function cancel(event) {
    event.preventDefault();
    const request = requestRef.current;
    if (!request) return;
    requestRef.current = null;
    request.controller.abort();
    if (request.answer.trim()) {
      saveTurn(request.history, request.question, { role: 'assistant', content: request.answer, interrupted: true });
    } else {
      setQuestion(current => current || request.draft);
    }
    setPending(null);
    setStatus('답변 중지');
  }

  function startNewChat() {
    requestRef.current?.controller.abort();
    requestRef.current = null;
    setPending(null);
    setMessages([]);
    setQuestion('');
    setError('');
    setStatus('새 대화 시작');
    setAttachedExample(null);
    setIncludeCurrentCode(false);
    saveChatbotThread(memberId, problemId, { messages: [], draft: '', title: problem?.title });
    questionRef.current?.focus();
    jumpToLatest();
  }

  async function send(text, mode = purpose) {
    const content = text.trim();
    if (!content || requestRef.current || quotaExhausted) return;
    const controller = new AbortController();
    const history = recentMessages(messages);
    const userMessage = { role: 'user', content };
    const request = { controller, history, question: userMessage, draft: text, answer: '', title: problem?.title };
    requestRef.current = request;
    saveChatbotThread(memberId, problemId, { messages: history, draft: request.draft, title: request.title });
    if (mode !== purpose) setPurpose(mode);
    setQuestion('');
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
      const runEvidence = codeSnapshot && lastExecution?.run ? {
        filename: lastExecution.run.filename, status: lastExecution.status,
        input: clipForContext(lastExecution.run.inputText, 800), stdout: clipForContext(lastExecution.stdout, 800),
        stderr: clipForContext(lastExecution.stderr, 800), compilerOutput: clipForContext(lastExecution.compilerOutput, 800),
        expected: clipForContext(lastExecution.comparison?.expected, 800),
      } : undefined;
      const response = await fetch('/api/chatbot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          messages: [...history.map(({ role, content }) => ({ role, content })), userMessage],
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
          hideAnswer,
          codeSnapshot,
          runEvidence,
          sample: attachedExample ? {
            input: attachedExample.input.slice(0, 1500), expected: attachedExample.expected.slice(0, 1500),
            actual: attachedExample.actual.slice(0, 1500), filename: attachedExample.filename,
          } : undefined,
        }),
      });
      if (response.ok) void refresh();
      const answer = await readChatStream(response, typing.push);
      request.completedAnswer = answer;
      await typing.finish(answer);
      if (controller.signal.aborted) return;
      saveTurn(history, userMessage, { role: 'assistant', content: answer });
    } catch (failure) {
      if (controller.signal.aborted) {
        void refresh();
      } else {
        setQuestion(current => current || request.draft);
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
    <section className="chat-workspace chat-tutor" aria-label="옜다정답 AI">
      <header className="chat-tutor-header">
        <div className="chat-header-title">
          <strong>옜다정답 AI</strong>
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
          <NewChatButton disabled={Boolean(review) || (!messages.length && !pending && !question.trim())}
            onConfirm={startNewChat} />
        </div>
      </header>
      <ChatbotTranscript>
        <div className="chat-history" ref={historyRef} onScroll={handleHistoryScroll}>
          {showWelcome && <div className="chat-welcome">
            <h2>풀이가 막힌 곳부터 함께 살펴봐요</h2>
            <p>문제를 이해하는 단계부터 반례 찾기, 실행 결과 점검까지 도움을 받을 수 있어요.</p>
            <div className="chat-prompt-examples">
              {examples.map(([mode, prompt]) => <button type="button" key={prompt} disabled={quotaExhausted} onClick={() => {
                questionRef.current?.focus();
                void send(prompt, mode);
              }}>{prompt}</button>)}
            </div>
          </div>}
          {(review?.messages ?? messages).map((message, index) => <Message key={index} {...message} />)}
          {review?.draft && <p className="chat-saved-draft"><strong>작성 중이던 질문</strong>{review.draft}</p>}
          {!review && pending && <>
            <Message role="user" content={pending.question} />
            {pending.answer && <Message role="assistant" content={pending.answer} typing />}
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
            <select aria-label="모드" value={purpose} onChange={event => setPurpose(event.target.value)}>
              {purposes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <select aria-label="답변 언어" value={languageOverride} onChange={event => {
              setLanguageOverride(event.target.value);
              saveChatbotSettings({ language: event.target.value, hideAnswer });
            }}>
              <option value="">자동({autoLanguage})</option>
              {languageOptions.map(value => <option key={value}>{value}</option>)}
            </select>
          </div>
          <div className="chat-compose-checks">
            <label title="마지막 실행 결과가 있으면 함께 첨부합니다.">
              <input type="checkbox" checked={includeCurrentCode} disabled={Boolean(pending) || (!includeCurrentCode && !canAttachCode)}
                onChange={event => setIncludeCurrentCode(event.target.checked)} />
              현재 코드 첨부
            </label>
            <label>
              <input type="checkbox" checked={hideAnswer} onChange={event => {
                setHideAnswer(event.target.checked);
                saveChatbotSettings({ language: languageOverride, hideAnswer: event.target.checked });
              }} />
              정답 가리기
            </label>
          </div>
        </div>
        <div>
          <textarea id={questionId} ref={questionRef} aria-label="질문" placeholder="질문을 입력하세요" value={question} maxLength={2000}
            readOnly={Boolean(pending)}
            onChange={event => updateQuestion(event.target.value)}
            onKeyDown={handleChatInputKeyDown} />
          {pending
            ? <button key="stop" type="button" onClick={cancel}>중지</button>
            : <button key="send" type="submit" disabled={!question.trim() || quotaExhausted}>{error && !quotaExhausted ? '다시 시도' : '보내기'}</button>}
        </div>
      </form>}
    </section>
  );
}
