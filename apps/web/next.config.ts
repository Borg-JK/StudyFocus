import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@studyfocus/shared'],
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
