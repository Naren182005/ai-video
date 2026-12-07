import type { NextConfig } from 'next';

const config: NextConfig = {
  // theater3d ships TypeScript source, so Next compiles it with the app.
  transpilePackages: ['@cinekart/theater3d', '@cinekart/auth-client'],
  reactStrictMode: true,
  // Lets a check build run beside `next dev` without sharing (and breaking) its .next folder.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  poweredByHeader: false,
};

export default config;
