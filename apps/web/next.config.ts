import type { NextConfig } from "next";

const config: NextConfig = {
  // The shared workspace package ships TypeScript source.
  transpilePackages: ["@reprise/shared"],
  poweredByHeader: false,
};

export default config;
