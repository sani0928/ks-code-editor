'use client';

import Skeleton from '../UI/Skeleton.js';
import { useEffect, useId, useState } from 'react';
import { GoArrowDown, GoArrowUp, GoCheck, GoChevronLeft, GoChevronRight, GoSearch, GoSync, GoX } from 'react-icons/go';
import { convertTierLevel } from '../../lib/utils';
import { codeEvaluationModel } from '../../lib/codeEvaluation.js';
import AdminMonitoring from './AdminMonitoring';
import styles from './AdminMonitoring.module.css';

const number = new Intl.NumberFormat('ko-KR');
const date = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Seoul' });
const exactTime = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
const aiNames = { chatbot: '옜다힌트', recommendation: '옜다추천', evaluation: '옜다평가', counterexample: '옜다반례' };
const periods = { today: '오늘', week: '최근 7일', month: '최근 30일', all: '전체' };
const sorts = {
  lastLogin: '최근 로그인', lastSeen: '최근 접속', joined: '가입일', requests: 'AI 요청 횟수', tokens: 'AI 토큰',
  execution: '코드 실행 횟수', limit: '일일 AI 한도', tier: 'solved.ac 티어', handle: '아이디',
};

function totalOf(values) {
  return Object.values(values).reduce((total, value) => total + BigInt(value), 0n);
}

function UsageBar({ value, max, tone }) {
  const width = max > 0 ? Math.min(100, Number(value) / Number(max) * 100) : 0;
  return <span className="admin-usage-bar" data-tone={tone} aria-hidden="true">
    <span style={{ width: `${width}%` }} />
  </span>;
}

function FeatureUsage({ requests, tokens }) {
  const requestMax = Math.max(0, ...Object.values(requests).map(Number));
  const tokenMax = Math.max(0, ...Object.values(tokens).map(Number));
  return (
    <ul className="admin-feature-list">
      {Object.entries(aiNames).map(([feature, name]) => {
        const requestCount = requests[feature] ?? 0;
        const tokenCount = tokens[feature] ?? 0;
        return (
          <li key={feature}>
            <h3 className="admin-feature-name" data-tone={feature}>{name}</h3>
            <dl className="admin-feature-metrics">
              <div>
                <dt>요청</dt>
                <dd>{number.format(requestCount)}회<UsageBar value={requestCount} max={requestMax} tone={feature} /></dd>
              </div>
              <div>
                <dt>토큰</dt>
                <dd>{number.format(tokenCount)}<UsageBar value={tokenCount} max={tokenMax} tone={feature} /></dd>
              </div>
            </dl>
          </li>
        );
      })}
    </ul>
  );
}

function ModelUsage({ models, chatModel }) {
  const orderedModels = Object.keys(aiNames).flatMap(feature => {
    const rows = models.filter(model => model.feature === feature);
    if (rows.length) return rows;
    const model = feature === 'evaluation' || feature === 'counterexample' ? codeEvaluationModel : chatModel;
    return [{ feature, model: model || '모델 미설정', input: 0, cached: 0, output: 0, requests: 0 }];
  });
  return (
    <details className="admin-models">
      <summary>모델별 내역</summary>
      <ul className="admin-model-list">
        {orderedModels.map(model => (
          <li key={`${model.feature}:${model.model}`}>
            <small className="admin-feature-name" data-tone={model.feature}>{aiNames[model.feature]}</small>
            <h3>{model.model}</h3>
            <dl className="admin-feature-metrics">
              <div><dt>입력</dt><dd>{number.format(model.input)}</dd></div>
              <div><dt>캐시된 입력</dt><dd>{number.format(model.cached)}</dd></div>
              <div><dt>출력</dt><dd>{number.format(model.output)}</dd></div>
              <div><dt>집계된 요청</dt><dd>{number.format(model.requests)}회</dd></div>
            </dl>
          </li>
        ))}
      </ul>
      <p>캐시된 입력은 입력 토큰에 포함됩니다.</p>
    </details>
  );
}

function LastSeen({ member, asOf }) {
  const { lastSeenAt, lastSeenDate } = member;
  if (!lastSeenAt) return lastSeenDate ? <time dateTime={lastSeenDate}>{lastSeenDate}</time> : <small>미기록</small>;
  const minutes = Math.floor((Date.parse(asOf) - Date.parse(lastSeenAt)) / 60000);
  const relative = minutes < 1 ? '방금 전' : minutes < 60 ? `${minutes}분 전`
    : minutes < 1440 ? `${Math.floor(minutes / 60)}시간 전` : `${Math.floor(minutes / 1440)}일 전`;
  const time = exactTime.format(new Date(lastSeenAt));
  const exact = `${lastSeenDate} ${time} KST`;
  return (
    <details className="admin-last-seen">
      <summary title={exact} aria-label={`최근 접속 ${relative}, ${exact}`}>{relative}</summary>
      <small><time dateTime={lastSeenAt}>{lastSeenDate}<br />{time} KST</time></small>
    </details>
  );
}

