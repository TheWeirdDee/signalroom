import Link from "next/link";
import { SAMPLE_ROOM } from "@/lib/config";
import { FrequencyGrid } from "@/components/FrequencyGrid";

export default function Home() {
  return (
    <div className="landing">
      <section className="hero">
        <p className="eyebrow">A cooperative puzzle for two</p>
        <h1>You see four signals. Your partner sees four others. Exactly one frequency works for both.</h1>
        <p className="lead">Each of you gets one tiny clue to send. Then you both choose, without showing your screens. Three challenges, two tries each, a rating out of 6.</p>
        <div className="cta">
          <Link className="btn primary big" href="/new?mode=friend">Play with a friend<small>Send an invite link, play on a call</small></Link>
          <Link className="btn big" href="/pass">Pass and play<small>Two people, one device</small></Link>
          <Link className="btn big" href="/new?mode=ghost">Play the Ghost<small>Solo, against an onchain bot</small></Link>
        </div>
        <p className="tiny muted">Demo mode: every option works without a crypto wallet. The page makes labelled demo wallets on the Sepolia test network and covers their gas.</p>
      </section>

      <section className="how-short" aria-labelledby="how-h">
        <h2 id="how-h">How to win, in 20 seconds</h2>
        <ol>
          <li><strong>Eight frequencies</strong> sit in four columns, an upper and a lower in each. You have one lit per column. So does your partner.</li>
          <li>In every column but one, your partner holds the <em>opposite</em> row. The one where you match is the connection.</li>
          <li><strong>Operator A</strong> may only say “upper row” or “lower row”. <strong>Operator B</strong> may only say “left half” or “right half”.</li>
          <li>Both lock a frequency in secret. Same one = connected. First try 2 points, second try 1.</li>
        </ol>
        <div className="example">
          <FrequencyGrid mask={0b0110} size="sm" caption="Example: what one operator might see. Lit = ON." />
        </div>
      </section>

      <section className="why" aria-labelledby="why-h">
        <h2 id="why-h">Why nobody can cheat by peeking</h2>
        <p>The contract deals the signals with encrypted randomness on Sepolia using Zama&apos;s FHE. Each operator&apos;s wallet can decrypt only its own four. Choices are encrypted on your device. During a challenge the only thing ever published is “connected” or “not”. When a challenge ends, everything is opened with a proof so anyone can recheck the score.</p>
        <p><Link href={`/receipt?room=${SAMPLE_ROOM}`}>Inspect a finished live round →</Link></p>
      </section>
    </div>
  );
}
