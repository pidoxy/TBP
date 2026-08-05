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
    return [{ source: '/api/v1/:path*', destination: `${base}/:path*` }];
  },
};

export default nextConfig;