function MemberRow({ member, asOf, onSave, onAccessDenied, requestMax, tokenMax }) {
  const [draft, setLimit] = useState(null);
  const limit = draft ?? String(member.dailyLimit);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const dailyLimit = Number(limit);
  const hasLimitChange = limit !== '' && dailyLimit !== member.dailyLimit;

  async function save(event) {
    event.preventDefault();
    if (saving || !hasLimitChange) return;
    setSaving(true);
    setNotice('');
    try {
      const response = await fetch('/api/admin/members', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: member.id, dailyLimit }),
        signal: AbortSignal.timeout(12000),
      });
      if (response.status === 401 || response.status === 403) {
        onAccessDenied(response.status);
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      onSave(member.id, data.dailyLimit);
      setLimit(null);
      setNotice('저장했습니다.');
    } catch (error) {
      setNotice(error.message || '한도를 저장하지 못했습니다.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <tr>
        <th scope="row">
          <div className="admin-member-identity">
            <button type="button" className="admin-row-toggle" aria-expanded={expanded} aria-controls={detailsId}
              aria-label={`@${member.handle} 기능별 내역`} title="기능별 내역" onClick={() => setExpanded(current => !current)}>
              <GoChevronRight aria-hidden="true" />
            </button>
            <div>
              <strong title={`@${member.handle}`}>@{member.handle}</strong>
              <small>ID {member.id} · {member.tier == null ? '티어 미확인' : convertTierLevel(member.tier) ?? 'Unrated'}
                {member.isAdmin && ' · 관리자'}</small>
            </div>
          </div>
        </th>
        <td><span className="admin-cell-label" aria-hidden="true">최근 접속</span><LastSeen member={member} asOf={asOf} /></td>
        <td><span className="admin-cell-label" aria-hidden="true">최근 로그인</span>{date.format(new Date(member.lastLoginAt))}
          <small>가입 {date.format(new Date(member.createdAt))}</small></td>
        <td className="admin-numeric">
          <span className="admin-cell-label" aria-hidden="true">AI 요청</span>
          <strong>{number.format(member.requestTotal)}회</strong>
          <UsageBar value={member.requestTotal} max={requestMax} tone="chatbot" />
        </td>
        <td className="admin-numeric">
          <span className="admin-cell-label" aria-hidden="true">AI 토큰</span>
          <strong>{number.format(member.tokenTotal)}</strong>
          <UsageBar value={member.tokenTotal} max={tokenMax} tone="evaluation" />
        </td>
        <td className="admin-numeric">
          <span className="admin-cell-label" aria-hidden="true">코드 실행</span>
          {number.format(member.executionTotal)}회
        </td>
        <td className="admin-limit-cell">
          <span className="admin-cell-label" aria-hidden="true">AI 일일 한도</span>
          <form className="admin-limit-form" onSubmit={save}>
            <input type="number" min="0" max="2147483647" step="1" required value={limit} disabled={saving}
              aria-label={`${member.handle} AI 공용 일일 한도`} onChange={event => { setLimit(event.target.value); setNotice(''); }} />
            {(hasLimitChange || saving) && (
              <button className="admin-icon-button" type="submit" disabled={saving}
                aria-label={`${member.handle} 일일 한도 ${saving ? '저장 중' : '저장'}`} title={saving ? '저장 중' : '저장'}>
                <GoCheck aria-hidden="true" />
              </button>
            )}
          </form>
          {notice && <small role="status">{notice}</small>}
        </td>
      </tr>
      <tr id={detailsId} className="admin-member-details" hidden={!expanded}>
        <td colSpan={7}>
          {expanded && (
            <div className="admin-member-breakdown">
              {Object.entries(aiNames).map(([feature, name]) => (
                <div key={feature}>
                  <h3 className="admin-feature-name" data-tone={feature}>{name}</h3>
                  <dl className="admin-feature-metrics">
                    <div><dt>요청</dt><dd>{number.format(member.aiRequests[feature] ?? 0)}회</dd></div>
                    <div><dt>입력</dt><dd>{number.format(member.aiTokens[feature]?.input ?? 0)}</dd></div>
                    <div><dt>출력</dt><dd>{number.format(member.aiTokens[feature]?.output ?? 0)}</dd></div>
                  </dl>
                </div>
              ))}
            </div>
          )}
        </td>
      </tr>
    </>
  );
}

