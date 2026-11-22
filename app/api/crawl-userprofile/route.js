import { escapeHtml, convertTierLevel, getTierColor } from '../../../lib/utils.js';
import { fetchSolvedAc, getBojProblemNumber, getSolvedAcTags } from '../../../lib/solvedAc.js';
import { getSessionUser, privateHeaders, updateMemberTier } from '../../../lib/memberAuth.js';
import { practiceTags, tagProgress } from '../../../lib/problemRecommendations.js';

async function optionalData(path, signal) {
  try {
    const response = await fetchSolvedAc(path, signal);
    return response?.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

function activityHtml(activity, dates) {
  if (!Array.isArray(activity?.days)) return '';
  const byDay = new Map(activity.days.map(day => [day.day, day.solvedCount]));
  return `<h2>최근 30일 풀이 활동</h2>
  <ul class="activity-days">${dates.map(date => {
    const count = byDay.get(date) ?? 0;
    if (!Number.isSafeInteger(count) || count < 0) return '';
    const label = `${date} · ${count}문제 해결`;
    return `<li data-active="${count > 0}" title="${label}" aria-label="${label}">${date.slice(-2)}</li>`;
  }).join('')}</ul>`;
}

function recentSolvesHtml(feed) {
  const solved = new Map();
  for (const event of Array.isArray(feed?.events) ? feed.events : []) {
    const id = event?.type === 'solved' && getBojProblemNumber(event.problem);
    if (!id || solved.has(id)) continue;
    const titles = Array.isArray(event.problem.titles) ? event.problem.titles : [];
    const title = titles.find(item => item?.language === 'ko')?.title ?? titles[0]?.title;
    solved.set(id, typeof title === 'string' ? title : '문제 보기');
    if (solved.size === 5) break;
  }
  if (!solved.size) return '';
  return `<h2>최근 해결한 문제</h2><ul>${[...solved].map(([id, title]) =>
    `<li><a href="https://www.acmicpc.net/problem/${id}">${id}번 · ${escapeHtml(title)}</a></li>`).join('')}</ul>`;
}

export async function GET(request) {
  let member;
  try {
    member = await getSessionUser(request);
  } catch {
    return Response.json({ error: '로그인 상태를 확인하지 못했습니다.' }, { status: 503, headers: privateHeaders });
  }
  if (!member) {
    return Response.json({ error: 'solved.ac로 로그인해 주세요.' }, { status: 401, headers: privateHeaders });
  }
  try {
    const response = await fetchSolvedAc(`users/${encodeURIComponent(member.handle)}?lang=ko`, request.signal);
    if (!response) {
      return Response.json({ error: '프로필을 불러올 수 없습니다. 잠시 후 다시 시도해 주세요.' }, { status: 503, headers: privateHeaders });
    }
    if (!response.ok) {
      const notFound = response.status === 404;
      return Response.json({
        error: notFound ? 'solved.ac 프로필을 찾지 못했습니다.' : 'solved.ac 프로필 조회에 실패했습니다.',
      }, { status: notFound ? 404 : 502, headers: privateHeaders });
    }
    const userData = await response.json();
    if (String(userData?.id) !== member.solved_ac_id
      || typeof userData?.handle !== 'string' || userData.handle.toLowerCase() !== member.handle.toLowerCase()) {
      return Response.json({ error: 'solved.ac 프로필을 확인하지 못했습니다. 다시 로그인해 주세요.' }, { status: 502, headers: privateHeaders });
    }

    // 날짜 포맷팅
    function formatDate(dateString) {
      if (!dateString) return '-';
      const date = new Date(dateString);
      return date.toLocaleDateString('ko-KR', { 
        year: 'numeric', 
        month: 'long', 
        day: 'numeric' 
      });
    }

    // 숫자 포맷팅
    function formatNumber(num) {
      if (!Number.isFinite(num)) return '-';
      return num.toLocaleString('ko-KR');
    }

    const level = userData.tier === null ? 0 : userData.tier;
    const tierNumber = Number.isInteger(level) && level >= 0 && level <= 31 ? level : null;
    if (tierNumber !== member.tier) await updateMemberTier(member, tierNumber);
    const tier = convertTierLevel(tierNumber);
    const tierColor = getTierColor(tier);
    const userPath = `users/${encodeURIComponent(member.handle)}`;
    // KST day boundaries are stable year-round.
    const today = Date.now() + 9 * 60 * 60 * 1000;
    const dates = Array.from({ length: 30 }, (_, i) => new Date(today - (29 - i) * 86400000).toISOString().slice(0, 10));
    const activityQuery = new URLSearchParams({ from: dates[0], to: dates.at(-1) });
    const [activity, feed, catalog] = await Promise.all([
      optionalData(`${userPath}/activity/days?${activityQuery}`, request.signal),
      optionalData(`${userPath}/activity/feed?limit=25`, request.signal),
      getSolvedAcTags(),
    ]);
    const practice = practiceTags(tagProgress(userData), catalog).slice(0, 3);

    // profile.html 내용 생성
    const profileHtml = `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(userData.handle)} - 프로필</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      line-height: 1.6;
      max-width: 1200px;
      margin: 0 auto;
      padding: 20px;
      background-color: var(--color-bg-main, #1e1e1e);
      color: var(--color-text-primary, #cccccc);
    }
    h1 {
      border-bottom: 2px solid var(--color-border-default, #3e3e42);
      padding-bottom: 10px;
      margin-bottom: 20px;
    }
    h2 {
      color: var(--color-button-secondary-bg, #2d8474);
      margin-top: 30px;
      border-bottom: 1px solid var(--color-border-default, #3e3e42);
      padding-bottom: 5px;
    }
    .tier {
      display: inline-block;
      color: var(--color-text-button, #ffffff);
      padding: 6px 16px;
      border-radius: 4px;
      font-size: 16px;
      margin-bottom: 20px;
      font-weight: 600;
    }
    .bio {
      color: var(--color-text-secondary, #858585);
      font-size: 14px;
      margin-top: 10px;
      margin-bottom: 20px;
      line-height: 1.5;
    }
    .profile-info {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 15px;
      margin: 20px 0;
    }
    .info-item {
      background-color: var(--color-bg-sidebar, #252526);
      padding: 15px;
      border-radius: 5px;
      border: 1px solid var(--color-border-default, #3e3e42);
    }
    .info-label {
      color: var(--color-text-secondary, #858585);
      font-size: 12px;
      text-transform: uppercase;
      margin-bottom: 5px;
    }
    .info-value {
      color: var(--color-text-primary, #cccccc);
      font-size: 16px;
      font-weight: 600;
    }
    .rating-details {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 15px;
      margin: 20px auto;
      max-width: 800px;
    }
    .rating-item {
      background-color: var(--color-bg-sidebar, #252526);
      padding: 15px;
      border-radius: 5px;
      border: 1px solid var(--color-border-default, #3e3e42);
      text-align: center;
    }
    .rating-label {
      color: var(--color-text-secondary, #858585);
      font-size: 12px;
      margin-bottom: 8px;
    }
    .rating-value {
      color: var(--color-text-primary, #cccccc);
      font-size: 20px;
      font-weight: 600;
    }
    a {
      color: inherit;
      text-decoration: none;
    }
    a:hover {
      text-decoration: underline;
    }
    .activity-days {
      padding: 0;
      list-style: none;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(2rem, 1fr));
      gap: .3rem;
    }
    .activity-days li {
      border: 1px solid var(--color-border-default, #3e3e42);
      border-radius: .2rem;
      text-align: center;
      font-size: .75rem;
    }
    .activity-days li[data-active="true"] {
      background-color: var(--color-button-secondary-bg, #2d8474);
      color: var(--color-text-button, #fff);
    }
  </style>
</head>
<body>
  <h1 style="color: ${tierColor};"><a href="https://solved.ac/profile/${encodeURIComponent(userData.handle)}" target="_blank" rel="noopener noreferrer">${escapeHtml(userData.handle)}</a></h1>
  ${tier ? `<div class="tier" style="background-color: ${tierColor};">${escapeHtml(tier)}</div>` : ''}
  <div class="bio">${typeof userData.bio === 'string' && userData.bio.trim() ? escapeHtml(userData.bio) : '자기소개가 없습니다.'}</div>
  
  <div class="profile-info">
    <div class="info-item">
      <div class="info-label">전체 레이팅</div>
      <div class="info-value">${formatNumber(userData.rating)}</div>
    </div>
    <div class="info-item">
      <div class="info-label">전체 순위</div>
      <div class="info-value">${formatNumber(userData.rank)}위</div>
    </div>
    <div class="info-item">
      <div class="info-label">Class</div>
      <div class="info-value">${formatNumber(userData.class)}</div>
    </div>
    <div class="info-item">
      <div class="info-label">해결한 문제 수</div>
      <div class="info-value">${formatNumber(userData.solvedCount)}개</div>
    </div>
    <div class="info-item">
      <div class="info-label">최대 연속 해결 일수</div>
      <div class="info-value">${formatNumber(userData.maxStreak)}일</div>
    </div>
    <div class="info-item">
      <div class="info-label">가입일</div>
      <div class="info-value">${formatDate(userData.joinedAt)}</div>
    </div>
  </div>

  <h2>전체 레이팅 세부 정보</h2>
  <div class="rating-details">
    <div class="rating-item">
      <div class="rating-label">문제 해결</div>
      <div class="rating-value">${formatNumber(userData.ratingByProblemsSum)}</div>
    </div>
    <div class="rating-item">
      <div class="rating-label">클래스</div>
      <div class="rating-value">${formatNumber(userData.ratingByClass)}</div>
    </div>
    <div class="rating-item">
      <div class="rating-label">해결한 문제 수</div>
      <div class="rating-value">${formatNumber(userData.ratingBySolvedCount)}</div>
    </div>
    <div class="rating-item">
      <div class="rating-label">투표 수</div>
      <div class="rating-value">${formatNumber(userData.ratingByVoteCount)}</div>
    </div>
  </div>
  ${activityHtml(activity, dates)}
  ${recentSolvesHtml(feed)}
  ${practice.length ? `<h2>풀이 기록이 적은 알고리즘</h2><ul>${practice.map(tag =>
    `<li>${escapeHtml(catalog.get(tag.key) ?? tag.key)} · ${formatNumber(tag.solved)}문제 해결</li>`).join('')}</ul>` : ''}
</body>
</html>`;

    return Response.json({
      success: true,
      profileHtml: profileHtml,
      profileInfo: {
        handle: userData.handle,
        joinedAt: userData.joinedAt,
        rank: userData.rank,
        solvedCount: userData.solvedCount,
        maxStreak: userData.maxStreak,
        class: userData.class,
        tier,
        tierNumber,
        rating: userData.rating,
        ratingByProblemsSum: userData.ratingByProblemsSum,
        ratingByClass: userData.ratingByClass,
        ratingBySolvedCount: userData.ratingBySolvedCount,
        ratingByVoteCount: userData.ratingByVoteCount
      }
    }, { headers: privateHeaders });

  } catch (error) {
    console.error('Solved.ac profile lookup failed', error.name);
    return Response.json(
      { error: 'solved.ac에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.' },
      { status: 502, headers: privateHeaders }
    );
  }
}

