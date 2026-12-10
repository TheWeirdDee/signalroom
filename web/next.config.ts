import type { NextConfig } from "next";
const config: NextConfig = {
  reactStrictMode: true,
  async headers() {
    return [{ source: "/(.*)", headers: [{ key: "Referrer-Policy", value: "no-referrer" }, { key: "X-Content-Type-Options", value: "nosniff" },
      // cross-origin isolation lets the FHE WASM use threads; "credentialless" still allows the key download
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" }, { key: "Cross-Origin-Embedder-Policy", value: "credentialless" }] }];
  },
};
export default config;