export default function AdminDashboard({ onAccessDenied, onClose, themeMode, active = true }) {
  const titleId = useId();
  const [view, setView] = useState('members');

  return (
    <section className="admin-dashboard" data-theme={themeMode} aria-labelledby={titleId}>
      <header className="admin-header admin-navigation">
        <h1 id={titleId}>관리자 대시보드</h1>
        <div className={styles.views} role="group" aria-label="관리자 화면">
          <button type="button" aria-pressed={view === 'members'} onClick={() => setView('members')}>회원·사용량</button>
          <button type="button" aria-pressed={view === 'monitoring'} onClick={() => setView('monitoring')}>모니터링</button>
        </div>
        {onClose && <button type="button" className="admin-icon-button" aria-label="관리자 대시보드 닫기" onClick={onClose}>
          <GoX aria-hidden="true" />
        </button>}
      </header>
      <div className="admin-scroll" hidden={view !== 'members'}>
        <MemberUsage active={active && view === 'members'} mobile={Boolean(onClose)} onAccessDenied={onAccessDenied} />
      </div>
      {view === 'monitoring' && <div className="admin-scroll">
        <AdminMonitoring active={active} onAccessDenied={onAccessDenied} />
      </div>}
    </section>
  );
}

function MemberUsage({ active, mobile, onAccessDenied }) {
  const [query, setQuery] = useState({
    search: '', page: 1, period: 'today', role: 'all', activity: 'all', sort: 'lastSeen', direction: 'desc',
  });
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    async function load(automatic = false) {
      try {
        const params = new URLSearchParams(query);
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
        const response = await fetch(`/api/admin/members?${params}`, { signal });
        if (controller.signal.aborted) return;
        if (response.status === 401 || response.status === 403) {
          onAccessDenied(response.status);
          return;
        }
        const result = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) throw new Error(result.error);
        setError('');
        setData(result);
      } catch (failure) {
        if (!controller.signal.aborted) {
          if (!automatic) setData(null);
          setError(failure.message || '대시보드를 불러오지 못했습니다.');
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load(true);
    }, 60_000);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [active, onAccessDenied, query]);

  function show(next = {}) {
    setError('');
    setLoading(true);
    if (next.period && next.period !== query.period) setData(null);
    setQuery(current => ({ ...current, ...next }));
  }

  function updateLimit(id, dailyLimit) {
    if (query.sort === 'limit') {
      show();
      return;
    }
    setData(current => current && ({
      ...current, members: current.members.map(member => member.id === id ? { ...member, dailyLimit } : member),
    }));
  }

  const requestMax = Math.max(0, ...(data?.members ?? []).map(member => Number(member.requestTotal)));
  const tokenMax = Math.max(0, ...(data?.members ?? []).map(member => Number(member.tokenTotal)));
  const pageCount = Math.max(1, Math.ceil((data?.matches ?? 0) / (data?.pageSize ?? 25)));
  const periodRange = data && (!data.startDate ? `${data.endDate}까지`
    : data.startDate === data.endDate ? data.endDate : `${data.startDate} ~ ${data.endDate}`);
  const usage = data && <>
    <FeatureUsage requests={data.aiRequests} tokens={data.aiTokens} />
    <ModelUsage models={data.models} chatModel={data.chatModel} />
  </>;

  return (
    <>
      <div className="admin-header">
        <div className="admin-title">
          <strong>회원별 사용량 · {periods[query.period]}</strong>
          {periodRange && <small>{periodRange} · KST</small>}
        </div>
        <div className="admin-view-controls">
          <div className="admin-periods" role="group" aria-label="집계 기간">
            {Object.entries(periods).map(([period, label]) => (
              <button key={period} type="button" aria-pressed={query.period === period}
                onClick={() => query.period !== period && show({ period, page: 1 })}>{label}</button>
            ))}
          </div>
          <button className="admin-icon-button" type="button" aria-label={`회원 사용량 ${periods[query.period]} 새로고침`} title="회원 사용량 새로고침" onClick={() => show()}>
            <GoSync aria-hidden="true" />
          </button>
        </div>
      </div>
      {error && <p className="admin-message" role="alert">{error}</p>}
      {!data && loading && <Skeleton variant="report" label="회원과 사용량을 불러오는 중" />}
      {data && (
        <dl className="admin-summary" aria-label="전체 지표" aria-busy={loading}>
          <div><dt>회원 AI 요청</dt><dd>{number.format(totalOf(data.aiRequests))}<span>회</span></dd></div>
          <div><dt>AI 토큰</dt><dd>{number.format(totalOf(data.aiTokens))}</dd></div>
          <div title="회원과 비회원의 코드 실행 합계"><dt>코드 실행 · 비회원 포함</dt><dd>{number.format(data.executionTotal)}<span>회</span></dd></div>
          <div><dt>전체 회원</dt><dd>{number.format(data.memberCount)}<span>명</span></dd></div>
        </dl>
      )}
      <div className="admin-content">
        {data && (
          <section className="admin-usage" aria-label="회원 AI 사용량" aria-busy={loading}>
            {mobile ? <details>
              <summary>기능별·모델별 AI 사용량</summary>
              {usage}
            </details> : <>
              <h2>회원 AI 사용량 · {periods[query.period]}</h2>
              {usage}
            </>}
          </section>
        )}
        <section className="admin-members" aria-labelledby="members-heading">
          <div className="admin-member-heading">
            <h2 id="members-heading">회원</h2>
            <small role="status">{data && (loading ? <Skeleton variant="inline" label="갱신 중" /> : `${number.format(data.matches)}명`)}</small>
          </div>
          <div className="admin-member-controls">
            <form className="admin-search" role="search" aria-label="회원" onSubmit={event => {
              event.preventDefault();
              show({ search: search.trim(), page: 1 });
            }}>
              <input type="search" maxLength={64} aria-label="아이디 또는 회원 ID" placeholder="아이디 또는 회원 ID"
                value={search} onChange={event => setSearch(event.target.value)} />
              <button className="admin-icon-button" type="submit" aria-label="검색" title="검색"><GoSearch aria-hidden="true" /></button>
            </form>
            <div className="admin-filters">
              <select aria-label="회원 권한" value={query.role} onChange={event => show({ role: event.target.value, page: 1 })}>
                <option value="all">모든 권한</option><option value="admin">관리자</option><option value="member">일반 회원</option>
              </select>
              <select aria-label="사용 기록" value={query.activity} onChange={event => show({ activity: event.target.value, page: 1 })}>
                <option value="all">모든 활동</option><option value="active">사용 기록 있음</option><option value="idle">사용 기록 없음</option>
              </select>
              <select aria-label="정렬 기준" value={query.sort} onChange={event => show({
                sort: event.target.value, direction: event.target.value === 'handle' ? 'asc' : 'desc', page: 1,
              })}>{Object.entries(sorts).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
              <button className="admin-icon-button" type="button"
                aria-label={query.direction === 'asc' ? '내림차순으로 정렬' : '오름차순으로 정렬'}
                title={query.direction === 'asc' ? '오름차순' : '내림차순'}
                onClick={() => show({ direction: query.direction === 'asc' ? 'desc' : 'asc', page: 1 })}>
                {query.direction === 'asc' ? <GoArrowUp aria-hidden="true" /> : <GoArrowDown aria-hidden="true" />}
              </button>
            </div>
          </div>
          {data && (
            <>
              <div className="admin-table-wrap" role="region" aria-label="회원 목록" tabIndex={0} aria-busy={loading}>
                <table className="admin-member-table" aria-labelledby="members-heading">
                  <thead>
                    <tr>
                      <th scope="col">계정</th>
                      <th scope="col" aria-sort={query.sort === 'lastSeen'
                        ? query.direction === 'asc' ? 'ascending' : 'descending' : undefined}>최근 접속</th>
                      <th scope="col">최근 로그인</th>
                      <th scope="col" className="admin-numeric">AI 요청</th>
                      <th scope="col" className="admin-numeric">AI 토큰</th>
                      <th scope="col" className="admin-numeric">코드 실행</th>
                      <th scope="col" className="admin-limit-cell">AI 일일 한도</th>
                    </tr>
                  </thead>
                  <tbody>{data.members.map(member => (
                    <MemberRow key={member.id} member={member} asOf={data.asOf} onSave={updateLimit} onAccessDenied={onAccessDenied}
                      requestMax={requestMax} tokenMax={tokenMax} />
                  ))}</tbody>
                </table>
                {data.members.length === 0 && <p className="admin-empty">검색 결과가 없습니다.</p>}
              </div>
              <footer className="admin-member-footer">
                {data.members.length > 0 && <small>막대 기준은 현재 페이지의 최댓값입니다.</small>}
                {(pageCount > 1 || data.page > 1) && (
                  <nav aria-label="회원 페이지">
                    <button className="admin-icon-button" type="button" aria-label="이전 페이지" title="이전 페이지"
                      disabled={loading || data.page <= 1} onClick={() => show({ page: data.page - 1 })}>
                      <GoChevronLeft aria-hidden="true" />
                    </button>
                    <small>{pageCount}페이지 중 {data.page}페이지</small>
                    <button className="admin-icon-button" type="button" aria-label="다음 페이지" title="다음 페이지"
                      disabled={loading || data.page >= pageCount} onClick={() => show({ page: data.page + 1 })}>
                      <GoChevronRight aria-hidden="true" />
                    </button>
                  </nav>
                )}
              </footer>
            </>
          )}
        </section>
      </div>
    </>
  );
}
