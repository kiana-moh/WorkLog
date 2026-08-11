/** @type {import('next').NextConfig} */
const nextConfig = {
  // Emit a self-contained server bundle so the Docker runner stage only needs
  // .next/standalone + .next/static, not node_modules.
  output: "standalone",
  experimental: {
    // Required in Next 14 for src/instrumentation.ts (startup env validation).
    instrumentationHook: true,
  },
};

export default nextConfig;
