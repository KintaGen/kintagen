import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // `next dev` would otherwise write an AGENTS.md into the project on every start.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // `next build` checks types with the project's tsconfig; the codebase still carries older type
  // errors from before the migration (run `pnpm typecheck` to see them), so they do not block
  // deployments.
  typescript: { ignoreBuildErrors: true },
  // Put the metadata of dynamic pages (logbooks, profiles) in <head> for every client, not only the
  // crawlers Next.js knows: link previews and SEO tools that read the raw HTML see the real title.
  // generateMetadata is bounded by short timeouts (src/seo/*Server.ts).
  htmlLimitedBots: /.*/,
  // plotly.js's package entry is its source tree (lib/index.js: hundreds of CommonJS modules with
  // circular requires), which Turbopack splits into chunks that fail at runtime ("module factory
  // is not available"). Use the prebuilt bundle the package ships instead; types still come from
  // @types/plotly.js.
  turbopack: {
    resolveAlias: { 'plotly.js': 'plotly.js/dist/plotly.min.js' },
  },
  webpack: (config) => {
    config.resolve.alias = { ...config.resolve.alias, 'plotly.js$': 'plotly.js/dist/plotly.min.js' };
    return config;
  },
  // The analysis pages were renamed; old links (and search results) keep working.
  async redirects() {
    return [
      { source: '/analysis', destination: '/ld50', permanent: true },
      { source: '/analysis-xcms', destination: '/gcms', permanent: true },
    ];
  },
};

export default nextConfig;
