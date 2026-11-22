'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { convertTierLevel } from '../../lib/utils';

const number = new Intl.NumberFormat('ko-KR');
const date = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Seoul' });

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
      <td><strong>@{member.handle}</strong>{member.isAdmin && <small>관리자</small>}</td>
      <td>{member.id}</td>
      <td>{member.tier == null ? '—' : convertTierLevel(member.tier) ?? 'Unrated'}</td>
      <td>{date.format(new Date(member.createdAt))}</td>
      <td>{date.format(new Date(member.lastLoginAt))}</td>
      <td>{number.format(member.chatbotToday)} / {number.format(member.remoteToday)}</td>
      <td>{number.format(member.chatbotTotal)} / {number.format(member.remoteTotal)}</td>
      <td>
        <form onSubmit={save}>
          <input type="number" min="0" max="2147483647" step="1" required value={limit}
            aria-label={`${member.handle} 챗봇 일일 한도`} onChange={event => setLimit(event.target.value)} />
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
        <section aria-label="사용량 요약">
          <dl className="admin-summary">
            <div><dt>전체 회원</dt><dd>{number.format(data.totals.members)}명</dd></div>
            <div><dt>챗봇 누적</dt><dd>{number.format(data.totals.chatbot_total)}회</dd></div>
            <div><dt>원격 실행 누적</dt><dd>{number.format(data.totals.remote_total)}회</dd></div>
            <div><dt>오늘 챗봇 / 원격 실행</dt><dd>{number.format(data.totals.chatbot_today)} / {number.format(data.totals.remote_today)}</dd>
              <small>{data.totals.date} 한국 시간</small>
            </div>
          </dl>
        </section>
        <section aria-labelledby="members-heading">
          <div className="admin-member-heading"><div><h2 id="members-heading">회원</h2>
            <p>한도가 0인 회원은 챗봇을 사용할 수 없습니다. 원격 실행은 사용량만 집계합니다.</p></div>
            <form onSubmit={event => { event.preventDefault(); show({ search: search.trim(), page: 1 }); }}>
              <input type="search" maxLength={64} aria-label="회원 검색" placeholder="아이디 또는 회원 ID"
                value={search} onChange={event => setSearch(event.target.value)} />
              <button type="submit">검색</button>
            </form>
          </div>
          <div className="admin-table-wrap">
            <table>
              <thead><tr>{['아이디', '회원 ID', '티어', '가입', '최근 로그인', '오늘 챗봇 / 원격', '누적 챗봇 / 원격', '챗봇 일일 한도'].map(label => (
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
