import { getDb } from './db.js';
import { fetchSolvedAc, getBojProblemNumber } from './solvedAc.js';
import { checkedProblem } from './problemRecommendations.js';
import { readSolves } from './learningSolves.js';
import { invalidateSolvesGrant } from './solvesGrant.js';

const minute = 60000;
const valid = new Set(['solved', 'tried', 'partial', null]);

// A missing cache during a rolling deployment must never block the upstream lookup.
async function query(sql, args) {
  try { return (await getDb().query(sql, args)).rows; }
  catch (error) {
    console.warn('Solve cache unavailable', error.code ?? error.name);
    return [];
  }
}

export async function storeStatuses(memberId, access, entries, started) {
  if (!entries.length) return;
  // A missing status means lookup failure. Keep the previous value during cooldown.
  await query(`INSERT INTO member_problem_status AS old (solved_ac_id,problem_id,status,checked_at,retry_at)
    SELECT g.solved_ac_id, x.id, x.status, $4::timestamptz,
      CASE WHEN x.status IS NULL THEN now() + interval '1 minute' END
    FROM solved_ac_solves_grants g CROSS JOIN jsonb_to_recordset($3::jsonb) AS x(id text,status text)
    WHERE g.solved_ac_id=$1 AND g.access_token=$2
    ON CONFLICT (solved_ac_id,problem_id) DO UPDATE SET
      status=coalesce(excluded.status,old.status),
      checked_at=CASE WHEN excluded.status IS NULL THEN old.checked_at ELSE excluded.checked_at END,
      retry_at=excluded.retry_at
    WHERE old.checked_at <= excluded.checked_at`, [memberId, access.sealed, JSON.stringify(entries), new Date(started)]);
}

export async function cachedSolved(memberId) {
  const rows = await query(`SELECT problem_id FROM member_problem_status
    WHERE solved_ac_id=$1 AND status='solved' AND checked_at > now()-interval '24 hours'`, [memberId]);
  return new Set(rows.map(row => row.problem_id));
}

async function lookup(ids, token, signal) {
  const found = new Map();
  if (ids.length > 1) {
    const q = ids.map(id => 'id:' + id).join(' | ');
    const response = await fetchSolvedAc('problems?' + new URLSearchParams({ q }), signal, { accessToken: token }).catch(() => null);
    if (response?.status === 429) return found;
    if (response?.ok) {
      const data = await response.json().catch(() => null);
      for (const item of data?.problems ?? []) {
        const id = getBojProblemNumber(item);
        // Some search responses omit personal status. Verify those via the detail API.
        if (ids.includes(id) && item.userStatus && valid.has(item.userStatus)) found.set(id, item.userStatus);
      }
    }
  }
  const missing = ids.filter(id => !found.has(id));
  for (let i = 0; i < missing.length && !signal.aborted; i += 4) {
    await Promise.allSettled(missing.slice(i, i + 4).map(async id => {
      const item = await checkedProblem(id, token, signal);
      if (item?.revoked) found.set(id, 'revoked');
      else if (item) found.set(id, item.userStatus ?? 'none');
    }));
  }
  return found;
}

export async function solveStatuses(memberId, access, ids, signal, mode = 'auto') {
  const started = Date.now();
  const rows = await query(`SELECT problem_id,status,checked_at,retry_at FROM member_problem_status
    WHERE solved_ac_id=$1 AND problem_id=ANY($2::text[])`, [memberId, ids]);
  const statuses = {};
  const pending = new Set(ids);
  for (const row of rows) {
    const id = row.problem_id;
    if (row.status) statuses[id] = row.status;
    const ttl = row.status === 'solved' ? 1440 * minute : 5 * minute;
    if (mode !== 'force' && (Date.parse(row.retry_at) > started ||
      (row.status && Date.parse(row.checked_at) + ttl > started))) pending.delete(id);
  }
  const stale = [...pending];
  if (mode === 'cache') return { statuses, stale };
  const failed = [];
  for (let i = 0; i < stale.length && !signal.aborted; i += 8) {
    const batch = stale.slice(i, i + 8);
    const found = await lookup(batch, access.token, signal);
    if (signal.aborted) break;
    if ([...found.values()].includes('revoked')) {
      await invalidateSolvesGrant(memberId, access);
      return null;
    }
    for (const id of batch) {
      if (found.has(id)) statuses[id] = found.get(id);
      else failed.push(id);
    }
    await storeStatuses(memberId, access, batch.map(id => ({ id, status: found.get(id) })), started);
  }
  return { statuses, failed: signal.aborted ? stale : failed };
}

// Only dated feed events count toward goals. A problem lookup never supplies a solve date.
export async function solveFeed(member, signal, now, weekly, force, background = false) {
  const id = member.solved_ac_id;
  const [grant] = await query(`SELECT g.access_token,f.snapshot,f.checked_at FROM solved_ac_solves_grants g
    LEFT JOIN member_solve_feed f USING (solved_ac_id)
    WHERE g.solved_ac_id=$1 AND (g.access_expires_at > now() OR g.refresh_expires_at > now())`, [id]);
  if (!grant) return background ? { skipped: true } : readSolves(member, signal, now, weekly, weekly && member.tier > 0);
  const day = new Date(now + 9 * 3600000).toISOString().slice(0,10);
  const cached = grant.snapshot;
  const current = cached?.coverage.to === day;
  if (current && !force && now - Date.parse(grant.checked_at) < (cached.coverage.status === 'complete' ? 5 : 1) * minute) return cached;
  const withdrawn = [];
  const result = await readSolves(member, signal, now, true, true, withdrawn);
  if (signal.aborted) return result;
  await storeStatuses(id, { sealed: grant.access_token }, [
    ...result.solves.map(item => ({ id: item.problemId, status: 'solved' })),
    ...withdrawn.map(id => ({ id, status: 'none' })),
  ], now);
  if (result.coverage.status !== 'complete' && current) {
    const merged = new Map(cached.solves.map(item => [item.problemId, item]));
    for (const item of result.solves) {
      if (!item.tags.length) item.tags = merged.get(item.problemId)?.tags ?? [];
      merged.set(item.problemId, item);
    }
    for (const key of withdrawn) merged.delete(key);
    result.solves = [...merged.values()];
    result.coverage.status = 'partial';
    result.stale = true;
  }
  if (result.coverage.status !== 'unavailable') {
    await query(`INSERT INTO member_solve_feed AS old (solved_ac_id,snapshot,checked_at)
      SELECT solved_ac_id,$3::jsonb,$4 FROM solved_ac_solves_grants WHERE solved_ac_id=$1 AND access_token=$2
      ON CONFLICT (solved_ac_id) DO UPDATE SET snapshot=excluded.snapshot,checked_at=excluded.checked_at
      WHERE old.checked_at<=excluded.checked_at`, [id, grant.access_token, JSON.stringify(result), new Date(now)]);
  }
  return { ...result, shared: true };
}
