/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Deployment proxy: when ENGINE_ORIGIN is set (e.g. the Hugging Face Space URL),
  // proxy same-origin /api/v1/* straight to the engine — server-side, so keys and
  // the engine URL never reach the browser and there is no CORS. This lets the
  // frontend ship WITHOUT the separate Express API. Locally, leave ENGINE_ORIGIN
  // unset and point NEXT_PUBLIC_API_URL at the Express API as before.
  async rewrites() {
    const engine = process.env.ENGINE_ORIGIN;
    if (!engine) return [];
    const base = engine.replace(/\/$/, '');
    // Preserve the `/api/v1` prefix when proxying to the local/API gateway.
    // The gateway on :4000 serves routes under `/api/v1/*`, so stripping the
    // prefix makes browser requests land on non-existent endpoints.
    return [{ source: '/api/v1/:path*', destination: `${base}/api/v1/:path*` }];
  },
};

export default nextConfig;
