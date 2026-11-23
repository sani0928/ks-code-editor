'use client';

import { useEffect, useRef, useState } from 'react';
import { handleChatInputKeyDown } from '../../lib/chatInput';
import { loadRecommendationMessages, saveRecommendationMessages } from '../../lib/storage';
import SolvedAcLogin from '../UI/SolvedAcLogin';
import NewChatButton, { ConfirmChatButton } from './NewChatButton';

const examples = [
  '내 티어에 맞는 백준 문제 3개 추천해줘',
  '내가 덜 풀어본 알고리즘 문제를 추천해줘',
  '골드 V 이하의 BFS 문제 3개 추천해줘',
  '시도했지만 아직 풀지 못한 문제를 추천해줘',
];
const results = {
  connected: '풀이 기록을 연결했습니다! 이미 푼 문제는 제외하고 추천해드릴게요.',
  cancelled: '풀이 기록 연결을 취소했습니다.',
  failed: '풀이 기록을 연결하지 못했습니다. 다시 시도해 주세요.',
  login: '풀이 기록을 연결하려면 solved.ac로 로그인해 주세요.',
  'wrong-account': '에디터에 로그인한 solved.ac 계정으로 연결해 주세요.',
  'missing-scope': 'solved.ac에서 풀이 기록 조회 권한을 받지 못했습니다.',
  'connection-failed': '로그인했습니다. 풀이 기록 연결은 다시 시도해 주세요.',
};

