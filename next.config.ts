import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every screen is per-user, live operational data, so we use the classic
  // dynamic rendering model rather than Cache Components.
  serverExternalPackages: ["sharp", "postgres"],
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
