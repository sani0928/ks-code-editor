'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { convertTierLevel } from '../../lib/utils';

const number = new Intl.NumberFormat('ko-KR');
const date = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Seoul' });
const aiNames = { chatbot: '옜다정답', recommendation: '옜다추천', evaluation: 'AI 코드 평가' };

function usageByPeriod(usage) {
  return [usage?.today, usage?.last30Days, usage?.total].map(value => number.format(value ?? 0)).join(' / ');
}

function MemberRow({ member, onSave }) {
  const [limit, setLimit] = useState(String(member.dailyLimit));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const dailyLimit = Number(limit);

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setNotice('');
    try {
      const response = await fetch('/api/admin/members', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: member.id, dailyLimit }),
        signal: AbortSignal.timeout(12000),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      onSave(member.id, data.dailyLimit);
      setNotice('저장했습니다.');
    } catch (error) {
      setNotice(error.message || '한도를 저장하지 못했습니다.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <tr>
      <th scope="row"><strong>@{member.handle}</strong>
        <small>ID {member.id} · {member.tier == null ? '티어 미확인' : convertTierLevel(member.tier) ?? 'Unrated'}
          {member.isAdmin && ' · 관리자'}</small></th>
      <td>{date.format(new Date(member.lastLoginAt))}</td>
      <td>
        <strong className="admin-numeric">{number.format(member.tokens30d)}</strong>
        <details className="admin-member-details">
          <summary>사용 내역</summary>
          <dl>
            {Object.entries(aiNames).map(([feature, name]) => (
              <div key={feature}>
                <dt>{name} · 오늘 / 30일 / 누적</dt>
                <dd>
                  요청 {usageByPeriod(member.aiRequests[feature])}회<br />
                  토큰 {usageByPeriod(member.aiTokens[feature])}<br />
                  30일 입력 / 출력 {number.format(member.aiTokens[feature]?.input30d ?? 0)} / {number.format(member.aiTokens[feature]?.output30d ?? 0)}
                </dd>
              </div>
            ))}
            <div><dt>원격 실행 오늘 / 누적</dt><dd>{number.format(member.remoteToday)} / {number.format(member.remoteTotal)}회</dd></div>
            <div><dt>가입</dt><dd>{date.format(new Date(member.createdAt))}</dd></div>
          </dl>
        </details>
      </td>
      <td>
        <form onSubmit={save}>
          <input type="number" min="0" max="2147483647" step="1" required value={limit}
            aria-label={`${member.handle} AI 공용 일일 한도`} onChange={event => setLimit(event.target.value)} />
          <button type="submit" disabled={saving || !limit || dailyLimit === member.dailyLimit}>
            {saving ? '저장 중…' : '저장'}
          </button>
        </form>
        {notice && <small role="status">{notice}</small>}
      </td>
    </tr>
  );
}

export default function AdminPage() {
  const [query, setQuery] = useState({ search: '', page: 1 });
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const params = new URLSearchParams(query);
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
        const response = await fetch(`/api/admin/members?${params}`, { signal });
        const result = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) throw new Error(result.error);
        setData(result);
      } catch (failure) {
        if (!controller.signal.aborted) {
          setData(null);
          setError(failure.message || '대시보드를 불러오지 못했습니다.');
        }
      }
    }
    load();
    return () => controller.abort();
  }, [query]);

  function show(next) {
    setError('');
    setData(null);
    setQuery(next);
  }

  function updateLimit(id, dailyLimit) {
    setData(current => current && ({
      ...current, members: current.members.map(member => member.id === id ? { ...member, dailyLimit } : member),
    }));
  }

  return (
    <main className="admin-dashboard">
      <header><div><Link href="/">KS Code Editor</Link><h1>관리자 대시보드</h1></div>
        <button type="button" onClick={() => show({ ...query })}>새로고침</button>
      </header>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p role="status">회원과 사용량을 불러오는 중…</p>}
      {data && <>
        <section className="admin-usage" aria-labelledby="usage-heading">
          <div className="admin-section-heading">
            <h2 id="usage-heading">AI별 사용량</h2>
            <small>{data.totals.date} KST</small>
          </div>
          <div className="admin-table-wrap">
            <table>
              <thead><tr>
                <th scope="col">AI</th>
                <th scope="col">요청 횟수 · 오늘 / 30일 / 누적</th>
                <th scope="col">토큰 · 오늘 / 30일 / 누적</th>
              </tr></thead>
              <tbody>{Object.entries(aiNames).map(([feature, name]) => (
                <tr key={feature}>
                  <th scope="row">{name}</th>
                  <td>{usageByPeriod(data.totals.aiRequests[feature])}</td>
                  <td>{usageByPeriod(data.tokens.byFeature[feature])}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <details className="admin-models">
            <summary>모델별 내역 · 최근 30일</summary>
            <div className="admin-table-wrap">
              <table>
                <thead><tr>{['AI', '모델', '입력 토큰', '캐시된 입력', '출력 토큰', '집계된 요청'].map(label => (
                  <th scope="col" key={label}>{label}</th>
                ))}</tr></thead>
                <tbody>{data.tokens.models.map(model => (
                  <tr key={`${model.feature}:${model.model}`}>
                    <th scope="row">{aiNames[model.feature]}</th>
                    <td>{model.model}</td>
                    <td>{number.format(model.input)}</td><td>{number.format(model.cached)}</td>
                    <td>{number.format(model.output)}</td><td>{number.format(model.requests)}</td>
                  </tr>
                ))}</tbody>
              </table>
              {data.tokens.models.length === 0 && <p>이 기간에 기록된 토큰이 없습니다.</p>}
            </div>
          </details>
          <p className="admin-usage-note">OpenAI가 반환한 사용량 기준. 캐시된 입력은 입력 토큰에 포함됩니다.</p>
          <dl className="admin-activity">
            <div><dt>전체 회원</dt><dd>{number.format(data.totals.members)}명</dd></div>
            <div><dt>원격 실행 오늘 / 누적</dt><dd>{number.format(data.totals.remote_today)} / {number.format(data.totals.remote_total)}회</dd></div>
          </dl>
        </section>
        <section aria-labelledby="members-heading">
          <div className="admin-member-heading"><h2 id="members-heading">회원</h2>
            <form onSubmit={event => { event.preventDefault(); show({ search: search.trim(), page: 1 }); }}>
              <input type="search" maxLength={64} aria-label="회원 검색" placeholder="아이디 또는 회원 ID"
                value={search} onChange={event => setSearch(event.target.value)} />
              <button type="submit">검색</button>
            </form>
          </div>
          <div className="admin-table-wrap">
            <table>
              <thead><tr>{['회원', '최근 로그인', '최근 30일 토큰', 'AI 공용 일일 한도'].map(label => (
                <th scope="col" key={label}>{label}</th>
              ))}</tr></thead>
              <tbody>{data.members.map(member => <MemberRow key={member.id} member={member} onSave={updateLimit} />)}</tbody>
            </table>
            {data.members.length === 0 && <p>검색 결과가 없습니다.</p>}
          </div>
          <nav aria-label="회원 페이지">
            <button type="button" disabled={data.page <= 1} onClick={() => show({ ...query, page: data.page - 1 })}>이전</button>
            <span>{data.page} / {Math.max(1, Math.ceil(data.matches / data.pageSize))}</span>
            <button type="button" disabled={data.page * data.pageSize >= data.matches} onClick={() => show({ ...query, page: data.page + 1 })}>다음</button>
          </nav>
        </section>
      </>}
    </main>
  );
}
