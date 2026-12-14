import type { NextConfig } from "next";

// Every page shows private, per-business data, so nothing is prerendered or cached.
const nextConfig: NextConfig = {
  // Separate build folders let demo mode and live mode run at the same time.
  distDir: process.env.APP_MODE === "demo" ? ".next-demo" : ".next",
  turbopack: {
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
