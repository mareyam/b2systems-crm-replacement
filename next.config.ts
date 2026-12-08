import type { NextConfig } from "next";
const config: NextConfig = {
  serverExternalPackages: ["google-auth-library"],
  experimental: { proxyClientMaxBodySize: "1gb" },
};
export default config;
