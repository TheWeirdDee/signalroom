import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Figtree, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import { Reveal } from "@/components/Reveal";
import { REPO_URL, CONTRACT, addrUrl } from "@/lib/config";

const figtree = Figtree({ subsets: ["latin"], variable: "--font-sans", weight: "variable" });
const plex = IBM_Plex_Mono({ subsets: ["latin"], variable: "--font-mono", weight: ["400", "500", "600", "700"] });

export const metadata: Metadata = {
  metadataBase: new URL("https://signalroom-game.vercel.app"),
  title: {
    default: "Signal Room — a cooperative puzzle on Zama FHE",
    template: "%s — Signal Room",
  },
  description: "A cooperative puzzle for two, built on Zama FHE. You each see four secret signals. Exactly one frequency works for both. One clue each.",
  openGraph: {
    title: "Signal Room",
    description: "A cooperative puzzle that only exists because the chain keeps its state encrypted. Tune to the frequency you both hold.",
    type: "website",
    url: "https://signalroom-game.vercel.app",
  },
  twitter: {
    card: "summary",
    title: "Signal Room",
    description: "A cooperative puzzle on Zama FHE. One frequency works for both.",
  },
  robots: { index: true, follow: true },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#120d0a" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${figtree.variable} ${plex.variable} js`}>
      <body>
        <Reveal />
        <a className="skip" href="#main">Skip to content</a>
        <header className="site-head">
          <Link href="/" className="brand" aria-label="Signal Room home">
            <span className="brand-mark" aria-hidden>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <circle cx="12" cy="12" r="8" />
                <path d="M12 4v3M12 17v3M4 12h3M17 12h3" strokeWidth="1.4" />
                <path d="M12 12l4.5-3.5" />
              </svg>
            </span>
            Signal Room
          </Link>
          <nav aria-label="Main">
            <Link href="/how">How it works</Link>
            <Link href="/docs">Docs</Link>
            <a href={REPO_URL} target="_blank" rel="noreferrer">Source</a>
          </nav>
        </header>
        <main id="main">{children}</main>
        <footer className="site-foot">
          <p className="foot-meta">This project is not audited, endorsed or operated by Zama. Use at your own risk.</p>
          <p className="foot-word" aria-hidden><span>Signal Room</span></p>
          <p className="foot-meta">
            A listening post on the Sepolia test network, built on Zama FHE. Contract{" "}
            <a href={addrUrl(CONTRACT)} target="_blank" rel="noreferrer">{CONTRACT.slice(0, 10)}…</a> ·{" "}
            <a href={REPO_URL} target="_blank" rel="noreferrer">Source</a> · <Link href="/how">Who can read what</Link> ·{" "}
            <a href={`${REPO_URL}/blob/main/LICENSE`} target="_blank" rel="noreferrer">MIT license</a>
          </p>
        </footer>
      </body>
    </html>
  );
}
