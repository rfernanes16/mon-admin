import type { NextConfig } from "next";

// App 100 % personnelle et authentifiée : toutes les pages sont dynamiques,
// on n'active donc pas cacheComponents.
const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  experimental: {
    serverActions: { bodySizeLimit: "10mb" },
  },
};

export default nextConfig;
