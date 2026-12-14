import type { NextConfig } from "next";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const releaseHash = createHash("sha256");

function hashDirectory(dir: string) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const filename = path.join(dir, entry.name);
    if (entry.isDirectory()) hashDirectory(filename);
    else if (/\.(tsx?|css|json|svg)$/.test(entry.name)) releaseHash.update(filename.replaceAll("\\", "/")).update(readFileSync(filename));
  }
}
function hashFile(filename: string) {
  if (existsSync(filename)) releaseHash.update(readFileSync(filename));
}

for (const dir of ["app", "components", "lib"]) hashDirectory(dir);
for (const filename of ["package.json", "package-lock.json", "next.config.ts", "vercel.json"]) hashFile(filename);

const release = releaseHash.digest("hex").slice(0, 16);

const config: NextConfig = {
  reactStrictMode: true,
  env: { NEXT_PUBLIC_RELEASE: release },
  async headers() {
    return [{ source: "/(.*)", headers: [{ key: "Referrer-Policy", value: "no-referrer" }, { key: "X-Content-Type-Options", value: "nosniff" },
      // cross-origin isolation lets the FHE WASM use threads; "credentialless" still allows the key download
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" }, { key: "Cross-Origin-Embedder-Policy", value: "credentialless" }] }];
  },
};
export default config;
