import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { DISCLAIMER, REPO_URL, CONTRACT, addrUrl } from "@/lib/config";

export const metadata: Metadata = {
  title: "Signal Room",
  description: "A cooperative two-player puzzle. You each see four secret signals. Exactly one frequency works for both. One clue each.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0b1015" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <header className="site-head">
          <Link href="/" className="brand" aria-label="Signal Room home"><span className="brand-mark" aria-hidden>◉</span> Signal Room</Link>
          <nav aria-label="Main"><Link href="/how">How it works</Link></nav>
        </header>
        <main id="main">{children}</main>
        <footer className="site-foot">
          <p className="disclaimer">{DISCLAIMER}</p>
          <p className="tiny">
            Runs on the Sepolia test network with Zama FHE. Contract <a href={addrUrl(CONTRACT)} target="_blank" rel="noreferrer">{CONTRACT.slice(0, 10)}…</a> ·{" "}
            <a href={REPO_URL} target="_blank" rel="noreferrer">Source</a> · <Link href="/how">Who can read what</Link>
          </p>
        </footer>
      </body>
    </html>
  );
}
