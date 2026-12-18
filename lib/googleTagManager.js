import { isDocument, siteOrigin } from './publicSite.js';

const scriptId = 'ks-google-tag-manager';
const active = new WeakMap();
const knownReferrers = new Set(['https://www.google.com', 'https://www.google.co.kr',
  'https://search.naver.com', 'https://m.search.naver.com', 'https://www.bing.com']);
const events = new Set(['public_page_view', 'editor_start', 'problem_loaded', 'first_run', 'sign_up', 'login']);
const validPage = path => path === '/' || (typeof path === 'string' && isDocument(path));

function safeReferrer(value) {
  try {
    const { origin } = new URL(value);
    return knownReferrers.has(origin) ? origin : '';
  } catch {
    return '';
  }
}

export function loadGoogleTagManager(containerId, configuredOrigin, browser = window) {
  const { document, location } = browser;
  if (!/^GTM-[A-Z0-9]+$/.test(containerId) || configuredOrigin !== siteOrigin
    || ![siteOrigin, 'https://ks-code-editor.com'].includes(location.origin)
    || !validPage(location.pathname) || document.getElementById(scriptId)) return;

  const dataLayer = browser.dataLayer ??= [];
  function gtag() { dataLayer.push(arguments); }
  gtag('set', {
    page_location: siteOrigin + location.pathname,
    page_referrer: safeReferrer(document.referrer),
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
  dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });

  const script = document.createElement('script');
  script.id = scriptId;
  script.async = true;
  script.referrerPolicy = 'origin';
  script.src = `https://www.googletagmanager.com/gtm.js?id=${containerId}`;
  document.head.append(script);
  active.set(browser, location.pathname);
}

// One funnel per tab. Never include user-controlled URLs, input, code or account fields.
export function trackConversion(event, browser = globalThis.window) {
  const path = active.get(browser);
  if (!path || !events.has(event) || (path === '/') === (event === 'public_page_view')) return;
  try {
    const storage = browser.sessionStorage;
    const prefix = 'ksc:funnel:v1:';
    const key = prefix + event + (path === '/' ? '' : path);
    if (storage.getItem(key)) return;
    let landing = storage.getItem(prefix + 'landing');
    if (!validPage(landing)) {
      landing = path;
      storage.setItem(prefix + 'landing', landing);
    }
    storage.setItem(key, '1');
    browser.dataLayer.push({ event, landing_page: landing, page_path: path });
  } catch {
    // Storage restrictions or a blocked tag must never interrupt editor actions.
  }
}

export function startMeasurement(config, user, authEvent, browser = window) {
  if (!config || (user !== null && user?.isAdmin !== false)) return;
  loadGoogleTagManager(config.containerId, config.siteOrigin, browser);
  if (browser.location.pathname !== '/') return trackConversion('public_page_view', browser);
  trackConversion('editor_start', browser);
  if (user && (authEvent === 'sign_up' || authEvent === 'login')) trackConversion(authEvent, browser);
}
