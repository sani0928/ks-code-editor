import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadGoogleTagManager, startMeasurement, trackConversion } from '../lib/googleTagManager.js';

const origin = 'https://www.ks-code-editor.com';
const containerId = 'GTM-TEST123';

function makeBrowser(href) {
  const scripts = [];
  return {
    location: new URL(href),
    dataLayer: [{ existing: true }],
    scripts,
    document: {
      referrer: 'https://search.example/path?private=123#fragment',
      getElementById: id => scripts.find(script => script.id === id),
      createElement: type => ({ type }),
      head: { append: script => scripts.push(script) },
    },
  };
}

test('Google Tag Manager loads once and drops arbitrary campaign, referrer and OAuth values', () => {
  const browser = makeBrowser(`${origin}/?auth=success&code=private&utm_source=blog&utm_medium=referral&utm_campaign=%ED%85%8C%EC%8A%A4%ED%8A%B8&email=private#fragment`);
  loadGoogleTagManager(containerId, origin, browser);
  loadGoogleTagManager(containerId, origin, browser);

  assert.equal(browser.scripts.length, 1);
  assert.equal(browser.scripts[0].src, `https://www.googletagmanager.com/gtm.js?id=${containerId}`);
  assert.equal(browser.scripts[0].referrerPolicy, 'origin');
  assert.equal(browser.dataLayer.length, 3);
  assert.deepEqual(Array.from(browser.dataLayer[1]), ['set', {
    page_location: origin + '/',
    page_referrer: '',
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  }]);
  assert.equal(browser.dataLayer[2].event, 'gtm.js');

  const rootDomain = makeBrowser('https://ks-code-editor.com/');
  loadGoogleTagManager(containerId, origin, rootDomain);
  assert.equal(rootDomain.scripts.length, 1);
  assert.equal(Array.from(rootDomain.dataLayer[1])[1].page_location, origin + '/');
});

test('Google Tag Manager ignores admin, development hosts, and non-container IDs', () => {
  for (const [id, href] of [
    [containerId, `${origin}/admin`],
    [containerId, 'https://ks-develop.up.railway.app/'],
    ['', origin],
    ['G-TEST123', origin],
  ]) {
    const browser = makeBrowser(href);
    loadGoogleTagManager(id, origin, browser);
    assert.equal(browser.scripts.length, 0);
    assert.equal(browser.dataLayer.length, 1);
  }
});

const config = { containerId, siteOrigin: origin };

test('one anonymous tab funnel survives reloads, multiple test cases and login redirects', () => {
  const storage = new Map();
  const emitted = [];
  function visit(path, user, result) {
    const browser = makeBrowser(origin + path);
    browser.sessionStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) };
    browser.document.referrer = 'https://www.google.com/search?q=private';
    startMeasurement(config, user, result, browser);
    startMeasurement(config, user, result, browser);
    if (browser.location.pathname === '/') {
      for (const event of ['problem_loaded', 'first_run', 'first_run', 'private']) trackConversion(event, browser);
    }
    assert.doesNotMatch(JSON.stringify(browser.dataLayer), /private|fixture|auth=|account/);
    assert.equal(browser.dataLayer[1][1].page_referrer, 'https://www.google.com');
    emitted.push(...browser.dataLayer.filter(item => item.landing_page));
  }
  visit('/guide?q=private', null);
  visit('/guide', null);
  visit('/?auth=success', null, 'sign_up');
  visit('/', { id: 'private', handle: 'fixture', isAdmin: false }, 'sign_up');
  visit('/', { isAdmin: false }, 'login');
  assert.deepEqual(emitted.map(item => item.event), ['public_page_view', 'editor_start', 'problem_loaded', 'first_run', 'sign_up', 'login']);
  assert.ok(emitted.every(item => item.landing_page === '/guide'));
});

test('admin, unknown, disabled and unavailable storage never emit funnel events', () => {
  for (const user of [{ isAdmin: true }, {}, undefined]) {
    const browser = makeBrowser(origin + '/guide');
    startMeasurement(config, user, 'login', browser);
    trackConversion('first_run', browser);
    assert.equal(browser.scripts.length, 0);
    assert.equal(browser.dataLayer.length, 1);
  }
  const browser = makeBrowser(origin + '/');
  startMeasurement(null, null, null, browser);
  assert.equal(browser.scripts.length, 0);
  startMeasurement(config, null, null, browser);
  assert.ok(!browser.dataLayer.some(item => item.landing_page));
});
