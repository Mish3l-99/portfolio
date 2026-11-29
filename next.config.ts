import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The resume PDF is rendered at request time with these fonts.
  outputFileTracingIncludes: {
    "/api/jobs/\\[id\\]/resume": ["./assets/fonts/Geist-*.ttf"],
  },
};

export default nextConfig;
