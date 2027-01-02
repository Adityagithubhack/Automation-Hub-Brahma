import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: ["@supabase/supabase-js", "@supabase/ssr"],
  },
  async headers() {
    return [{ source: "/dashboard", headers: [{ key: "Cache-Control", value: "no-store, must-revalidate" }] }];
  },
};
export default nextConfig;
