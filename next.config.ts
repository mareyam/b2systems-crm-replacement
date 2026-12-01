import type { NextConfig } from "next";
const config: NextConfig = {
  serverExternalPackages: ["google-auth-library"],
  experimental: { proxyClientMaxBodySize: "35mb" },
};
export default config;
