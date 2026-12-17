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
  "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",   // Turnstile bot check on /triage (FR-PUB-04)
  "frame-src https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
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

// /chc runs inside the Lagos Life game player (Vatar Games SDK): it must be framable by exactly the world's own addresses and
// may load the SDK from Vatar. Every other page stays unframable.
const VATAR_FRAMERS = ['https://lagoslife.app', 'https://www.lagoslife.app', 'https://naijalife.app', 'https://www.naijalife.app', 'https://lagoslife.eliysites.com'];
const chcCsp = csp
  .replace("script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com", "script-src 'self' 'unsafe-inline' https://lagoslife.app")
  .replace("frame-ancestors 'none'", `frame-ancestors ${VATAR_FRAMERS.join(' ')}`);
const chcHeaders = [
  { key: 'Content-Security-Policy', value: chcCsp },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'Permissions-Policy', value: 'microphone=(), camera=(), geolocation=(), payment=(), usb=(), interest-cohort=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];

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
  transpilePackages: ['@aidcare/contracts', '@aidcare/i18n'],
  async headers() {
    return isProd ? [
      { source: '/:path((?!chc(?:/|$)).*)', headers: securityHeaders },
      { source: '/chc', headers: chcHeaders },
      { source: '/chc/:path*', headers: chcHeaders },
      { source: '/fonts/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }, { key: 'Content-Type', value: 'application/javascript; charset=utf-8' }] },
    ] : [];
  },
};

export default nextConfig;
