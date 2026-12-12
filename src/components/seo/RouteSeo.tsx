// Head tags of the current page: title, description, canonical URL, robots, Open Graph and
// Twitter card. <SeoProvider> is rendered once in App and follows the route (src/seo/routeMeta.ts);
// a page may add <PageSeo> to refine the title or description once it has loaded its data.
//
// The tags are rendered with React 19's built-in <title>/<meta>/<link> support, which hoists them
// into <head>. (react-helmet-async, also installed, does not update the head under React 19.)
import React, { createContext, useContext, useEffect, useLayoutEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { OG_IMAGE, SITE_NAME, metaForPath, urlForPath, type RouteMeta } from '../../seo/routeMeta';

type Override = Partial<RouteMeta> | null;
const SeoContext = createContext<(override: Override) => void>(() => {});

const SeoTags: React.FC<RouteMeta & { url: string }> = ({ title, description, url, noindex }) => (
  <>
    <title>{title}</title>
    <meta name="description" content={description} />
    <link rel="canonical" href={url} />
    <meta name="robots" content={noindex ? 'noindex, follow' : 'index, follow'} />

    <meta property="og:type" content="website" />
    <meta property="og:site_name" content={SITE_NAME} />
    <meta property="og:title" content={title} />
    <meta property="og:description" content={description} />
    <meta property="og:url" content={url} />
    <meta property="og:image" content={OG_IMAGE} />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="KintaGen: verifiable research logbook on Flow" />

    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content={title} />
    <meta name="twitter:description" content={description} />
    <meta name="twitter:image" content={OG_IMAGE} />
  </>
);

/** Renders the tags of the current route (plus a page's override) and lets pages refine them. */
export const SeoProvider: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const { pathname } = useLocation();
  const [override, setOverride] = useState<Override>(null);

  // index.html carries defaults for crawlers that do not run JavaScript; drop them once these
  // tags are in, so the head holds one title and one of each tag.
  useLayoutEffect(() => {
    document.head.querySelectorAll('[data-seo-default]').forEach((el) => el.remove());
  }, []);

  const meta = { ...metaForPath(pathname), ...(override ?? {}) };
  return (
    <SeoContext.Provider value={setOverride}>
      <SeoTags {...meta} url={urlForPath(pathname)} />
      {children}
    </SeoContext.Provider>
  );
};

/** Page-specific title/description (e.g. a logbook named after its project); undefined keeps the route's. */
export const PageSeo: React.FC<Partial<RouteMeta>> = ({ title, description, noindex }) => {
  const setOverride = useContext(SeoContext);
  useEffect(() => {
    const next: Partial<RouteMeta> = {};
    if (title) next.title = title;
    if (description) next.description = description;
    if (noindex !== undefined) next.noindex = noindex;
    setOverride(next);
    return () => setOverride(null);
  }, [title, description, noindex, setOverride]);
  return null;
};

export default SeoProvider;
