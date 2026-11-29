import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3", "playwright", "sharp"],
  poweredByHeader: false,
};

export default nextConfig;
