import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  transpilePackages: ['@supplysphere/shared', '@supplysphere/validation'],
};

export default nextConfig;
