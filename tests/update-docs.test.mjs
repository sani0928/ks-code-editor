import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { listUpdates, updateResponse } from '../lib/updateDocs.js';
import { generateStaticParams } from '../app/api/updates/[...slug]/route.js';

async function fixture(t) {
  const cwd = await mkdtemp(path.join(tmpdir(), 'ks-updates-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  t.mock.method(process, 'cwd', () => cwd);
  const root = path.join(cwd, 'update_docs');
  await mkdir(root);
  for (const name of ['2.9', '2.10.1', '2.10', 'draft']) {
    await mkdir(path.join(root, name));
    await writeFile(path.join(root, name, '2026-12-18.md'), '# ' + name + '\n본문');
  }
  return root;
}

test('2.1 includes its disclosure, sections, captions and all nine static PNG responses', async () => {
  const { article } = await (await updateResponse(['2.1'])).json();
  assert.equal(article.title, '이번 주 목표까지 딱 한 문제, 뭘 풀까?');
  assert.equal(article.date, '2026-12-18');
  assert.match(article.blocks.find(item => item.type === 'note').text, /가상 계정.*예시 AI 응답/);
  assert.equal(article.blocks.filter(item => item.type === 'heading').length, 5);
  const images = article.blocks.filter(item => item.type === 'image');
  assert.equal(new Set(images.map(image => image.src)).size, 9);
  const paths = (await generateStaticParams()).map(({ slug }) => slug.join('/'));
  assert.ok(paths.includes('latest') && paths.includes('2.1'));
  for (const { src, caption, width, height } of images) {
    assert.ok(caption && width > 0 && height > 0);
    assert.ok(paths.includes('2.1/' + src));
    const response = await updateResponse(['2.1', ...src.split('/')]);
    assert.equal(response.headers.get('Content-Type'), 'image/png');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), await readFile(path.join('update_docs/2.1', src)));
  }
});

test('discovers numeric versions, loads only selected content and ignores drafts', async t => {
  await fixture(t);
  const { versions, article } = await (await updateResponse(['latest'])).json();
  assert.deepEqual(versions.map(entry => entry.version), ['2.10.1', '2.10', '2.9']);
  assert.equal(article.title, '2.10.1');
  assert.equal((await (await updateResponse(['2.9'])).json()).article.title, '2.9');
});

test('publishes only image names from the selected article', async t => {
  const root = await fixture(t);
  await writeFile(path.join(root, '2.9', 'extra.png'), 'unlisted');
  for (const slug of [['draft'], ['2.9', 'extra.png'], ['2.9', '2026-12-18.md'], ['2.9', '..', 'extra.png']]) {
    assert.equal((await updateResponse(slug)).status, 404);
  }
  const article = path.join(root, '2.9', '2026-12-18.md');
  for (const name of ['../extra.png', 'C:\\folder\\extra.png', 'https://example.org/image.png', 'test.svg']) {
    await writeFile(article, '# 제목\n![설명](' + name + ')');
    await assert.rejects(updateResponse(['2.9']), /이미지 경로/);
  }
  await writeFile(path.join(root, '2.9', '2026-12-19.md'), '# 두 번째');
  await assert.rejects(listUpdates(), /한 개/);
});
