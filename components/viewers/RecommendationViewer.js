'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { LuArrowUpRight, LuChevronDown, LuSearch, LuUnlink } from 'react-icons/lu';
import { searchOptions } from '../../lib/recommendationSearch';
import styles from './RecommendationViewer.module.css';
import { handleChatInputKeyDown } from '../../lib/chatInput';
import { createChatTyping } from '../../lib/chatTyping';
import { confirmRecommendationGrant, loadRecommendationMessages, saveRecommendationMessages, watchChat } from '../../lib/storage';
import SolvedAcLogin from '../UI/SolvedAcLogin';
import ChatHeaderStatus from './ChatHeaderStatus';
import ChatPromptResizer from './ChatPromptResizer';
import ChatbotTranscript from './ChatbotTranscript';
import NewChatButton, { ConfirmChatButton } from './NewChatButton';

const examples = [
  '내 티어에 맞는 백준 문제 3개 추천해줘',
  '내가 덜 풀어본 알고리즘 문제를 추천해줘',
  '골드 V 이하의 BFS 문제 3개 추천해줘',
  '시도했지만 아직 풀지 못한 문제를 추천해줘',
];
const results = {
  connected: { status: '풀이 기록 연결 완료', requiresConnection: true },
  cancelled: { status: '풀이 기록 연결 취소' },
  failed: { error: '풀이 기록 연결 실패', detail: '다시 시도해 주세요.' },
  login: { error: 'solved.ac 로그인 필요' },
  'wrong-account': { error: '계정 불일치', detail: '에디터에 로그인한 solved.ac 계정으로 연결해 주세요.' },
  'missing-scope': { error: '풀이 기록 권한 필요', detail: 'solved.ac에서 풀이 기록 조회 권한을 허용해 주세요.' },
  'connection-failed': { error: '풀이 기록 연결 실패', detail: '로그인했습니다. 풀이 기록 연결은 다시 시도해 주세요.' },
};

const statusLabels = { tried: '시도함', partial: '부분 해결', solved: '해결함', null: '미해결' };

function RecommendationCards({ message, onLoadProblem, isLoadingProblem, onSearch, disabled }) {
  const [expanded, setExpanded] = useState(false);
  const optionsId = useId();
  const { problems, search, scope, basis, notice } = message;
  const options = search ? searchOptions(search) : [];
  return <div className={styles.results}>
    {scope && <p className={styles.scope}>{basis && <span>{basis}</span>}{scope}</p>}
    {problems?.length > 0 && <ul className={styles.cards} aria-label="추천 문제">
      {problems.map(problem => <li key={problem.id}>
        <button type="button" disabled={isLoadingProblem} onClick={() => onLoadProblem(problem.id)}>
          <span className={styles.meta}>
            {problem.group && <span className={styles.band} data-band={problem.group}>{problem.group}</span>}
            {problem.tier}
            {statusLabels[problem.status] && <span>· {statusLabels[problem.status]}</span>}
            <LuArrowUpRight aria-hidden="true" />
          </span>
          <strong>{problem.id}번 · {problem.title}</strong>
          <span className={styles.reason}>{problem.reason}</span>
        </button>
      </li>)}
    </ul>}
    {notice && <p className={styles.notice}>{notice}</p>}
    {onSearch && search && <div className={styles.actions}>
      {search.page > 0 && <button type="button" disabled={disabled} onClick={() => onSearch('추가 검색', search, 'more')}>
        <LuSearch aria-hidden="true" />추가 검색
      </button>}
      {options.length > 0 && <button type="button" aria-expanded={expanded} aria-controls={optionsId}
        disabled={disabled} onClick={() => setExpanded(!expanded)}>
        조건 완화 <LuChevronDown aria-hidden="true" />
      </button>}
      {options.length > 0 && <div id={optionsId} role="group" aria-label="넓힐 검색 조건" hidden={!expanded}>
        {options.map(([key, label]) => <button key={key} type="button" disabled={disabled}
          onClick={() => onSearch(label, search, key)}>{label}</button>)}
      </div>}
    </div>}
  </div>;
}

