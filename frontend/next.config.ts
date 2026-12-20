import type { NextConfig } from 'next';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dirname = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  // Pin Turbopack's workspace root to this package. Without it Next walks up
  // and finds the repo-root package-lock.json as well as frontend/package-lock.json,
  // printing the "multiple lockfiles" warning. Both lockfiles are intentional
  // (two Vercel projects), so pin the root instead of removing one.
  turbopack: {
    root: dirname,
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '**.r2.dev' },
      { protocol: 'https', hostname: '**.cloudflare.com' },
      { protocol: 'http', hostname: 'localhost' },
    ],
  },
};

export default nextConfig;
