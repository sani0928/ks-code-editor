import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { getDb } from './db.js';
import { isLiveHost } from './publicSite.js';
import { getSolvesAccess, grantValues } from './solvesGrant.js';

const callbackPath = '/api/auth/solved-ac/callback';
const oauthLifetime = 10 * 60;
const sessionLifetime = 30 * 24 * 60 * 60;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;

export function getAuthConfig() {
  const { DATABASE_URL, SOLVED_AC_CLIENT_ID, SOLVED_AC_CLIENT_SECRET, SOLVED_AC_REDIRECT_URI } = process.env;
  if (!DATABASE_URL || !SOLVED_AC_CLIENT_ID || !SOLVED_AC_CLIENT_SECRET || !SOLVED_AC_REDIRECT_URI) return null;
  let redirect;
  try {
    redirect = new URL(SOLVED_AC_REDIRECT_URI);
  } catch {
    return null;
  }
  const secure = redirect.protocol === 'https:';
  const isLocal = redirect.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(redirect.hostname);
  if ((!secure && !isLocal) || redirect.pathname !== callbackPath || redirect.username || redirect.password
    || SOLVED_AC_REDIRECT_URI.includes('?') || SOLVED_AC_REDIRECT_URI.includes('#')) return null;
  const prefix = secure ? '__Host-' : '';
  return {
    clientId: SOLVED_AC_CLIENT_ID,
    clientSecret: SOLVED_AC_CLIENT_SECRET,
    redirectUri: SOLVED_AC_REDIRECT_URI,
    origin: redirect.origin,
    secure,
    flowCookie: `${prefix}ksc-oauth`,
    sessionCookie: `${prefix}ksc-session`,
  };
}

function readCookie(request, name) {
  const cookie = request.headers.get('cookie')?.split(';').find(part => part.trimStart().startsWith(`${name}=`));
  return cookie?.trim().slice(name.length + 1) ?? '';
}

function makeCookie(config, name, value, lifetime) {
  return `${name}=${value}; Max-Age=${lifetime}; Path=/; HttpOnly; SameSite=Lax${config.secure ? '; Secure' : ''}`;
}

function randomToken() {
  return randomBytes(32).toString('base64url');
}

function sha256(value, encoding) {
  return createHash('sha256').update(value).digest(encoding);
}

function signFlow(config, flow) {
  return createHmac('sha256', config.clientSecret).update(`ks-code-editor:oauth:${flow}`).digest('base64url');
}

function equalTokens(first, second) {
  return tokenPattern.test(first) && tokenPattern.test(second)
    && timingSafeEqual(Buffer.from(first), Buffer.from(second));
}

export function beginOAuth(config, { memberId = null, recommendation = false } = {}) {
  const state = randomToken();
  const verifier = randomToken();
  const purpose = memberId ?? (recommendation ? 'recommendation' : 'combined');
  const flow = `${state}.${verifier}.${Date.now() + oauthLifetime * 1000}.${purpose}`;
  const authorize = new URL('https://solved.ac/oauth/authorize');
  authorize.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: 'profile solves offline.access',
    state,
    code_challenge: sha256(verifier, 'base64url'),
    code_challenge_method: 'S256',
  });
  return {
    authorize,
    cookie: makeCookie(config, config.flowCookie, `${flow}.${signFlow(config, flow)}`, oauthLifetime),
  };
}

export function verifyOAuth(request, config, state) {
  const [expected, verifier, expiration, purpose, signature, extra] = readCookie(request, config.flowCookie).split('.');
  if (extra !== undefined || !equalTokens(expected, state) || !tokenPattern.test(verifier)
    || !/^\d{13}$/.test(expiration) || Number(expiration) <= Date.now()
    || !/^(combined|recommendation|[1-9]\d*)$/.test(purpose)) return null;
  if (!equalTokens(signature, signFlow(config, `${expected}.${verifier}.${expiration}.${purpose}`))) return null;
  const memberId = /^\d/.test(purpose) ? purpose : null;
  return { verifier, memberId, recommendation: purpose === 'recommendation' || Boolean(memberId) };
}

export function clearOAuth(config) {
  return makeCookie(config, config.flowCookie, '', 0);
}

// A delayed renewal or logout response must never overwrite a newer login's
// cookie. Prefer the latest login, including when an old response arrives last.
function sessionCookies(request, config) {
  const cookies = [];
  for (const part of request.headers.get('cookie')?.split(';') ?? []) {
    const [name, token] = part.trim().split('=');
    if (!name.startsWith(config.sessionCookie) || !tokenPattern.test(token)) continue;
    const suffix = name.slice(config.sessionCookie.length);
    const issued = /^-(\d{13})-[a-f0-9]{16}$/.exec(suffix)?.[1];
    if (suffix && !issued) continue;
    cookies.push({ name, token, issued: Number(issued ?? 0), hash: sha256(token, 'hex') });
  }
  return cookies.sort((a, b) => a.name < b.name ? 1 : a.name > b.name ? -1 : 0);
}

