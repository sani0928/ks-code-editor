import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { getDb } from './db.js';

const callbackPath = '/api/auth/solved-ac/callback';
const oauthLifetime = 10 * 60;
const sessionLifetime = 7 * 24 * 60 * 60;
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
  const purpose = memberId ?? (recommendation ? 'recommendation' : 'login');
  const flow = `${state}.${verifier}.${Date.now() + oauthLifetime * 1000}.${purpose}`;
  const authorize = new URL('https://solved.ac/oauth/authorize');
  authorize.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: purpose === 'login' ? 'profile' : 'profile solves offline.access',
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
    || !/^(login|recommendation|[1-9]\d*)$/.test(purpose)) return null;
  if (!equalTokens(signature, signFlow(config, `${expected}.${verifier}.${expiration}.${purpose}`))) return null;
  return { verifier, memberId: /^\d/.test(purpose) ? purpose : null, recommendation: purpose !== 'login' };
}

export function clearOAuth(config) {
  return makeCookie(config, config.flowCookie, '', 0);
}

function sessionHash(request, config) {
  const token = readCookie(request, config.sessionCookie);
  return tokenPattern.test(token) ? sha256(token, 'hex') : null;
}

export function isSolvedAcIdentity(user) {
  const handle = user?.handle;
  return Number.isSafeInteger(user?.id) && user.id > 0
    && typeof handle === 'string' && handle.length > 0 && handle.length <= 64
    && handle === handle.trim() && handle !== '.' && handle !== '..';
}

export async function createMemberSession(request, config, user) {
  const token = randomToken();
  await getDb().query(`
    WITH member AS (
      INSERT INTO members (solved_ac_id, handle) VALUES ($1, $2)
      ON CONFLICT (solved_ac_id) DO UPDATE SET handle = EXCLUDED.handle, last_login_at = now()
      RETURNING solved_ac_id
    ), old_sessions AS (
      DELETE FROM member_sessions WHERE expires_at <= now() OR token_hash = $5
    )
    INSERT INTO member_sessions (token_hash, solved_ac_id, expires_at)
    SELECT $3, solved_ac_id, now() + $4::integer * interval '1 second' FROM member
  `, [user.id, user.handle, sha256(token, 'hex'), sessionLifetime, sessionHash(request, config)]);
  return makeCookie(config, config.sessionCookie, token, sessionLifetime);
}

export async function getSessionUser(request, config = getAuthConfig()) {
  const hash = config && sessionHash(request, config);
  if (!hash) return null;
  const { rows } = await getDb().query(`
    SELECT m.solved_ac_id, m.handle, m.tier, m.is_admin, s.expires_at
    FROM member_sessions s JOIN members m USING (solved_ac_id)
    WHERE s.token_hash = $1 AND s.expires_at > now()
  `, [hash]);
  return rows[0] ?? null;
}

export async function updateMemberTier(member, tier) {
  await getDb().query(`
    UPDATE members SET tier = $3
    WHERE solved_ac_id = $1 AND handle = $2 AND tier IS DISTINCT FROM $3
  `, [member.solved_ac_id, member.handle, tier]);
}

export async function deleteMemberSession(request, config) {
  const hash = sessionHash(request, config);
  if (hash) await getDb().query('DELETE FROM member_sessions WHERE token_hash = $1', [hash]);
  return makeCookie(config, config.sessionCookie, '', 0);
}

export const privateHeaders = { 'Cache-Control': 'no-store' };

export function isSameOrigin(request, config = getAuthConfig()) {
  return Boolean(config && request.headers.get('origin') === config.origin);
}

export function authRedirect(url, ...cookies) {
  const headers = new Headers({ ...privateHeaders, Location: url.href, 'Referrer-Policy': 'no-referrer' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 302, headers });
}
