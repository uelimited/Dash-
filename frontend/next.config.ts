import type { NextConfig } from 'next';
import path from 'node:path';
const nextConfig: NextConfig = {
  ...(process.env.VERCEL === '1' && process.env.DASH_CONTAINER !== '1' ? {} : {
    distDir: process.env.NODE_ENV === 'production' ? '.next-production' : '.next-ue',
  }),
  outputFileTracingRoot: path.resolve(__dirname, '..'),
  async rewrites() {
    return [{ source: '/dash-api/:path*', destination: '/api/:path*' }];
  },
  async redirects() {
    return [
      { source: '/site', has: [{ type: 'query', key: 'tab', value: 'stock' }], destination: '/site-stock', permanent: false },
      { source: '/monthly', destination: '/weekly-targets', permanent: false },
      { source: '/trackers', destination: '/', permanent: false },
      { source: '/trackers/drawing', destination: '/design', permanent: false },
      { source: '/design/drawing', destination: '/design', permanent: false },
      { source: '/trackers/wms', destination: '/wms', permanent: false },
      { source: '/trackers/tds', destination: '/tds', permanent: false },
      { source: '/trackers/procurement', destination: '/procurement', permanent: false },
    ];
  },
  outputFileTracingExcludes: {'/*': ['../backend/**/.env*', '../backend/**/*.log']},
};
export default nextConfig;
