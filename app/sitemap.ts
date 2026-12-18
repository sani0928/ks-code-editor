import type { MetadataRoute } from 'next';
import { publicPaths, siteOrigin } from '../lib/publicSite';
import { listUpdates } from '../lib/updateDocs';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return publicPaths(await listUpdates()).map(path => ({ url: siteOrigin + path }));
}
