import test from 'node:test';
import assert from 'node:assert/strict';
import { publicPaths, verificationTags } from '../lib/publicSite.js';
import { generateStaticParams, GET } from '../app/screens/[...slug]/route.js';
import { listUpdates } from '../lib/updateDocs.js';

test('sitemap includes published versions automatically and excludes private endpoints', async () => {
  const versions = await listUpdates();
  const paths = publicPaths(versions);
  assert.equal(paths.length, 10 + versions.length);
  assert.ok(paths.includes('/updates'));
  assert.ok(paths.includes('/updates/2.1'));
  assert.equal(new Set(paths).size, paths.length);
  assert.ok(!paths.some(path => path.includes('/api/') || path.includes('/admin')));
  assert.ok(publicPaths([{ version: '2.10' }]).includes('/updates/2.10'));
  assert.deepEqual(verificationTags({ GOOGLE_SITE_VERIFICATION: '  ' }), {});
  assert.deepEqual(verificationTags({ GOOGLE_SITE_VERIFICATION: ' abc ', NAVER_SITE_VERIFICATION: 'def' }),
    { google: 'abc', other: { 'naver-site-verification': 'def' } });
});

test('public screenshot route serves only article PNGs outside the robots API exclusion', async () => {
  const paths = await generateStaticParams();
  assert.equal(paths.filter(({ slug }) => slug[0] === '2.1').length, 9);
  for (const params of paths) {
    const response = await GET(null, { params });
    assert.equal(response.headers.get('content-type'), 'image/png');
  }
  for (const slug of [['2.1'], ['2.1', 'unknown.png'], ['2.1', '..', 'secret.png']]) {
    assert.equal((await GET(null, { params: { slug } })).status, 404);
  }
});
