'use client';

import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import katex from 'katex';
import { readChatStream } from '../../lib/chatStream';
import { getLanguageFromFile } from '../../lib/fileManager';
import { problemImages } from '../../lib/problemImages';
import ChatUsage from './ChatUsage';
import { loadChatbotMessages, loadChatbotSettings, saveChatbotMessages, saveChatbotSettings } from '../../lib/storage';

const purposes = [
  ['understand', '문제 이해'],
  ['hint', '다음 힌트'],
  ['counterexample', '반례 찾기'],
  ['review', '내 코드 리뷰'],
];
const languages = { python: 'Python', javascript: 'JavaScript', c: 'C', cpp: 'C++', java: 'Java' };
const languageOptions = Object.values(languages);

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

function formatReply(text) {
  return text.split(/(`[^`\r\n]+`|(?<![\\*])\*\*(?=\S)(?:`[^`\r\n]+`|[^`*\r\n]|\*(?!\*))+(?<=\S)\*\*(?!\*)|(?<![\\$])\$\$[\s\S]+?\$\$|(?<![\\$])\$(?![\s$])(?:\\.|[^$\\\r\n])+?(?<!\s)\$(?![$\d])|\\\[[\s\S]+?\\\]|\\\([^\r\n]+?\\\))/).map((part, index) => {
    if (index % 2 === 0) return part;
    if (part.startsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>;
    if (part.startsWith('**')) return <strong key={index}>{formatReply(part.slice(2, -2))}</strong>;

    const delimiterLength = part.startsWith('$$') || part.startsWith('\\') ? 2 : 1;
    const displayMode = part.startsWith('$$') || part.startsWith('\\[');
    const formula = part.slice(delimiterLength, -delimiterLength);
    try {
      const html = katex.renderToString(formula, { displayMode, trust: false, maxExpand: 500, maxSize: 25 });
      return <span key={index} className={displayMode ? 'chat-math-display' : undefined} dangerouslySetInnerHTML={{ __html: html }} />;
    } catch {
      return <code key={index}>{formula}</code>;
    }
  });
}

function imagesFromProblem(problem) {
  if (!problem?.previewHtml) return [];
  const template = document.createElement('template');
  template.innerHTML = problem.previewHtml;
  return problemImages(Array.from(template.content.querySelectorAll('img[src]'), image => ({
    url: image.getAttribute('src'), alt: image.getAttribute('alt') || image.getAttribute('title'),
  })));
}

const Message = memo(function Message({ content, role, interrupted, preparing }) {
  return (
    <article className="chat-message" data-role={role}>
      <strong>{role === 'user' ? '나' : '옜다정답 AI'}{interrupted && ' · 중지됨'}</strong>
      {preparing ? (
        <div role="status">답변을 준비하고 있습니다<span className="chat-loading-dots" aria-hidden="true">...</span></div>
      ) : content.split(/(```[^\r\n]*\r?\n[\s\S]*?(?:```|$))/).map((part, index) => {
        if (!part) return null;
        if (index % 2 === 0) return <div key={index}>{role === 'assistant' ? formatReply(part) : part}</div>;
        const code = part.replace(/^```[^\r\n]*\r?\n/, '').replace(/```$/, '');
        return <pre key={index}><code>{code}</code></pre>;
      })}
    </article>
  );
});

export default function ChatbotViewer({ memberId, problem, onOpenProblem, exampleHint, onExampleAttached, dailyUsage, codeLanguage, isVisible }) {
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
  const [includeCode, setIncludeCode] = useState(false);
  const [showLatest, setShowLatest] = useState(false);
  const [confirmNewChat, setConfirmNewChat] = useState(false);
  const requestRef = useRef(null);
  const historyRef = useRef(null);
  const followsLatest = useRef(true);
  const { usage, refresh, markExhausted } = dailyUsage;
  const quotaExhausted = usage?.remaining === 0;
  const exampleLanguage = attachedExample && getLanguageFromFile(attachedExample.filename);
  const autoLanguage = languages[exampleLanguage] ?? languages[codeLanguage] ?? languages.python;
  const language = languageOverride || autoLanguage;

  useEffect(() => {
    const saved = loadChatbotMessages(memberId, problemId);
    // 브라우저 저장소에서 선택한 문제의 대화를 복원합니다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMessages(Array.isArray(saved) ? recentMessages(saved) : []);
    const settings = loadChatbotSettings();
    if (languageOptions.includes(settings?.language)) setLanguageOverride(settings.language);
    if (typeof settings?.hideAnswer === 'boolean') setHideAnswer(settings.hideAnswer);
    return () => requestRef.current?.controller.abort();
  }, [memberId, problemId]);

  useEffect(() => {
    if (!exampleHint || exampleHint.problemId !== problemId) return;
    // 실행 패널에서 사용자가 선택한 예제로 일회성 초안을 엽니다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAttachedExample(exampleHint);
    setIncludeCode(false);
    setPurpose('review');
    setQuestion('이 예제에서 기대 출력과 내 출력이 다른 이유를 찾을 수 있도록 힌트를 주세요.');
    onExampleAttached?.();
  }, [exampleHint, problemId, onExampleAttached]);

  useLayoutEffect(() => {
    const history = historyRef.current;
    if (isVisible && followsLatest.current && history?.clientHeight) history.scrollTop = history.scrollHeight;
  }, [isVisible, pending, messages]);

  function jumpToLatest() {
    followsLatest.current = true;
    setShowLatest(false);
    const history = historyRef.current;
    if (history) history.scrollTop = history.scrollHeight;
  }

  function handleHistoryScroll(event) {
    const { clientHeight, scrollHeight, scrollTop } = event.currentTarget;
    if (!clientHeight) return;
    const nearBottom = scrollHeight - clientHeight - scrollTop <= 40;
    followsLatest.current = nearBottom;
    setShowLatest(!nearBottom);
  }

  function saveTurn(history, userMessage, reply) {
    const updated = recentMessages([...history, userMessage, reply]);
    setMessages(updated);
    saveChatbotMessages(memberId, problemId, updated);
    setAttachedExample(null);
    setIncludeCode(false);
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
    setStatus('답변을 중지했습니다.');
  }

  function startNewChat() {
    requestRef.current?.controller.abort();
    requestRef.current = null;
    setPending(null);
    setMessages([]);
    setQuestion('');
    setError('');
    setStatus('새 대화를 시작했습니다.');
    setAttachedExample(null);
    setIncludeCode(false);
    saveChatbotMessages(memberId, problemId, []);
    jumpToLatest();
  }

  async function send(event) {
    event.preventDefault();
    const content = question.trim();
    if (!content || requestRef.current || quotaExhausted) return;
    const controller = new AbortController();
    const history = recentMessages(messages);
    const userMessage = { role: 'user', content };
    const request = { controller, history, question: userMessage, draft: question, answer: '' };
    requestRef.current = request;
    setQuestion('');
    setError('');
    setStatus('');
    setPending({ question: content, answer: '' });
    jumpToLatest();
    try {
      const response = await fetch('/api/chatbot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          messages: [...history.map(({ role, content }) => ({ role, content })), userMessage],
          problem: problem ? {
            id: problemId, title: problem.title, tier: problem.tier,
            description: problem.problemText ?? '', input: problem.inputText ?? '', output: problem.outputText ?? '',
            images: imagesFromProblem(problem),
          } : undefined,
          language,
          purpose,
          hideAnswer,
          sample: attachedExample ? {
            input: attachedExample.input.slice(0, 1500), expected: attachedExample.expected.slice(0, 1500),
            actual: attachedExample.actual.slice(0, 1500), filename: attachedExample.filename,
            code: includeCode ? attachedExample.code.slice(0, 4000) : undefined,
          } : undefined,
        }),
      });
      if (response.ok) void refresh();
      const answer = await readChatStream(response, (value) => {
        if (controller.signal.aborted) return;
        request.answer = value;
        setPending({ question: content, answer: value });
      });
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
      if (requestRef.current === request) {
        requestRef.current = null;
        setPending(null);
      }
    }
  }

  return (
    <section className="chat-workspace" aria-label="옜다정답 AI">
      <header>
        <div>
          <strong>옜다정답 AI</strong>
          {problem && <p>{problem.filename ? (
            <button type="button" className="chat-problem-link" onClick={onOpenProblem}>
              {`문제 ${problemId}: ${problem.title}`}
            </button>
          ) : `문제 ${problemId}: ${problem.title}`}</p>}
        </div>
        <div className="chat-header-actions">
          <ChatUsage dailyUsage={dailyUsage} />
          <details className="chat-options" onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
          }} onToggle={event => {
            if (!event.currentTarget.open) setConfirmNewChat(false);
          }} onKeyDown={event => {
            if (event.key === 'Escape' && event.currentTarget.open) {
              event.currentTarget.open = false;
              event.currentTarget.querySelector('summary').focus();
            }
          }}>
            <summary>설정</summary>
            <div className="chat-options-panel">
              <label>모드 <select value={purpose} onChange={event => setPurpose(event.target.value)}>
                {purposes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select></label>
              <label>언어 <select value={languageOverride} onChange={event => {
                setLanguageOverride(event.target.value);
                saveChatbotSettings({ language: event.target.value, hideAnswer });
              }}>
                <option value="">자동 ({autoLanguage})</option>
                {languageOptions.map(value => <option key={value}>{value}</option>)}
              </select></label>
              <label className="chat-hide-answer"><input type="checkbox" checked={hideAnswer} onChange={event => {
                setHideAnswer(event.target.checked);
                saveChatbotSettings({ language: languageOverride, hideAnswer: event.target.checked });
              }} /> 정답 가리기</label>
              <button type="button" className="chat-new-conversation" data-confirming={confirmNewChat}
                onKeyDown={event => {
                  if (event.repeat && event.key === 'Enter') event.preventDefault();
                }} onClick={event => {
                if (!confirmNewChat) {
                  setConfirmNewChat(true);
                  return;
                }
                const options = event.currentTarget.closest('details');
                options.querySelector('summary').focus();
                options.open = false;
                setConfirmNewChat(false);
                startNewChat();
              }} disabled={!messages.length && !pending}>{confirmNewChat ? '한 번 더 눌러 새 대화' : '새 대화'}</button>
            </div>
          </details>
        </div>
      </header>
      <div className="chat-transcript">
        <div className="chat-history" ref={historyRef} onScroll={handleHistoryScroll}>
          {!messages.length && !pending && <p>막힌 단계나 실행 결과를 알려주세요.</p>}
          {messages.map((message, index) => <Message key={index} {...message} />)}
          {pending && <>
            <Message role="user" content={pending.question} />
            <Message role="assistant" content={pending.answer} preparing={!pending.answer} />
          </>}
        </div>
        {showLatest && <button type="button" className="chat-jump-latest" onClick={jumpToLatest}>최신 답변으로</button>}
      </div>
      <form onSubmit={send} className="chat-compose">
        {attachedExample && <div className="chat-attachment">
          <span>예제 {attachedExample.number}의 입력과 출력 첨부</span>
          <label><input type="checkbox" checked={includeCode} onChange={event => setIncludeCode(event.target.checked)} /> 실행한 코드도 첨부</label>
          <button type="button" onClick={() => { setAttachedExample(null); setIncludeCode(false); }}>첨부 해제</button>
        </div>}
        {error && !quotaExhausted && <p role="alert">{error}</p>}
        {status && <p role="status">{status}</p>}
        <div className="chat-compose-meta">
          <span>답변 언어 · {language}</span>
          {quotaExhausted && <span role="status">{usage.limit === 0
            ? '이 계정의 챗봇 한도가 0회로 설정되어 있습니다.'
            : '한국 시간 자정에 다시 이용할 수 있어요.'}</span>}
        </div>
        <div>
          <textarea aria-label="질문" placeholder="질문을 입력하세요…" value={question} maxLength={2000}
            readOnly={Boolean(pending)}
            onChange={event => setQuestion(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) send(event);
            }} />
          {pending
            ? <button key="stop" type="button" onClick={cancel}>중지</button>
            : <button key="send" type="submit" disabled={!question.trim() || quotaExhausted}>{error && !quotaExhausted ? '다시 시도' : '질문 보내기'}</button>}
        </div>
      </form>
    </section>
  );
}
