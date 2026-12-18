import assert from 'node:assert/strict';
import test from 'node:test';
import { documentRedirect, isLiveHost, pageMetadata, siteOrigin } from '../lib/publicSite.js';

const live = { NODE_ENV: 'production' };
const apex = 'ks-code-editor.com';
const www = 'www.' + apex;

test('only safe document reads move to the fixed origin, preserving repeated parameters', () => {
  const redirect = (path, method = 'GET', host = apex) =>
    documentRedirect(host, method, new URL(path, siteOrigin), live);
  for (const path of ['/about?a=1&a=2', '/features/ai-hint?q=%ED%95%9C', '/guide', '/updates/2.1']) {
    assert.equal(redirect(path), siteOrigin + path);
    assert.equal(redirect(path, 'HEAD'), siteOrigin + path);
    assert.equal(redirect(path, 'POST'), null);
    assert.equal(redirect(path, 'GET', www), null);
  }
  for (const path of ['/', '/?auth=success', '/?recommendation=connected', '/api/auth/solved-ac/callback', '/api/workspace', '/features/missing']) {
    assert.equal(redirect(path), null);
  }
});

test('preview and local hosts stay excluded even with production assets', () => {
  assert.ok(isLiveHost(www, live));
  assert.ok(!isLiveHost(www, { NODE_ENV: 'development' }));
  assert.ok(!isLiveHost(www, { ...live, RAILWAY_ENVIRONMENT_NAME: 'develop' }));
  assert.ok(!isLiveHost(www, { ...live, VERCEL_ENV: 'preview' }));
  assert.ok(!isLiveHost('ks-develop.up.railway.app', live));
  assert.equal(pageMetadata('/', '제목', '설명').openGraph.url, siteOrigin + '/');
});

test('search and sharing titles lead with the same product name', () => {
  const metadata = pageMetadata('/guide', '시작 가이드', '설명');
  assert.equal(metadata.title, 'KS Code Editor | 시작 가이드');
  assert.equal(metadata.openGraph.title, metadata.title);
  assert.equal(metadata.twitter.title, metadata.title);
});
