import { createHmac, timingSafeEqual } from 'node:crypto';
import { getAuthConfig } from './memberAuth.js';
import { fitsWorkspaceFiles } from './workspaceSnapshot.js';

// Only the exact legacy snapshot previously stored for this account may
// cross the new-file limit after replacement. Revision checks still apply.
export function restoreProof(id, snapshot) {
  if (!snapshot || fitsWorkspaceFiles(snapshot)) return undefined;
  // Preserve proofs for pre-batch history, which had no empty test collection.
  const { testCases, ...legacy } = snapshot;
  return createHmac('sha256', getAuthConfig().clientSecret)
    .update(JSON.stringify(['ks-code-editor:workspace-restore:v1', id, Object.keys(testCases).length ? snapshot : legacy]))
    .digest('base64url');
}

export function matchesProof(expected, supplied) {
  return expected && typeof supplied === 'string' && /^[\w-]{43}$/.test(supplied)
    && timingSafeEqual(Buffer.from(expected), Buffer.from(supplied));
}
