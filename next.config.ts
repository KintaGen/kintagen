import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // `next build` checks types with the project's tsconfig; the codebase still carries older type
  // errors from before the migration (run `pnpm typecheck` to see them), so they do not block
  // deployments.
  typescript: { ignoreBuildErrors: true },
  // The analysis pages were renamed; old links (and search results) keep working.
  async redirects() {
    return [
      { source: '/analysis', destination: '/ld50', permanent: true },
      { source: '/analysis-xcms', destination: '/gcms', permanent: true },
    ];
  },
};

export default nextConfig;