export default function RecommendationViewer({ account, loginAvailable, dailyUsage, suggestion, connectionResult,
  onLoadProblem, isLoadingProblem, isVisible }) {
  const [draft, setDraft] = useState(suggestion?.text ?? '');
  const [proposal, setProposal] = useState(null);
  const [appliedSuggestion, setAppliedSuggestion] = useState(suggestion);
  const [messages, setMessages] = useState([]);
  const [connection, setConnection] = useState('checking');
  const [connectionAttempt, setConnectionAttempt] = useState(0);
  const [connectionBusy, setConnectionBusy] = useState(false);
  const [excludeSolved, setExcludeSolved] = useState(true);
  const [feedback, setFeedback] = useState(() => Object.hasOwn(results, connectionResult) ? results[connectionResult] : null);
  const [pending, setPending] = useState(false);
  const [typingAnswer, setTypingAnswer] = useState('');
  const request = useRef(null);
  const connectionCheck = useRef(null);
  const transcript = useRef(null);
  const followsLatest = useRef(true);
  const input = useRef(null);
  const questionId = useId();
  const memberId = account?.id;
  const canRecommend = Boolean(account) && connection === 'connected';
  const quotaExhausted = dailyUsage.usage?.remaining === 0;
  const waitingStatus = connectionBusy ? '풀이 기록 연결 해제 중'
    : pending && !typingAnswer ? '추천 문제 검색 중'
    : account && connection === 'checking' ? '풀이 기록 연결 확인 중'
    : '';
  const connectionStatus = account && connection === 'disconnected' ? '풀이 기록 연결 필요' : '';
  const feedbackStatus = feedback?.requiresConnection && !canRecommend ? '' : feedback?.status;
  const connectionError = account && connection === 'unavailable' ? '풀이 기록 확인 실패'
    : !account && !loginAvailable ? 'solved.ac 로그인 불가'
    : '';

  if (suggestion && suggestion !== appliedSuggestion) {
    setAppliedSuggestion(suggestion);
    if (draft && draft !== suggestion.text) setProposal({ text: suggestion.text });
    else {
      setDraft(suggestion.text);
      setProposal(null);
    }
  }

  function propose(text, search, change) {
    if (search || (draft && draft !== text)) setProposal({ text, search, change });
    else {
      setDraft(text);
      setProposal(null);
      input.current?.focus();
    }
  }

  function clearConversation(revoked = false) {
    setProposal(null);
    setMessages([]);
    saveRecommendationMessages(memberId, [], revoked);
  }

  useEffect(() => {
    if (!memberId || !isVisible) return;
    const controller = new AbortController();
    connectionCheck.current = controller;
    fetch('/api/recommendation/connection', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]) })
      .then(async response => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (data.connected) confirmRecommendationGrant(memberId);
        else {
          request.current?.abort();
          request.current = null;
          setPending(false);
          setTypingAnswer('');
          setMessages([]);
          saveRecommendationMessages(memberId, [], true);
        }
        setConnection(data.connected ? 'connected' : 'disconnected');
      }).catch(() => {
        if (!controller.signal.aborted) setConnection('unavailable');
      });
    return () => controller.abort();
  }, [memberId, isVisible, connectionAttempt]);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    // Restore the account's conversation once this viewer is mounted in the browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMessages(loadRecommendationMessages(memberId));
    if (!memberId) return;
    return watchChat(memberId, 'recommendations', 'restore', () => {
      request.current?.abort();
      request.current = null;
      setPending(false);
      setTypingAnswer('');
      setProposal(null);
      setMessages(loadRecommendationMessages(memberId));
    });
  }, [memberId]);
  useLayoutEffect(() => {
    if (isVisible && followsLatest.current && transcript.current?.clientHeight) {
      const history = transcript.current;
      const latest = history.lastElementChild;
      history.scrollTop = !messages.length ? 0 : !pending && latest?.offsetHeight > history.clientHeight
        ? history.scrollTop + latest.getBoundingClientRect().top - history.getBoundingClientRect().top
        : history.scrollHeight;
    }
  }, [messages, pending, typingAnswer, isVisible, canRecommend]);

  async function send(text, search, change) {
    const question = text.trim();
    if (!canRecommend || !question || request.current || connectionBusy || quotaExhausted) return;
    const controller = new AbortController();
    request.current = controller;
    followsLatest.current = true;
    setFeedback(null);
    setPending(true);
    const userMessage = { role: 'user', text: question };
    setMessages([...messages, userMessage]);
    if (!search) setDraft('');
    const typing = createChatTyping(setTypingAnswer, controller.signal);
    try {
      const seen = [...new Set([...(messages.at(-1)?.seen ?? []),
        ...messages.flatMap(message => message.problems?.map(item => item.id) ?? [])])].slice(-1500);
      const history = messages.slice(-8).map(message => ({
        role: message.role,
        problemIds: message.problems?.map(item => item.id),
        text: message.problems?.length ? `${message.text}\n추천 목록: ${message.problems.map(
          item => `${item.id}번 ${item.title} (${item.tier})`).join(', ')}` : message.text,
      }));
      const response = await fetch('/api/recommendation', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
          question, history, seen, search, change, excludeSolved,
        }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]),
      });
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) {
        if (data.code === 'DAILY_LIMIT') dailyUsage.markExhausted(data.quota);
        throw Object.assign(new Error(data.error), { code: data.code });
      }
      const updated = [...messages, userMessage, {
        role: 'assistant', text: data.text, problems: data.problems, notice: data.notice,
        search: data.search, scope: data.scope, basis: data.basis, seen,
      }].slice(-40);
      await typing.finish(data.text);
      if (controller.signal.aborted) return;
      saveRecommendationMessages(memberId, updated);
      setMessages(updated);
    } catch (failure) {
      if (!controller.signal.aborted) {
        setMessages(current => current.slice(0, -1));
        if (!search) setDraft(current => current || question);
        if (failure.code === 'SOLVES_REQUIRED') {
          connectionCheck.current?.abort();
          clearConversation(true);
          setConnection('disconnected');
          setFeedback({ error: '풀이 기록 재연결 필요', detail: failure.message });
        } else if (failure.code !== 'DAILY_LIMIT') {
          setFeedback(failure.name === 'TimeoutError'
            ? { error: '추천 시간 초과', detail: '다시 시도해 주세요.' }
            : { error: '추천 실패', detail: failure.message });
        }
      }
    } finally {
      typing.stop();
      if (!controller.signal.aborted) {
        request.current = null;
        setTypingAnswer('');
        setPending(false);
        dailyUsage.refresh();
      }
    }
  }

  async function disconnect() {
    setConnectionBusy(true);
    setFeedback(null);
    try {
      const response = await fetch('/api/recommendation/connection', { method: 'DELETE', signal: AbortSignal.timeout(12000) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      connectionCheck.current?.abort();
      setConnection('disconnected');
      clearConversation(true);
      setFeedback({
        status: '풀이 기록 연결 해제',
        detail: data.revocationPending ? 'solved.ac 설정에서 앱 권한도 해제할 수 있어요.' : undefined,
      });
    } catch (failure) {
      setFeedback({ error: '풀이 기록 연결 해제 실패', detail: failure.message });
    } finally {
      setConnectionBusy(false);
    }
  }

  return (
    <section className="chat-workspace" aria-label="옜다추천 AI">
      <header>
        <strong>옜다추천 AI</strong>
        <div className="chat-header-actions">
          <ChatHeaderStatus status={feedbackStatus || waitingStatus || connectionStatus} error={feedback?.error || connectionError}
            detail={feedback?.detail} loading={Boolean(waitingStatus) && !feedbackStatus} />
          {canRecommend && <>
            <ConfirmChatButton className="chat-header-icon" label="풀이 기록 연결 해제"
              confirmLabel="풀이 기록 연결 해제 확인" disabled={connectionBusy || pending} onConfirm={disconnect}>
              <LuUnlink aria-hidden="true" />
            </ConfirmChatButton>
            <NewChatButton disabled={pending || connectionBusy || (!messages.length && !draft.trim())} onConfirm={() => {
              clearConversation();
              setDraft('');
              setFeedback({ status: '새 대화 시작' });
              input.current?.focus();
            }} />
          </>}
        </div>
      </header>
      <ChatbotTranscript trailColor="green">
        <div className="chat-history" ref={transcript} role="log" aria-label="추천 대화" onScroll={event => {
          const { clientHeight, scrollHeight, scrollTop } = event.currentTarget;
          if (clientHeight) followsLatest.current = scrollHeight - clientHeight - scrollTop <= 40;
        }}>
          {(!canRecommend || !messages.length) && <div className="chat-welcome">
            <h2>다음에 풀 백준 문제를 찾아보세요</h2>
            <p>내 티어에 맞는 문제, 더 연습하고 싶은 알고리즘, 지금 푸는 문제와 비슷한 문제를 추천해요.</p>
            {canRecommend && <div className="chat-prompt-examples">
              {examples.map(question => <button type="button" key={question} disabled={pending || connectionBusy || quotaExhausted} onClick={() => {
                propose(question);
              }}>{question}</button>)}
            </div>}
            {!account && <>
              <p>로그인할 때 풀이 기록 조회를 허용하면 바로 맞춤 추천을 받을 수 있어요.</p>
              <SolvedAcLogin available={loginAvailable} returnToRecommendation />
            </>}
            {account && connection === 'unavailable' && <div className="recommendation-connection">
              <button type="button" onClick={() => {
                setFeedback(null);
                setConnection('checking');
                setConnectionAttempt(attempt => attempt + 1);
              }}>다시 확인</button>
            </div>}
            {account && connection === 'disconnected' && <div className="recommendation-connection">
              <p>아직 풀이 기록을 연결하지 않았거나 권한이 만료됐어요. 현재 계정으로 연결해 주세요.</p>
              <a className="solved-ac-login" href="/api/auth/solved-ac?purpose=solves">풀이 기록 연결</a>
            </div>}
          </div>}
          {canRecommend && messages.map((message, index) => <article className="chat-message" data-role={message.role} key={index}>
            {message.role === 'assistant' && <strong>옜다추천 AI</strong>}
            <div>{message.text}</div>
            {message.role === 'assistant' && <RecommendationCards message={message}
              onLoadProblem={onLoadProblem} isLoadingProblem={isLoadingProblem}
              onSearch={index === messages.length - 1 || (pending && index === messages.length - 2) ? propose : null}
              disabled={pending || quotaExhausted || connectionBusy} />}
          </article>)}
          {canRecommend && pending && typingAnswer && (
            <article className="chat-message" data-role="assistant" aria-busy="true">
              <strong>옜다추천 AI</strong>
              <div>{typingAnswer}</div>
            </article>
          )}
        </div>
      </ChatbotTranscript>
      {canRecommend && <form className="chat-compose chat-resizable-compose" onSubmit={event => {
        event.preventDefault();
        if (!proposal) void send(draft);
      }}>
        {proposal && <div className={styles.proposal} role="group" aria-label="추천 요청 확인">
          <p>{proposal.search ? '이 조건으로 검색할까요?' : '작성 중인 질문을 바꿀까요?'}</p>
          <p>{proposal.text}</p>
          <button type="button" onClick={() => { setProposal(null); input.current?.focus(); }}>취소</button>
          <button type="button" disabled={pending || connectionBusy || quotaExhausted} onClick={() => {
            if (proposal.search) void send(proposal.text, proposal.search, proposal.change);
            else setDraft(proposal.text);
            setProposal(null);
            input.current?.focus();
          }}>{proposal.search ? '검색 보내기' : '질문 교체'}</button>
        </div>}
        <ChatPromptResizer textareaRef={input} textareaId={questionId} />
        <div className="chat-compose-options">
          <div className="chat-compose-checks">
            <label>
              <input type="checkbox" checked={excludeSolved} onChange={event => setExcludeSolved(event.target.checked)} />
              푼 문제 제외
            </label>
          </div>
        </div>
        <div>
          <textarea id={questionId} ref={input} aria-label="추천 질문" placeholder="원하는 문제나 연습 목표를 말해 주세요"
            maxLength={500} value={draft} onChange={event => {
              setDraft(event.target.value);
              setFeedback(current => current?.status ? null : current);
            }}
            onKeyDown={handleChatInputKeyDown} />
          <button type="submit" disabled={Boolean(proposal) || !draft.trim() || pending || connectionBusy || quotaExhausted}>보내기</button>
        </div>
      </form>}
    </section>
  );
}
