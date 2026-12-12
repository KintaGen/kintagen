import type { MetadataRoute } from 'next';
import { INDEXED_PATHS, SITE_URL } from '../seo/site';
import { fetchLatestLogbooks } from '../seo/flowServer';

// Rebuilt at most once an hour, so new projects show up without a deploy.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages: MetadataRoute.Sitemap = INDEXED_PATHS.map((path) => ({
    url: `${SITE_URL}${path === '/' ? '/' : path}`,
    changeFrequency: 'weekly',
    priority: path === '/' ? 1 : 0.7,
  }));
  // The public logbooks of the newest projects (skipped if the Flow access node does not answer).
  const logbooks: MetadataRoute.Sitemap = (await fetchLatestLogbooks()).map(({ owner, id }) => ({
    url: `${SITE_URL}/logbook/${owner}/${id}`,
    changeFrequency: 'weekly',
    priority: 0.5,
  }));
  return [...pages, ...logbooks];
}
