import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Every screen is per-user, live operational data, so we use the classic
  // dynamic rendering model rather than Cache Components.
  serverExternalPackages: ["sharp", "postgres"],
  // each parallel tester uses its own <name>.localhost so session cookies don't collide
  allowedDevOrigins: ["*.localhost"],
  // keep the dev badge off the sidebar footer
  devIndicators: { position: "bottom-right" },
  experimental: {
    serverActions: { bodySizeLimit: "12mb" },
    authInterrupts: true,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
