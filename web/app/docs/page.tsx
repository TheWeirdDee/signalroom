import Link from "next/link";
import { CONTRACT, addrUrl, REPO_URL } from "@/lib/config";

export const metadata = {
  title: "Docs",
  description: "Run Signal Room locally, play a Sepolia match, verify a receipt, and understand the trust model.",
};

const SECTIONS = [
  ["quickstart", "Quickstart"],
  ["run", "Run locally"],
  ["play", "Play a Sepolia match"],
  ["verify", "Verify a receipt"],
  ["reads", "Who can read what"],
  ["trust", "Trust model"],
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
        <a className="docs-nav-cta btn btn-dark" href="/how">How the game works</a>
      </aside>

      <article className="docs-body">
        <header className="docs-head">
          <p className="kicker">Documentation</p>
          <h1>Run, play, and verify Signal Room</h1>
          <p className="docs-lede">This page is the technical reference. For the rules and the clues, read <Link href="/how">How it works</Link>.</p>
        </header>

        <section className="docs-section" id="quickstart">
          <h2>Quickstart</h2>
          <p>No wallet extension is needed when demo funding is available — the site creates a Sepolia demo wallet and covers its gas.</p>
          <div className="docs-cards">
            <a className="docs-card" href="/new?mode=friend">
              <h3>Play with a friend</h3>
              <p>Two devices and an invite link. The full two-player deduction.</p>
              <span className="docs-card-cta">Start a room →</span>
            </a>
            <a className="docs-card" href="/pass">
              <h3>Pass and play</h3>
              <p>Two players, one device. The screen hands the device over.</p>
              <span className="docs-card-cta">Pass the device →</span>
            </a>
            <a className="docs-card" href="/new?mode=ghost">
              <h3>Practice with Ghost</h3>
              <p>Solo, against an onchain bot whose hand is encrypted during play.</p>
              <span className="docs-card-cta">Play solo →</span>
            </a>
          </div>
        </section>

        <section className="docs-section" id="run">
          <h2>Run locally</h2>
          <p>Node 24 and npm 11. There are four packages: <code>contracts</code>, <code>web</code>, <code>checker</code>, and <code>e2e</code>.</p>
          <pre className="docs-code"><code>{`# contracts (Solidity + Hardhat, mock FHE)
cd contracts && npm install && npm test

# website (Next.js)
cd web && npm install && npm run build

# frontend tests + typecheck
cd web && npm test && npm run typecheck`}</code></pre>
          <p>Pinned: Solidity 0.8.27, <code>@fhevm/solidity</code> 0.11.1, <code>@zama-fhe/sdk</code> 3.9.2, Next.js 16, React 19, viem 2.</p>
        </section>

        <section className="docs-section" id="play">
          <h2>Play a Sepolia match</h2>
          <ol className="docs-list">
            <li>Open the game and pick a mode. No setup is needed for the demo paths.</li>
            <li><strong>Friend:</strong> Operator A creates a room and sends the invite link; Operator B opens it and joins. Joining draws the first challenge.</li>
            <li><strong>Pass and play:</strong> the page funds two demo wallets and hands the device over after each move.</li>
            <li><strong>Ghost:</strong> you play Operator A; the bot plays Operator B with a public rule.</li>
          </ol>
          <div className="docs-callout"><strong>Each move is a real Sepolia transaction.</strong> A private read takes a few seconds; a lock or settlement can take 15–60 seconds. Keep the page open.</div>
        </section>

        <section className="docs-section" id="verify">
          <h2>Verify a receipt</h2>
          <p>The independent checker reads Sepolia directly, re-decrypts every handle through the Zama network, and recomputes the score from the rules — no website involved.</p>
          <pre className="docs-code"><code>{`cd checker && npm install && npx tsx src/check.ts <roomId>`}</code></pre>
          <p>Expected output ends with <code>ALL CHECKS PASSED</code> and <code>Rating recomputed X/6, stored X/6</code>.</p>
          <div className="docs-callout">
            <strong>Troubleshooting.</strong>
            <ul className="docs-list">
              <li><strong>“pruned history unavailable”</strong> — the public RPC prunes old logs. The checker and receipt read events from the Tenderly Sepolia gateway instead.</li>
              <li><strong>Relayer / decryption timeout</strong> — a freshly granted ACL can take a few seconds to reach the decryption network. Retry; the checker and receipt both back off and retry automatically.</li>
              <li><strong>Nothing to settle</strong> — the challenge may already be settled by the other player. The checker skips already-revealed challenges.</li>
            </ul>
          </div>
          <p>You can also verify a finished match in the browser: open its <Link href="/receipt?room=2">receipt</Link> and use the <em>Check this round</em> drawer, which recomputes the score and re-runs the public decryption live.</p>
        </section>

        <section className="docs-section" id="reads">
          <h2>Who can read what</h2>
          <div className="docs-table">
            <table>
              <thead><tr><th>Value</th><th>Who can read it</th><th>Becomes public</th></tr></thead>
              <tbody>
                <tr><td>Player A&apos;s four signals</td><td>A&apos;s wallet only</td><td>When the challenge ends</td></tr>
                <tr><td>Player B&apos;s four signals</td><td>B&apos;s wallet only (nobody for Ghost)</td><td>When the challenge ends</td></tr>
                <tr><td>The shared column</td><td>Nobody (computed under encryption)</td><td>Implied by both sets, at the end</td></tr>
                <tr><td>Each locked choice</td><td>The player who made it</td><td>When the challenge ends</td></tr>
                <tr><td>Connected or not</td><td>Everyone, with a KMS proof</td><td>Right after both lock</td></tr>
                <tr><td>Clues, wallets, timing</td><td>Everyone</td><td>Immediately</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="docs-section" id="trust">
          <h2>Trust model</h2>
          <ul className="docs-list">
            <li>Decryptions are authenticated by signatures from Zama&apos;s key management network and checked onchain with <code>FHE.checkSignatures</code>.</li>
            <li>The proof authenticates the decrypted value, not the quality of the onchain randomness; nothing proves what anyone said out loud.</li>
            <li>No anti-collusion or Sybil claim. Wallets, timing, room membership and phase are public. The clue rule is a rule of the game.</li>
            <li>Completed gameplay values are permanently public on Sepolia.</li>
            <li>An unfinished room can be closed by anyone after the mover&apos;s ten minutes. Closing opens no secret; once disclosure starts, settlement can be retried by anyone, forever.</li>
            <li>All keys are gitignored and never committed. There is no admin, owner or upgrade path, and no token or fee.</li>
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
