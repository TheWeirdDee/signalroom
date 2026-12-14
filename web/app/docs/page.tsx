import Link from "next/link";
import { CONTRACT, addrUrl, REPO_URL } from "@/lib/config";

export const metadata = {
  title: "Docs — Signal Room",
  description: "How Signal Room works, who can read what, and how to run, verify and check it yourself.",
};

const SECTIONS = [
  ["quickstart", "Quickstart"],
  ["rules", "The rules"],
  ["reads", "Who can read what"],
  ["run", "Run it yourself"],
  ["checker", "Independent checker"],
  ["trust", "Trust & security"],
  ["contract", "Contract"],
];

export default function Docs() {
  return (
    <div className="docs">
      <aside className="docs-nav">
        <Link className="docs-back" href="/">← Signal Room</Link>
        <p className="docs-nav-title">On this page</p>
        <nav aria-label="Sections">
          {SECTIONS.map(([id, label]) => (
            <a key={id} href={`#${id}`}>{label}</a>
          ))}
        </nav>
        <a className="docs-nav-cta" href="/new?mode=friend">Play now</a>
      </aside>

      <article className="docs-body">
        <header className="docs-head">
          <p className="kicker">Documentation</p>
          <h1>Signal Room</h1>
          <p className="docs-lede">A cooperative two-player puzzle that only exists because the chain keeps its state encrypted. Two secret hands, one shared frequency, one clue each.</p>
        </header>

        <section className="docs-section" id="quickstart">
          <h2>Quickstart</h2>
          <p>No wallet needed — the site makes demo wallets on Sepolia and covers their gas. Pick a mode:</p>
          <div className="docs-cards">
            <a className="docs-card" href="/new?mode=friend">
              <h3>Play with a friend</h3>
              <p>Two devices and an invite link. The real deduction: two clues combine to find the shared column.</p>
              <span className="docs-card-cta">Start a room →</span>
            </a>
            <a className="docs-card" href="/pass">
              <h3>Pass and play</h3>
              <p>Two people, one phone. The screen hands the device over after every move.</p>
              <span className="docs-card-cta">Pass the device →</span>
            </a>
            <a className="docs-card" href="/new?mode=ghost">
              <h3>Play the Ghost</h3>
              <p>Solo, against an onchain bot. Its rule is public; nobody reads its signals either.</p>
              <span className="docs-card-cta">Play solo →</span>
            </a>
          </div>
        </section>

        <section className="docs-section" id="rules">
          <h2>The rules</h2>
          <ol className="docs-list">
            <li><strong>Eight frequencies</strong> sit in four columns, an upper and a lower in each. You hold one lit per column; so does your partner.</li>
            <li><strong>Exactly one column matches.</strong> In the other three, you hold opposite rows. The matching column is your connection.</li>
            <li><strong>Operator A</strong> may say only “upper row” or “lower row”. <strong>Operator B</strong> may say only “left half” or “right half”.</li>
            <li>Both lock a frequency in secret. The same one connects. A miss reveals nothing about whose pick was wrong — one more try, same signals.</li>
            <li><strong>2 points</strong> for a first-try connection, <strong>1</strong> for a second, <strong>0</strong> otherwise. Rating out of six.</li>
            <li>When a challenge ends, its signals and choices open with a proof anyone can recheck.</li>
          </ol>
        </section>

        <section className="docs-section" id="reads">
          <h2>Who can read what</h2>
          <div className="docs-table">
            <table>
              <thead><tr><th>Value</th><th>Who can read it</th><th>Becomes public</th></tr></thead>
              <tbody>
                <tr><td>Operator A&apos;s four signals</td><td>A&apos;s wallet only</td><td>When the challenge ends</td></tr>
                <tr><td>Operator B&apos;s four signals</td><td>B&apos;s wallet only (nobody for Ghost)</td><td>When the challenge ends</td></tr>
                <tr><td>The shared column</td><td>Nobody (computed under encryption)</td><td>Implied by both sets, at the end</td></tr>
                <tr><td>Each locked choice</td><td>The player who made it</td><td>When the challenge ends</td></tr>
                <tr><td>Connected or not</td><td>Everyone, with a KMS proof</td><td>Right after both lock</td></tr>
                <tr><td>Clues, wallets, timing</td><td>Everyone</td><td>Immediately</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="docs-section" id="run">
          <h2>Run it yourself</h2>
          <pre className="docs-code"><code>{`# contracts
cd contracts && npm install && npm test

# website
cd web && npm install && npm run build

# frontend tests + typecheck
cd web && npm test && npm run typecheck

# independent checker (reads Sepolia, no website)
cd checker && npm install && npx tsx src/check.ts 2`}</code></pre>
          <p>Pinned: Solidity 0.8.27, <code>@fhevm/solidity</code> 0.11.1, <code>@zama-fhe/sdk</code> 3.9.2, Next.js 16, React 19, viem 2.</p>
        </section>

        <section className="docs-section" id="checker">
          <h2>Independent checker</h2>
          <p><code>checker/src/check.ts</code> reads Sepolia directly, asks the Zama network to re-decrypt every handle the contract opened, compares the values with what the contract stored, and recomputes shared frequencies, attempts, points and the rating from the rules.</p>
          <pre className="docs-code"><code>{`cd checker && npx tsx src/check.ts 2   # ALL CHECKS PASSED
cd checker && npx tsx src/check.ts 5   # ALL CHECKS PASSED (Ghost)`}</code></pre>
          <div className="docs-callout">
            <strong>What it proves — and what it does not.</strong> The KMS signatures authenticate each decryption under Zama&apos;s trust model. They do not prove the quality of the onchain randomness, and nothing proves what anyone said out loud.
          </div>
        </section>

        <section className="docs-section" id="trust">
          <h2>Trust &amp; security</h2>
          <ul className="docs-list">
            <li>Decryptions are authenticated by Zama&apos;s key management network and checked onchain with <code>FHE.checkSignatures</code>.</li>
            <li>No anti-collusion or Sybil claim. Wallets, timing, room membership and phase are public. The clue rule is a rule of the game, not something the contract can police.</li>
            <li>Completed gameplay values are permanently public on Sepolia.</li>
            <li>An unfinished room can be closed by anyone after the mover&apos;s 10 minutes. Closing opens no secret. Once disclosure starts, settlement is retryable by anyone, forever.</li>
            <li>All keys are gitignored and never committed. There is no admin, owner or upgrade path.</li>
          </ul>
        </section>

        <section className="docs-section" id="contract">
          <h2>Contract</h2>
          <p>Deployed and source-verified on Sepolia (chain ID 11155111):</p>
          <pre className="docs-code"><code>{CONTRACT}</code></pre>
          <p><a href={addrUrl(CONTRACT)} target="_blank" rel="noreferrer">View on Etherscan</a> · <a href={REPO_URL} target="_blank" rel="noreferrer">Source on GitHub</a></p>
        </section>
      </article>
    </div>
  );
}