export function isSolvedAcIdentity(user) {
  const handle = user?.handle;
  return Number.isSafeInteger(user?.id) && user.id > 0
    && typeof handle === 'string' && handle.length > 0 && handle.length <= 64
    && handle === handle.trim() && handle !== '.' && handle !== '..';
}

// The result is short-lived, HttpOnly and bound to the login that created it.
// A query string or a stale callback cannot turn a restored session into a sign-up.
function authReceipt(config, token, event, expires) {
  return createHmac('sha256', config.clientSecret)
    .update(`ksc-auth-result:${token}:${event}:${expires}`).digest('base64url');
}

function receiptName(config) {
  return config.secure ? '__Host-ksc-auth-result' : 'ksc-auth-result';
}

export function consumeAuthReceipt(request, config, member, headers) {
  if (!config || request.headers.get('x-editor-boot') !== '1') return;
  const name = receiptName(config);
  const value = readCookie(request, name);
  if (!value) return;
  headers.append('Set-Cookie', makeCookie(config, name, '', 0));
  const [event, expires, signature] = value.split('.');
  const token = sessionCookies(request, config)[0]?.token;
  if (!member || member.is_admin || !token || !['sign_up', 'login'].includes(event)
      || !/^\d{13}$/.test(expires) || Number(expires) <= Date.now()) return;
  if (equalTokens(signature, authReceipt(config, token, event, expires))) return event;
}

export async function createMemberSession(request, config, user, tokens, includeReceipt = false) {
  const grant = grantValues(String(user.id), config, tokens);
  if (!grant) return null;
  const token = randomToken();
  const previous = sessionCookies(request, config);
  const save = () => getDb().query(`
    WITH old_sessions AS (
      DELETE FROM member_sessions WHERE expires_at <= now() OR token_hash = ANY($5::text[])
        OR (solved_ac_id=$1 AND NOT EXISTS (SELECT 1 FROM solved_ac_solves_grants WHERE solved_ac_id=$1
          AND (access_expires_at>now() OR refresh_expires_at>now())))
      RETURNING 1
    ), created AS (
      INSERT INTO members (solved_ac_id, handle, last_seen_at)
      SELECT $1, $2, now() FROM (SELECT count(*) FROM old_sessions) AS cleanup
      ON CONFLICT (solved_ac_id) DO NOTHING
      RETURNING solved_ac_id
    ), existing AS (
      UPDATE members SET handle = $2, last_login_at = now(), last_seen_at = GREATEST(last_seen_at, now())
      WHERE solved_ac_id = $1 AND NOT EXISTS (SELECT FROM created)
      RETURNING solved_ac_id
    ), authorized AS (
      INSERT INTO solved_ac_solves_grants (solved_ac_id,access_token,access_expires_at,refresh_token,refresh_expires_at)
      SELECT solved_ac_id,$6,now()+$7::double precision * interval '1 second',$8,
        CASE WHEN $8::text IS NOT NULL THEN now()+interval '90 days' END
      FROM (SELECT * FROM created UNION ALL SELECT * FROM existing) AS member
      ON CONFLICT (solved_ac_id) DO UPDATE SET access_token=excluded.access_token,
        access_expires_at=excluded.access_expires_at, refresh_token=excluded.refresh_token,
        refresh_expires_at=excluded.refresh_expires_at
      RETURNING solved_ac_id
    )
    INSERT INTO member_sessions (token_hash, solved_ac_id, expires_at, last_activity_at)
    SELECT $3, solved_ac_id, now() + $4::integer * interval '1 second', now() FROM authorized
    RETURNING EXISTS (SELECT FROM created) AS registered
  `, [user.id, user.handle, sha256(token, 'hex'), sessionLifetime, previous.map(cookie => cookie.hash), ...grant.slice(1)]);
  // A concurrent first login may have committed outside this statement's snapshot.
  let result = await save();
  if (!result.rows.length) result = await save();
  if (!result.rows.length) throw new Error('Session was not created');
  const issued = Math.max(Date.now(), (previous[0]?.issued ?? 0) + 1);
  const name = `${config.sessionCookie}-${issued}-${randomBytes(8).toString('hex')}`;
  const cookies = [makeCookie(config, name, token, sessionLifetime),
    ...previous.map(cookie => makeCookie(config, cookie.name, '', 0))];
  if (!includeReceipt) return cookies;
  const event = result.rows[0].registered ? 'sign_up' : 'login';
  const expires = Date.now() + 120_000;
  const signature = authReceipt(config, token, event, expires);
  cookies.push(makeCookie(config, receiptName(config), `${event}.${expires}.${signature}`, 120));
  return cookies;
}