export default function RecommendationViewer({ account, loginAvailable, dailyUsage, suggestion, connectionResult,
  onLoadProblem, isLoadingProblem, isVisible }) {
  const [draft, setDraft] = useState(suggestion?.text ?? '');
  const [appliedSuggestion, setAppliedSuggestion] = useState(suggestion);
  const [messages, setMessages] = useState([]);
  const [connected, setConnected] = useState(connectionResult === 'connected' ? true : null);
  const [connectionBusy, setConnectionBusy] = useState(false);
  const [notice, setNotice] = useState(results[connectionResult] ?? '');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const request = useRef(null);
  const transcript = useRef(null);
  const input = useRef(null);
  const memberId = account?.id;
  const quotaExhausted = dailyUsage.usage?.remaining === 0;

  if (suggestion && suggestion !== appliedSuggestion) {
    setAppliedSuggestion(suggestion);
    setDraft(suggestion.text);
  }

  useEffect(() => {
    if (!memberId || !isVisible) return;
    const controller = new AbortController();
    fetch('/api/recommendation/connection', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]) })
      .then(async response => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!controller.signal.aborted) setConnected(data.connected);
      }).catch(() => {});
    return () => controller.abort();
  }, [memberId, isVisible]);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    // Restore the account's conversation once this viewer is mounted in the browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMessages(loadRecommendationMessages(memberId));
  }, [memberId]);
  useEffect(() => {
    if (isVisible && transcript.current) {
      transcript.current.scrollTop = messages.length || pending ? transcript.current.scrollHeight : 0;
    }
  }, [messages, pending, isVisible]);

  async function send(text) {
    const question = text.trim();
    if (!question || request.current || connectionBusy || quotaExhausted) return;
    const controller = new AbortController();
    request.current = controller;
    setError('');
    setPending(true);
    const userMessage = { role: 'user', text: question };
    setMessages([...messages, userMessage]);
    setDraft('');
    try {
      const history = messages.slice(-8).map(message => ({
        role: message.role,
        problemIds: message.problems?.map(item => item.id),
        text: message.problems?.length ? `${message.text}\n추천 목록: ${message.problems.map(
          item => `${item.id}번 ${item.title} (${item.tier})`).join(', ')}` : message.text,
      }));
      const response = await fetch('/api/recommendation', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question, history }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]),
      });
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) {
        if (data.code === 'DAILY_LIMIT') dailyUsage.markExhausted(data.quota);
        throw Object.assign(new Error(data.error), { code: data.code });
      }
      setConnected(data.connected);
      const updated = [...messages, userMessage, { role: 'assistant', text: data.text, problems: data.problems, notice: data.notice }].slice(-40);
      setMessages(updated);
      saveRecommendationMessages(memberId, updated);
    } catch (failure) {
      if (!controller.signal.aborted) {
        setMessages(current => current.slice(0, -1));
        setDraft(current => current || question);
        if (failure.code !== 'DAILY_LIMIT') {
          setError(failure.name === 'TimeoutError' ? '추천 응답 시간이 초과되었습니다.' : failure.message || '추천을 가져오지 못했습니다.');
        }
      }
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setPending(false);
        dailyUsage.refresh();
      }
    }
  }

  async function disconnect() {
    setConnectionBusy(true);
    setNotice('');
    try {
      const response = await fetch('/api/recommendation/connection', { method: 'DELETE', signal: AbortSignal.timeout(12000) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setConnected(false);
      setMessages([]);
      saveRecommendationMessages(memberId, []);
      setNotice(data.revocationPending ? '에디터에서 연결을 해제했습니다. solved.ac 설정에서 앱 권한도 해제할 수 있어요.'
        : '풀이 기록 연결을 해제했습니다.');
    } catch (failure) {
      setNotice(failure.message || '풀이 기록 연결을 해제하지 못했습니다.');
    } finally {
      setConnectionBusy(false);
    }
  }

  return (
    <section className="chat-workspace" aria-label="옜다추천 AI">
      <header>
        <strong>옜다추천 AI</strong>
        {account && <div className="chat-header-actions">
          {connected && <ConfirmChatButton className="recommendation-disconnect" label="풀이 기록 연결 해제"
            confirmLabel="풀이 기록 연결 해제 확인" disabled={connectionBusy || pending} onConfirm={disconnect}>
            풀이 기록 연결 해제
          </ConfirmChatButton>}
          <NewChatButton disabled={pending || connectionBusy || (!messages.length && !draft.trim())} onConfirm={() => {
            setMessages([]);
            saveRecommendationMessages(memberId, []);
            setDraft('');
            setError('');
            input.current?.focus();
          }} />
        </div>}
      </header>
      <div className="chat-history" ref={transcript} role="log" aria-label="추천 대화">
        {notice && <p className="recommendation-notice" role="status">{notice}</p>}
        {!messages.length && <div className="chat-welcome">
          <h2>다음에 풀 백준 문제를 찾아보세요</h2>
          <p>내 티어에 맞는 문제, 더 연습하고 싶은 알고리즘, 지금 푸는 문제와 비슷한 문제를 추천해요.</p>
          {account ? <div className="chat-prompt-examples">
            {examples.map(question => <button type="button" key={question} disabled={pending || connectionBusy || quotaExhausted} onClick={() => {
              input.current?.focus();
              void send(question);
            }}>{question}</button>)}
          </div> : <SolvedAcLogin available={loginAvailable} connectSolves />}
        </div>}
        {account && !connected && <div className="recommendation-connection">
          <a className="solved-ac-login" href="/api/auth/solved-ac?purpose=solves">풀이 기록 연결</a>
          <p>풀이 기록을 연결하면 풀이 상태와 알고리즘별 해결·시도 횟수를 바탕으로 더욱 향상된 추천을 할 수 있어요.</p>
        </div>}
        {messages.map((message, index) => <article className="chat-message" data-role={message.role} key={index}>
          <strong>{message.role === 'user' ? '나' : '옜다추천 AI'}</strong>
          <div>{message.text}</div>
          {message.problems?.length > 0 && <ul className="recommendation-cards">
            {message.problems.map(problem => <li key={problem.id}>
              <button type="button" disabled={isLoadingProblem} onClick={() => onLoadProblem(problem.id)}>
                <span>{problem.id}번 · {problem.title}</span>
                <small>{problem.tier}{problem.status === 'tried' ? ' · 시도함' : problem.status === 'partial' ? ' · 부분 해결' : ''}
                  {' · '}{problem.reason}</small>
              </button>
            </li>)}
          </ul>}
          {message.notice && <small>{message.notice}</small>}
        </article>)}
        {pending && <p role="status">조건에 맞는 문제를 찾고 있어요<span className="chat-loading-dots" aria-hidden="true">...</span></p>}
      </div>
      {account && <form className="chat-compose" onSubmit={event => {
        event.preventDefault();
        void send(draft);
      }}>
        {error && <p role="alert">{error}</p>}
        <div>
          <textarea ref={input} aria-label="추천 질문" placeholder="원하는 문제나 연습 목표를 말해 주세요"
            maxLength={500} value={draft} onChange={event => setDraft(event.target.value)}
            onKeyDown={handleChatInputKeyDown} />
          <button type="submit" disabled={!draft.trim() || pending || connectionBusy || quotaExhausted}>보내기</button>
        </div>
      </form>}
    </section>
  );
}
