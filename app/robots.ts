import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { isLiveHost, siteOrigin } from '../lib/publicSite';

// Allow crawlers to read the noindex directive on non-production HTML.
export default async function robots(): Promise<MetadataRoute.Robots> {
  const live = isLiveHost((await headers()).get('host'));
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/'] },
    ...(live && { sitemap: siteOrigin + '/sitemap.xml' }),
  };
}
