import Link from "next/link";
import { CONTRACT, addrUrl, REPO_URL } from "@/lib/config";

export const metadata = {
  title: "Docs — Signal Room",
  description: "How Signal Room works, who can read what, and how to run, verify and check it yourself.",
};

export default function Docs() {
  return (
    <div className="prose">
      <Link className="back" href="/">← Signal Room</Link>
      <h1>Documentation</h1>
      <p>A cooperative two-player puzzle that only exists because the chain keeps its state encrypted. Each operator is dealt four secret frequencies; exactly one is live for both. One clue each, then both lock a frequency in secret. Three challenges, two attempts each, a synchronization rating out of six.</p>

      <h2>Quickstart</h2>
      <p>Open <Link href="/">the game</Link> and pick a mode. No wallet is needed — the site makes two demo wallets on Sepolia and covers their gas. For a two-device game, one player creates a room and sends the invite link.</p>
      <ul>
        <li><Link href="/new?mode=friend">Play with a friend</Link> — two devices, a shared invite link.</li>
        <li><Link href="/pass">Pass and play</Link> — two people, one phone.</li>
        <li><Link href="/new?mode=ghost">Play the Ghost</Link> — solo, against an onchain bot.</li>
      </ul>

      <h2>The rules</h2>
      <ol>
        <li>Eight frequencies sit in four columns, an upper and a lower in each. Each operator has exactly one lit per column.</li>
        <li>Exactly one frequency is lit for both operators. In the other three columns they hold opposite rows.</li>
        <li>Operator A may say only “upper row” or “lower row”. Operator B may say only “left half” or “right half”.</li>
        <li>Both lock a frequency in secret. The same one connects. A miss tells you nothing about whose pick was wrong, and you get one more try with the same signals.</li>
        <li>Two points for a first-try connection, one for a second, zero otherwise. Rating out of six.</li>
        <li>When a challenge ends, its signals and choices are opened with a KMS proof so anyone can recheck the score.</li>
      </ol>

      <h2>Who can read what</h2>
      <table>
        <thead><tr><th>Value</th><th>Who can read it</th><th>When it becomes public</th></tr></thead>
        <tbody>
          <tr><td>Operator A&apos;s four signals</td><td>Operator A&apos;s wallet only</td><td>When the challenge ends</td></tr>
          <tr><td>Operator B&apos;s four signals</td><td>Operator B&apos;s wallet only (nobody for Ghost)</td><td>When the challenge ends</td></tr>
          <tr><td>The shared column</td><td>Not directly disclosed; inference is possible</td><td>Implied by both sets when the challenge ends</td></tr>
          <tr><td>Each locked choice</td><td>The player who made it</td><td>When the challenge ends</td></tr>
          <tr><td>Connected or not</td><td>Everyone, with a KMS proof</td><td>Right after both lock</td></tr>
          <tr><td>Clues, wallets, timing, phase</td><td>Everyone</td><td>Immediately</td></tr>
        </tbody>
      </table>

      <h2>Run it yourself</h2>
      <pre><code>{`# contracts
cd contracts && npm install && npm test

# website
cd web && npm install && npm run build

# independent checker (reads Sepolia, no website)
cd checker && npm install && npx tsx src/check.ts 2`}</code></pre>
      <p>Pinned versions: Solidity 0.8.27, <code>@fhevm/solidity</code> 0.11.1, <code>@zama-fhe/sdk</code> 3.9.2, Next.js 16, React 19, viem 2.</p>

      <h2>Independent checker</h2>
      <p><code>checker/src/check.ts</code> reads Sepolia directly, asks the Zama network to re-decrypt every handle the contract opened, compares the values with what the contract stored, and recomputes shared frequencies, attempts, points and the rating from the rules.</p>
      <pre><code>{`cd checker && npx tsx src/check.ts 2   # ALL CHECKS PASSED
cd checker && npx tsx src/check.ts 5   # ALL CHECKS PASSED (Ghost)`}</code></pre>

      <h2>Trust assumptions</h2>
      <ul>
        <li>Decryptions are authenticated by signatures from Zama&apos;s key management network and checked onchain with <code>FHE.checkSignatures</code>.</li>
        <li>The proof does not show the quality of the onchain randomness, and nothing proves what anyone said out loud.</li>
        <li>No anti-collusion or Sybil claim: wallets, timing, room membership and phase are public.</li>
        <li>Completed gameplay values are permanently public on Sepolia.</li>
      </ul>

      <h2>Contract</h2>
      <p>Deployed and source-verified on Sepolia (chain 11155111): <a href={addrUrl(CONTRACT)}>{CONTRACT}</a>. Source: <a href={REPO_URL}>github.com/TheWeirdDee/signalroom</a>.</p>
    </div>
  );
}
