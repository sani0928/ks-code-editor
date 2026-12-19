import { isDeepStrictEqual } from 'node:util';
import { getDb } from '../../../lib/db.js';
import { getSessionUser, isSameOrigin, privateHeaders } from '../../../lib/memberAuth.js';
import { readJson } from '../../../lib/requestJson.js';
import { learningVersion, normalizeLearningWrite } from '../../../lib/learning.js';
import { syncWeekly } from '../../../lib/petRewards.js';
import { solveFeed } from '../../../lib/solveCache.js';
import { isCurriculum, reopenLastWeek } from '../../../lib/curriculum.js';

const reply = (payload, status = 200) => Response.json(payload, { status, headers: privateHeaders });
const signIn = () => reply({ error: 'solved.ac로 다시 로그인해 주세요.' }, 401);
const conflict = () => reply({ error: '다른 탭에서 기록이 바뀌었습니다. 내 변경을 내려받고 최신 기록을 확인해 주세요.' }, 409);

export async function GET(request) {
  try {
    const member = await getSessionUser(request);
    if (!member) return signIn();
    const memberId = member.solved_ac_id;
    const params = new URL(request.url).searchParams;
    if (params.get('source') === 'solved') {
      const weekly = params.get('week') === '1';
      const now = Date.now();
      const external = await solveFeed(member, request.signal, now, weekly, params.get('refresh') === '1', params.get('background') === '1');
      if (weekly && member.tier > 0 && !external.stale) {
        try { await syncWeekly(getDb(), memberId, external, now); }
        catch (error) { console.warn('Pet goal sync unavailable', error.name); }
      }
      return reply({ memberId, ...external });
    }
    const [documents, events] = await Promise.all([
      getDb().query('SELECT document_key, revision, content FROM learning_documents WHERE solved_ac_id = $1', [memberId]),
      getDb().query('SELECT activity FROM learning_activities WHERE solved_ac_id = $1', [memberId]),
    ]);
    const revisions = {};
    const reviews = [];
    let plan = null;
    let planHistory;
    for (const { document_key: key, revision, content } of documents.rows) {
      revisions[key] = revision;
      if (key === 'plan') ({ history: planHistory, ...plan } = content);
      else reviews.push(content);
    }
    const activities = events.rows.map(row => row.activity).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    return reply({ memberId, version: learningVersion, revisions, reviews, plan, planHistory, activities });
  } catch {
    return reply({ error: '학습 기록을 불러오지 못했습니다.' }, 503);
  }
}

async function writeDocument(memberId, { key, kind, value, revision, planAction }) {
  const db = getDb();
  const [current] = (await db.query(
    'SELECT revision, content FROM learning_documents WHERE solved_ac_id = $1 AND document_key = $2',
    [memberId, key],
  )).rows;
  // Only the server appends history. Save it atomically with the new plan and revision.
  const { history = [], ...previous } = current?.content ?? {};
  const planHistory = kind === 'plan' ? history : undefined;
  if (current && isDeepStrictEqual(kind === 'plan' ? previous : current.content, value)) {
    return { revision: current.revision, planHistory };
  }
  if ((current?.revision ?? 0) !== revision) return null;
  if (planAction && !current) return null;
  if (current && kind === 'plan') {
    if (!isCurriculum(previous) || !Array.isArray(history)) return null;
    if (planAction === 'undo') {
      if (!isDeepStrictEqual(reopenLastWeek(previous), value)) return null;
    } else if (planAction === 'restart') {
      if (!previous.weeks.every(week => week.done) || value.weeks.some(week => week.done)
        || !value.weeks.some(week => week.tasks.length)) return null;
      history.unshift(previous);
    } else if (previous.weeks.some((week, index) =>
      week.done && !isDeepStrictEqual(week, value.weeks[index]))) return null;
  }
  if (current && kind === 'review') {
    const previous = current.content;
    if (previous.id !== value.id || !isDeepStrictEqual(previous.attempts, value.attempts.slice(0, previous.attempts.length))) return null;
  }
  const params = [memberId, key, JSON.stringify(planHistory?.length ? { ...value, history } : value)];
  const result = revision === 0 ? await db.query(`
    INSERT INTO learning_documents (solved_ac_id, document_key, content)
    VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING revision
  `, params) : await db.query(`
    UPDATE learning_documents SET content = $3, revision = revision + 1
    WHERE solved_ac_id = $1 AND document_key = $2 AND revision = $4 RETURNING revision
  `, [...params, revision]);
  return result.rows.length ? { revision: result.rows[0].revision, planHistory } : null;
}

export async function PUT(request) {
  if (!isSameOrigin(request)) return reply({ error: '요청 출처를 확인할 수 없습니다.' }, 403);
  try {
    const member = await getSessionUser(request);
    if (!member) return signIn();
    const memberId = member.solved_ac_id;
    const { value, status } = await readJson(request, 5_000_000);
    if (status) return reply({ error: status === 413 ? '저장 용량을 초과했습니다.' : '요청을 읽을 수 없습니다.' }, status);
    if (value?.memberId !== memberId) return reply({ error: '로그인 계정이 변경되었습니다.' }, 403);
    const write = normalizeLearningWrite(value);
    if (write?.kind === 'plan' && !isCurriculum(write.value)) return reply({ error: '계획 형식과 버전을 확인해 주세요.' }, 400);
    if (!write) return reply({ error: '학습 기록의 형식과 버전을 확인해 주세요.' }, 400);
    if (write.kind === 'activity') {
      await getDb().query(`
        INSERT INTO learning_activities (solved_ac_id, event_id, activity)
        VALUES ($1, $2, $3) ON CONFLICT DO NOTHING
      `, [memberId, write.value.id, JSON.stringify(write.value)]);
      return reply({ memberId });
    }
    const saved = await writeDocument(memberId, write);
    return saved ? reply({ memberId, ...saved, value: write.value }) : conflict();
  } catch {
    return reply({ error: '학습 기록을 저장하지 못했습니다.' }, 503);
  }
}
