import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@cinekart/auth-client', '@cinekart/ui', '@cinekart/theater3d'],
  reactStrictMode: true,
  // Lets a check build run beside `next dev` without sharing (and breaking) its .next folder.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  poweredByHeader: false,
};

export default config;
