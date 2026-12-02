import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // lets a local production build run beside `next dev` without clobbering .next
  distDir: process.env.NEXT_DIST_DIR || '.next',
};

export default nextConfig;
