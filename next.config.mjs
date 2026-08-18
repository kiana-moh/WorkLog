/** @type {import('next').NextConfig} */
const nextConfig = {
  // Emit a self-contained server bundle so the Docker runner stage only needs
  // .next/standalone + .next/static, not node_modules.
  output: "standalone",
  experimental: {
    // Required in Next 14 for src/instrumentation.ts (startup env validation).
    instrumentationHook: true,
    // Tree-shake the icon barrel: only the icons actually imported are bundled,
    // instead of the entire @fluentui/react-icons set.
    optimizePackageImports: ["@fluentui/react-icons"],
  },
};

export default nextConfig;
