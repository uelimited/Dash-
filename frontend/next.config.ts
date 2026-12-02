import type { NextConfig } from 'next';
import path from 'node:path';
const nextConfig: NextConfig = {
  distDir: process.env.NODE_ENV === 'production' ? '.next-production' : '.next-ue',
  outputFileTracingRoot: path.resolve(__dirname, '..'),
  async redirects() {
    return [{ source: '/site', has: [{ type: 'query', key: 'tab', value: 'stock' }], destination: '/site-stock', permanent: false }];
  },
  outputFileTracingExcludes: {'/*': ['../backend/**/.env*', '../backend/**/*.log']},
};
export default nextConfig;
