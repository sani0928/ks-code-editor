import assert from 'node:assert/strict';
import test from 'node:test';
import { featureNames, isDocument } from '../lib/publicSite.js';
import { guides, screenshotPath } from '../lib/featureGuides.js';
import { updateResponse } from '../lib/updateDocs.js';

test('every guide uses a published screenshot with correct dimensions and distinct copy', async () => {
  const { article } = await (await updateResponse(['2.1'])).json();
  const pages = Object.values(guides);
  assert.deepEqual(Object.keys(guides), ['about', ...Object.keys(featureNames)]);
  for (const field of ['title', 'lead', 'heading', 'action']) {
    assert.equal(new Set(pages.map(page => page[field])).size, 7);
  }
  for (const [slug, guide] of Object.entries(guides)) {
    assert.ok(isDocument(slug === 'about' ? '/about' : '/features/' + slug));
    const image = article.blocks.find(block => block.src === guide.screenshot);
    assert.deepEqual(guide.size, [image.width, image.height]);
    assert.equal(screenshotPath(guide), '/screens/2.1/' + image.src);
    assert.equal(guide.steps.length, 3);
    assert.ok(guide.condition && guide.caption && guide.example.length === 2);
  }
});