export async function getSessionUser(request, config = getAuthConfig()) {
  const hash = config && sessionCookies(request, config)[0]?.hash;
  if (!hash) return null;
  const { rows } = await getDb().query(`
    SELECT m.solved_ac_id, m.handle, m.tier, m.is_admin, s.expires_at, now() AS server_now,
      g.access_expires_at <= now() AS refresh_required
    FROM member_sessions s JOIN members m USING (solved_ac_id)
    JOIN solved_ac_solves_grants g USING (solved_ac_id)
    WHERE s.token_hash = $1 AND s.expires_at > now()
      AND (g.access_expires_at > now() OR g.refresh_expires_at > now())
  `, [hash]);
  if (rows[0]?.refresh_required && !await getSolvesAccess(rows[0].solved_ac_id, config, request.signal)) return null;
  return rows[0] ?? null;
}

export async function touchMemberSession(request, config, memberId) {
  const [cookie] = sessionCookies(request, config);
  if (!cookie) return null;
  // Lock the existing row before checking the deadline. A concurrent DELETE
  // wins over a waiting touch, and tabs sharing a cookie share the write limit.
  const { rows: [member] } = await getDb().query(`
    WITH locked AS MATERIALIZED (
      SELECT token_hash, solved_ac_id, expires_at, last_activity_at
      FROM member_sessions WHERE token_hash = $1 AND solved_ac_id = $2 FOR UPDATE
    ), active AS MATERIALIZED (
      SELECT *, clock_timestamp() AS seen FROM locked
    ), valid AS (
      SELECT * FROM active WHERE expires_at > seen AND EXISTS (
        SELECT 1 FROM solved_ac_solves_grants g WHERE g.solved_ac_id=active.solved_ac_id
          AND (g.access_expires_at > seen OR g.refresh_expires_at > seen))
    ), renewed AS (
      UPDATE member_sessions s SET last_activity_at = v.seen,
        expires_at = v.seen + $3::integer * interval '1 second'
      FROM valid v WHERE s.token_hash = v.token_hash
        AND (v.last_activity_at IS NULL OR v.last_activity_at <= v.seen - interval '5 minutes')
      RETURNING s.expires_at
    ), observed AS (
      UPDATE members m SET last_seen_at = v.seen FROM valid v
      WHERE m.solved_ac_id = v.solved_ac_id
        AND (m.last_seen_at IS NULL OR m.last_seen_at <= v.seen - interval '5 minutes')
    )
    SELECT m.solved_ac_id, m.handle, m.is_admin, v.seen AS server_now,
      EXISTS (SELECT 1 FROM solved_ac_solves_grants g WHERE g.solved_ac_id=v.solved_ac_id AND g.access_expires_at<=v.seen) AS refresh_required,
      COALESCE((SELECT expires_at FROM renewed), v.expires_at) AS expires_at
    FROM valid v JOIN members m USING (solved_ac_id)
  `, [cookie.hash, memberId, sessionLifetime]);
  if (!member || (member.refresh_required && !await getSolvesAccess(memberId, config, request.signal))) return null;
  // Also repair a cookie if the previous renewal response never reached the browser.
  const remaining = Math.ceil((member.expires_at - member.server_now) / 1000);
  return { member, cookie: makeCookie(config, cookie.name, cookie.token, remaining) };
}

export async function updateMemberTier(member, tier) {
  await getDb().query(`
    UPDATE members SET tier = $3
    WHERE solved_ac_id = $1 AND handle = $2 AND tier IS DISTINCT FROM $3
  `, [member.solved_ac_id, member.handle, tier]);
}

export async function deleteMemberSession(request, config, memberId) {
  const cookies = sessionCookies(request, config);
  if (cookies.length) {
    const result = await getDb().query(
      'DELETE FROM member_sessions WHERE token_hash = $1 AND solved_ac_id = $2', [cookies[0].hash, memberId],
    );
    if (!result.rowCount) return [];
  }
  return cookies.map(cookie => makeCookie(config, cookie.name, '', 0));
}

export const privateHeaders = { 'Cache-Control': 'no-store' };

// Railway terminates TLS. Trust only the two exact production hosts, never a forwarded origin.
export function editorOrigin(request, config) {
  if (!config) return null;
  const host = request?.headers.get('host') ?? (request && new URL(request.url).host);
  if (config.secure && isLiveHost(new URL(config.origin).host)) {
    return isLiveHost(host) ? 'https://' + host : null;
  }
  return config.origin;
}

export function isSameOrigin(request, config = getAuthConfig()) {
  const origin = editorOrigin(request, config);
  return Boolean(origin && request.headers.get('origin') === origin);
}

export function authRedirect(url, ...cookies) {
  const headers = new Headers({ ...privateHeaders, Location: url.href, 'Referrer-Policy': 'no-referrer' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 302, headers });
}
