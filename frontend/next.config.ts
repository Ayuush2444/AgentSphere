import type { NextConfig } from 'next';
const nextConfig: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: false,
  output: 'standalone',
  async rewrites() {
    return [{ source:'/service/:path*',destination:(process.env.API_URL ?? 'http://127.0.0.1:4000')+'/:path*' }];
  }
};
export default nextConfig;
