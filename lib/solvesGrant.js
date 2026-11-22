import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { getDb } from './db.js';
import { fetchSolvedAc } from './solvedAc.js';

function encryptionKey(config) {
  return createHmac('sha256', config.clientSecret).update('ks-code-editor:solves-grants:v1').digest();
}

function seal(config, memberId, kind, token) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(config), iv);
  cipher.setAAD(Buffer.from(`${memberId}:${kind}`));
  const body = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

function unseal(config, memberId, kind, token) {
  const bytes = Buffer.from(token, 'base64url');
  const cipher = createDecipheriv('aes-256-gcm', encryptionKey(config), bytes.subarray(0, 12));
  cipher.setAAD(Buffer.from(`${memberId}:${kind}`));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8');
}

function grantValues(memberId, config, tokens) {
  if (typeof tokens.scope !== 'string' || !tokens.scope.split(/\s+/).includes('solves')
    || typeof tokens.access_token !== 'string' || !tokens.access_token
    || !Number.isFinite(tokens.expires_in) || tokens.expires_in <= 0 || tokens.expires_in > 86400) return null;
  const refresh = typeof tokens.refresh_token === 'string' && tokens.refresh_token ? tokens.refresh_token : null;
  return [memberId, seal(config, memberId, 'access', tokens.access_token), tokens.expires_in,
    refresh ? seal(config, memberId, 'refresh', refresh) : null];
}

async function writeGrant(db, values) {
  await db.query(`
    INSERT INTO solved_ac_solves_grants (solved_ac_id, access_token, access_expires_at, refresh_token, refresh_expires_at)
    VALUES ($1, $2, now() + $3::double precision * interval '1 second', $4, CASE WHEN $4::text IS NOT NULL THEN now() + interval '90 days' END)
    ON CONFLICT (solved_ac_id) DO UPDATE SET access_token = EXCLUDED.access_token,
      access_expires_at = EXCLUDED.access_expires_at, refresh_token = EXCLUDED.refresh_token,
      refresh_expires_at = EXCLUDED.refresh_expires_at
  `, values);
}

export async function saveSolvesGrant(memberId, config, tokens) {
  const values = grantValues(memberId, config, tokens);
  if (!values) return false;
  await writeGrant(getDb(), values);
  return true;
}

async function readGrant(db, memberId, forUpdate = false) {
  const { rows: [row] } = await db.query(`
    SELECT access_token, refresh_token, access_expires_at > now() + interval '15 seconds' AS access_valid,
      refresh_expires_at > now() AS refresh_valid
    FROM solved_ac_solves_grants WHERE solved_ac_id = $1
    ${forUpdate ? 'FOR UPDATE' : ''}
  `, [memberId]);
  return row;
}

export async function hasSolvesGrant(memberId) {
  const grant = await readGrant(getDb(), memberId);
  return Boolean(grant?.access_valid || grant?.refresh_valid);
}

export async function getSolvesAccess(memberId, config, signal) {
  const db = getDb();
  const grant = await readGrant(db, memberId);
  if (grant?.access_valid) return { token: unseal(config, memberId, 'access', grant.access_token), sealed: grant.access_token };
  if (!grant?.refresh_valid) return null;

  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const current = await readGrant(client, memberId, true);
    let access = null;
    if (current?.access_valid) {
      access = { token: unseal(config, memberId, 'access', current.access_token), sealed: current.access_token };
    } else if (current?.refresh_valid) {
      signal.throwIfAborted();
      // Rotation must finish even if the browser leaves after the request is sent.
      const response = await fetchSolvedAc('oauth/token', AbortSignal.timeout(4000), {
        form: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: unseal(config, memberId, 'refresh', current.refresh_token),
        }),
      });
      const tokens = await response?.json();
      if (response?.ok) {
        const values = grantValues(memberId, config, tokens);
        if (values) {
          await writeGrant(client, values);
          access = { token: tokens.access_token, sealed: values[1] };
        } else {
          await client.query('DELETE FROM solved_ac_solves_grants WHERE solved_ac_id = $1', [memberId]);
        }
      } else if (tokens?.error === 'invalid_grant') {
        await client.query('DELETE FROM solved_ac_solves_grants WHERE solved_ac_id = $1', [memberId]);
      } else {
        throw new Error('solved.ac token refresh failed');
      }
    }
    await client.query('COMMIT');
    return access;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function invalidateSolvesGrant(memberId, access) {
  await getDb().query(
    'DELETE FROM solved_ac_solves_grants WHERE solved_ac_id = $1 AND access_token = $2',
    [memberId, access.sealed],
  );
}

export async function disconnectSolvesGrant(memberId, config) {
  const { rows: [old] } = await getDb().query(`
    DELETE FROM solved_ac_solves_grants WHERE solved_ac_id = $1 RETURNING access_token, refresh_token
  `, [memberId]);
  if (!old) return;
  try {
    const token = old.refresh_token ? unseal(config, memberId, 'refresh', old.refresh_token)
      : unseal(config, memberId, 'access', old.access_token);
    const response = await fetchSolvedAc('oauth/revoke', AbortSignal.timeout(3500), { form: new URLSearchParams({ token }) });
    return response?.ok === true;
  } catch {
    return false;
  }
}
