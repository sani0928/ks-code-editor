const scriptId = 'ks-google-tag-manager';
const campaignParameters = ['utm_source', 'utm_medium', 'utm_campaign'];

export function loadGoogleTagManager(containerId, siteOrigin, browser = window) {
  const { document, location } = browser;
  const isSiteOrigin = location.origin === siteOrigin
    || (siteOrigin === 'https://www.ks-code-editor.com' && location.origin === 'https://ks-code-editor.com');
  if (!/^GTM-[A-Z0-9]+$/.test(containerId) || location.protocol !== 'https:'
    || !isSiteOrigin || location.pathname !== '/' || document.getElementById(scriptId)) return;

  const page = new URL('/', location.origin);
  const query = new URLSearchParams(location.search);
  for (const name of campaignParameters) {
    const value = query.get(name);
    if (value && /^[\p{L}\p{N} ._~-]{1,80}$/u.test(value)) page.searchParams.set(name, value);
  }

  const dataLayer = browser.dataLayer ??= [];
  function gtag() { dataLayer.push(arguments); }
  gtag('set', {
    page_location: page.href,
    page_referrer: document.referrer ? new URL(document.referrer).origin : '',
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
}
