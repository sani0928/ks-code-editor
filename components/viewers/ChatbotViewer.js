'use client';

import { useEffect, useRef, useState } from 'react';
import { readChatStream } from '../../lib/chatStream';
import { loadChatbotMessages, loadChatbotSettings, saveChatbotMessages, saveChatbotSettings } from '../../lib/storage';

const purposes = [
  ['understand', '문제 이해'],
  ['hint', '다음 힌트'],
  ['counterexample', '반례 찾기'],
  ['review', '내 코드 리뷰'],
];
const languages = ['Python', 'JavaScript', 'C', 'C++', 'Java'];

function recentMessages(messages) {
  const selected = [];
  let length = 0;
  for (let index = messages.length - 1; index >= 0 && selected.length < 20; index--) {
    const message = messages[index];
    if (!['user', 'assistant'].includes(message?.role) || typeof message.content !== 'string' || !message.content.trim()) continue;
    const content = message.content.slice(0, 12000);
    if (length + content.length > 18000) break;
    length += content.length;
    selected.unshift({ role: message.role, content });
  }
  return selected;
}

function formatReply(text) {
  return text.split(/(`[^`\r\n]+`|(?<![\\*])\*\*(?=\S)(?:`[^`\r\n]+`|[^`*\r\n]|\*(?!\*))+(?<=\S)\*\*(?!\*))/).map((part, index) => {
    if (index % 2 === 0) return part;
    if (part.startsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>;

    const emphasis = part.slice(2, -2).split(/(`[^`\r\n]+`)/);
    return <strong key={index}>{emphasis.map((piece, position) => (
      position % 2 === 0 ? piece : <code key={position}>{piece.slice(1, -1)}</code>
    ))}</strong>;
  });
}

function Message({ content, role }) {
  return (
    <article className="chat-message" data-role={role}>
      <strong>{role === 'user' ? '나' : '옜다정답 AI'}</strong>
      {content.split(/(```[^\r\n]*\r?\n[\s\S]*?(?:```|$))/).map((part, index) => {
        if (!part) return null;
        if (index % 2 === 0) return <div key={index}>{role === 'assistant' ? formatReply(part) : part}</div>;
        const code = part.replace(/^```[^\r\n]*\r?\n/, '').replace(/```$/, '');
        return <pre key={index}><code>{code}</code></pre>;
      })}
    </article>
  );
}

export default function ChatbotViewer({ memberId, problem, onOpenProblem, exampleHint, onExampleAttached }) {
  const problemId = String(problem?.problemId || 'general');
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState('');
  const [language, setLanguage] = useState('Python');
  const [purpose, setPurpose] = useState('hint');
  const [hideAnswer, setHideAnswer] = useState(true);
  const [pending, setPending] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [attachedExample, setAttachedExample] = useState(null);
  const [includeCode, setIncludeCode] = useState(false);
  const controllerRef = useRef(null);
  const lastMessage = useRef(null);

  useEffect(() => {
    const saved = loadChatbotMessages(memberId, problemId);
    // 브라우저 저장소에서 선택한 문제의 대화를 복원합니다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMessages(Array.isArray(saved) ? recentMessages(saved) : []);
    const settings = loadChatbotSettings();
    if (languages.includes(settings?.language)) setLanguage(settings.language);
    if (typeof settings?.hideAnswer === 'boolean') setHideAnswer(settings.hideAnswer);
    return () => controllerRef.current?.abort();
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

  useEffect(() => {
    if (pending || messages.length) lastMessage.current?.scrollIntoView({ block: 'nearest' });
  }, [pending, messages]);

  function cancel() {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setPending(null);
    setStatus('답변을 중지했습니다.');
  }

  function startNewChat() {
    cancel();
    setMessages([]);
    setQuestion('');
    setError('');
    setStatus('새 대화를 시작했습니다.');
    setAttachedExample(null);
    setIncludeCode(false);
    saveChatbotMessages(memberId, problemId, []);
  }

  async function send(event) {
    event?.preventDefault();
    const content = question.trim();
    if (!content || controllerRef.current) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setError('');
    setStatus('');
    setPending({ question: content, answer: '' });
    const history = recentMessages(messages);
    const userMessage = { role: 'user', content };
    try {
      const response = await fetch('/api/chatbot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          messages: [...history, userMessage],
          problem: problem ? {
            id: problemId, title: problem.title, tier: problem.tier,
            description: problem.problemText ?? '', input: problem.inputText ?? '', output: problem.outputText ?? '',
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
      const answer = await readChatStream(response, (value) => {
        if (!controller.signal.aborted) setPending({ question: content, answer: value });
      });
      if (controller.signal.aborted) return;
      const updated = recentMessages([...history, userMessage, { role: 'assistant', content: answer }]);
      setMessages(updated);
      saveChatbotMessages(memberId, problemId, updated);
      setQuestion('');
      setAttachedExample(null);
      setIncludeCode(false);
      setStatus('답변이 완료됐습니다.');
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message || '답변을 받지 못했습니다.');
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setPending(null);
      }
    }
  }

  return (
    <section className="chat-workspace" aria-label="옜다정답 AI">
      <header>
        <div>
          <strong>옜다정답 AI</strong>
          <p>{problem?.filename ? (
            <button type="button" className="chat-problem-link" onClick={onOpenProblem}>
              {`문제 ${problemId}: ${problem.title}`}
            </button>
          ) : problem ? `문제 ${problemId}: ${problem.title}` : '백준 문제 풀이 도움'}</p>
        </div>
        <button type="button" onClick={startNewChat} disabled={!messages.length && !pending}>새 대화</button>
      </header>
      <div className="chat-settings">
        <label>도움 방식 <select value={purpose} onChange={event => setPurpose(event.target.value)}>
          {purposes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>언어 <select value={language} onChange={event => {
          setLanguage(event.target.value);
          saveChatbotSettings({ language: event.target.value, hideAnswer });
        }}>{languages.map(value => <option key={value}>{value}</option>)}</select></label>
        <label><input type="checkbox" checked={hideAnswer} onChange={event => {
          setHideAnswer(event.target.checked);
          saveChatbotSettings({ language, hideAnswer: event.target.checked });
        }} /> 정답 가리기</label>
      </div>
      <div className="chat-history">
        {!messages.length && !pending && <p>막힌 단계나 실행 결과를 알려주세요.</p>}
        {messages.map((message, index) => <Message key={index} {...message} />)}
        {pending && <>
          <Message role="user" content={pending.question} />
          <Message role="assistant" content={pending.answer || '답변을 준비하고 있습니다…'} />
        </>}
        <div ref={lastMessage} />
      </div>
      <form onSubmit={send} className="chat-compose">
        {attachedExample && <div className="chat-attachment">
          <span>예제 {attachedExample.number}의 입력과 출력 첨부</span>
          <label><input type="checkbox" checked={includeCode} onChange={event => setIncludeCode(event.target.checked)} /> 실행한 코드도 첨부</label>
          <button type="button" onClick={() => { setAttachedExample(null); setIncludeCode(false); }}>첨부 해제</button>
        </div>}
        {error && <p role="alert">{error}</p>}
        {status && <p role="status">{status}</p>}
        <div>
          <textarea aria-label="질문" placeholder="질문을 입력하세요…" value={question} maxLength={2000}
            disabled={Boolean(pending)}
            onChange={event => setQuestion(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) send(event);
            }} />
          {pending
            ? <button type="button" onClick={cancel}>중지</button>
            : <button type="submit" disabled={!question.trim()}>{error ? '다시 시도' : '질문 보내기'}</button>}
        </div>
      </form>
    </section>
  );
}
