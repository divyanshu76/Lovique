import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The typography engine runs entirely in the browser. No image ever leaves the device,
  // so there are no remote image domains and no server-side image handling at all.
  poweredByHeader: false,
};

export default nextConfig;
