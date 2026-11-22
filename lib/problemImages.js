const imageHosts = new Set([
  'upload.acmicpc.net', 'u.acmicpc.net', 'www.acmicpc.net', 'acmicpc.net', 'storage.googleapis.com',
  'onlinejudgeimages.s3.amazonaws.com', 'onlinejudgeimages.s3-ap-northeast-1.amazonaws.com',
]);

export function problemImages(images) {
  if (!Array.isArray(images)) return [];
  const selected = new Map();
  for (const image of images.slice(0, 24)) {
    if (typeof image?.url !== 'string' || image.url.length > 1000) continue;
    const url = URL.parse(image.url);
    if (!url || url.protocol !== 'https:' || url.username || url.password || url.port
      || !imageHosts.has(url.hostname) || !/\.(?:png|jpe?g|gif|webp)$/i.test(url.pathname)) continue;
    if (url.hostname === 'storage.googleapis.com' && !url.pathname.startsWith('/gcs-boj-onlinejudgeimages-production/')) continue;
    if (['www.acmicpc.net', 'acmicpc.net'].includes(url.hostname) && !url.pathname.startsWith('/upload/')) continue;
    url.hash = '';
    if (!selected.has(url.href)) {
      selected.set(url.href, { url: url.href, alt: typeof image.alt === 'string' ? image.alt.slice(0, 200) : '' });
    }
    if (selected.size === 4) break;
  }
  return [...selected.values()];
}
