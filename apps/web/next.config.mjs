/** @type {import('next').NextConfig} */
const isProd = process.env.NODE_ENV === 'production';
const onVercelProd = process.env.VERCEL_ENV === 'production';
const api = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
const ws = (process.env.NEXT_PUBLIC_WEBSOCKET_URL ?? api).replace(/\/$/, '');

// A production deploy must point at a TLS API; a missing value would silently fall back to localhost.
if (onVercelProd) {
  if (!process.env.NEXT_PUBLIC_API_URL) throw new Error('NEXT_PUBLIC_API_URL is required for production builds (e.g. https://api.aidcare.pidoxy.com)');
  if (!api.startsWith('https://')) throw new Error('NEXT_PUBLIC_API_URL must be https:// in production');
}

const wsOrigin = (u) => u.replace(/^http/, 'ws');
// Content-Security-Policy (production only: the Next dev server needs eval). Inline scripts/styles are required by Next's hydration payload.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  `connect-src ${[...new Set(["'self'", api, ws, wsOrigin(ws)])].join(' ')}`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  ...(api.startsWith('https://') ? ['upgrade-insecure-requests'] : []),
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // microphone for voice triage, camera for document photos; nothing else.
  { key: 'Permissions-Policy', value: 'microphone=(self), camera=(self), geolocation=(), payment=(), usb=(), interest-cohort=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
];

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Workspace packages are consumed as TypeScript source (types only in the browser).
  transpilePackages: ['@aidcare/contracts'],
  async headers() {
    return isProd ? [
      { source: '/:path*', headers: securityHeaders },
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }, { key: 'Content-Type', value: 'application/javascript; charset=utf-8' }] },
    ] : [];
  },
};

export default nextConfig;
