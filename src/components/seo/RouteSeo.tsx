// Head tags of the current page: title, description, canonical URL, Open Graph and Twitter card.
// <RouteSeo /> is rendered once in App and follows the route; a page may add <PageSeo> to refine
// the title or description once it has loaded its data (the deeper Helmet wins).
import React from 'react';
import { Helmet } from 'react-helmet-async';
import { useLocation } from 'react-router-dom';
import { OG_IMAGE, SITE_NAME, metaForPath, urlForPath } from '../../seo/routeMeta';

interface SeoTagsProps {
  title: string;
  description: string;
  url: string;
  noindex?: boolean;
}

const SeoTags: React.FC<SeoTagsProps> = ({ title, description, url, noindex }) => (
  <Helmet prioritizeSeoTags>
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
  </Helmet>
);

/** Default tags for the current route (from src/seo/routeMeta.ts). */
export const RouteSeo: React.FC = () => {
  const { pathname } = useLocation();
  const meta = metaForPath(pathname);
  return <SeoTags {...meta} url={urlForPath(pathname)} />;
};

/** Page-specific override, e.g. a logbook titled with its project's name. */
export const PageSeo: React.FC<{ title?: string; description?: string; noindex?: boolean }> = ({
  title,
  description,
  noindex,
}) => {
  const { pathname } = useLocation();
  const meta = metaForPath(pathname);
  return (
    <SeoTags
      title={title ?? meta.title}
      description={description ?? meta.description}
      noindex={noindex ?? meta.noindex}
      url={urlForPath(pathname)}
    />
  );
};

export default RouteSeo;
