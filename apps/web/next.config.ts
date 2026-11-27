import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@chessmuse/contracts', '@chessmuse/chess-domain'],
  reactStrictMode: true,
};

export default nextConfig;
