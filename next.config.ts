import type { NextConfig } from "next";

// Cache Components is intentionally OFF: almost every page is per-user and
// auth-gated, so plain dynamic rendering keeps feature code simple (no
// mandatory <Suspense> around cookie/DB reads).
const nextConfig: NextConfig = {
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
