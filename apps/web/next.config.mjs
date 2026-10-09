/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Workspace packages are consumed as TypeScript source (types only in the browser).
  transpilePackages: ['@aidcare/contracts'],
};

export default nextConfig;
