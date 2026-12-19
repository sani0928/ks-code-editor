export const siteOrigin = 'https://www.ks-code-editor.com';
export const product = 'KS Code Editor';
export const homeDescription = '설치 없이 백준 문제를 불러와 Python, C, C++, Java, JavaScript로 전체 테스트와 모의시험을 연습하세요. 로그인하면 AI 힌트와 피드백을 받을 수 있습니다. 코드는 복사해 백준에서 직접 제출합니다.';
export const featureNames = {
  'test-cases': '전체 테스트',
  'ai-hint': '단계별 AI 힌트',
  'ai-review': 'AI 코드 평가',
  recommendation: '문제 추천',
  'mock-exam': '모의시험',
  learning: '내 학습',
};

export function publicPaths(versions) {
  return ['/', '/about', '/guide', '/updates', ...Object.keys(featureNames).map(slug => '/features/' + slug),
    ...versions.map(({ version }) => '/updates/' + version)];
}

export function verificationTags(env = process.env) {
  const google = env.GOOGLE_SITE_VERIFICATION?.trim();
  const naver = env.NAVER_SITE_VERIFICATION?.trim();
  return {
    ...(google && { google }),
    ...(naver && { other: { 'naver-site-verification': naver } }),
  };
}

export function isDocument(path) {
  return path === '/about' || path === '/guide' || path === '/updates'
    || (path.startsWith('/features/') && Object.hasOwn(featureNames, path.slice(10)))
    || /^\/updates\/\d+(?:\.\d+){1,2}$/.test(path);
}

export function isLiveHost(host, env = process.env) {
  return env.NODE_ENV === 'production'
    && (!env.RAILWAY_ENVIRONMENT_NAME || env.RAILWAY_ENVIRONMENT_NAME === 'production')
    && (!env.VERCEL_ENV || env.VERCEL_ENV === 'production')
    && ['www.ks-code-editor.com', 'ks-code-editor.com'].includes(host);
}

// Guest drafts, pending edits and __Host- cookies belong to the original origin.
export function documentRedirect(host, method, url, env = process.env) {
  if (host !== 'ks-code-editor.com' || !isLiveHost(host, env)
      || !['GET', 'HEAD'].includes(method) || !isDocument(url.pathname)) return null;
  return siteOrigin + url.pathname + url.search;
}

export function pageMetadata(path, heading, description, image = '/share-card.png') {
  const title = product + ' | ' + heading;
  const url = siteOrigin + path;
  const images = [{ url: siteOrigin + image, alt: heading }];
  return {
    title, description, alternates: { canonical: url },
    openGraph: { type: 'website', locale: 'ko_KR', siteName: product, title, description, url, images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}
