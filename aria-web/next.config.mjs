/** @type {import('next').NextConfig} */
const nextConfig = {
  // React strict mode runs some checks twice in dev to catch mistakes early.
  reactStrictMode: true,
  // Hide the little Next.js dev badge so local demos look clean.
  devIndicators: false,
  // Don't advertise "X-Powered-By: Next.js".
  poweredByHeader: false,
  // ESLint is not installed (keeps node_modules small), so skip it during builds.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
