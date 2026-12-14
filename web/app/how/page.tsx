import Link from "next/link";
import { TrainingRound } from "@/components/TrainingRound";
import { CONTRACT, addrUrl, REPO_URL } from "@/lib/config";

export const metadata = {
  title: "How it works — Signal Room",
  description: "Signal Room explained: the board, your secret signals, the one shared frequency, the clues, and how scoring works.",
};

const SECTIONS = [
  ["overview", "Overview"],
  ["board", "The board"],
  ["challenge", "A challenge, step by step"],
  ["clues", "Reading the clues"],
  ["scoring", "Scoring"],
  ["ghost", "Practice with Ghost"],
  ["reads", "Who can read what"],
  ["why", "Why it's encrypted"],
  ["trust", "Trust & limits"],
];

export default function How() {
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
        <a className="docs-nav-cta btn btn-dark" href="/new?mode=friend">Play now</a>
      </aside>

      <article className="docs-body">
        <header className="docs-head">
          <p className="kicker">How it works</p>
          <h1>Two secret hands, one shared frequency.</h1>
          <p className="docs-lede">You and a partner each get a private set of four frequencies. Exactly one of them is live for both of you. Your job is to find it together — using only a couple of tiny clues and a secret, encrypted choice.</p>
        </header>

        <section className="docs-section" id="overview">
          <h2>Overview</h2>
          <p>Signal Room is a <strong>cooperative</strong> two-player puzzle. There is no winner and no loser — you either sync up and score, or you miss and try again. A match is <strong>three challenges</strong>, and each challenge is a fresh puzzle with newly dealt secret signals.</p>
          <div className="docs-callout">
            <strong>The idea in one sentence.</strong> You each see four secret frequencies. Exactly one is the same for both of you. Swap one small clue each, then both lock the frequency you think you share. If you both pick the same one, you connect.
          </div>
        </section>

        <section className="docs-section" id="board">
          <h2>The board</h2>
          <p>There are <strong>eight frequencies</strong>, arranged in <strong>four columns</strong>. Each column has two positions — an <strong>upper</strong> and a <strong>lower</strong>.</p>
          <div className="docs-callout">
            <strong>The layout.</strong> Four columns (1 to 4), each with an upper row (1U, 2U, 3U, 4U) and a lower row (1L, 2L, 3L, 4L). That&apos;s eight frequencies in total.
          </div>
          <p>Each operator is dealt <strong>exactly one lit frequency per column</strong> — so you always have four lit, one in every column. Your partner also has four, but they are different from yours.</p>
          <p>Because you each have one per column, the only question in any column is: <em>are we on the same row, or opposite rows?</em></p>
        </section>

        <section className="docs-section" id="challenge">
          <h2>A challenge, step by step</h2>
          <ol className="docs-list">
            <li><strong>Deal.</strong> The contract draws two secret hands with onchain randomness. During play, each wallet can decrypt only its own four frequencies. Once the challenge ends, the transcript becomes public.</li>
            <li><strong>Look at your hand.</strong> Open your private terminal to see which four frequencies are lit for you. Keep the screen to yourself.</li>
            <li><strong>One clue each.</strong> Operator A sends a clue first, then Operator B. The clues are public and restricted — they are the only structured information you are allowed to pass.</li>
            <li><strong>Lock in secret.</strong> Both players pick one of their lit frequencies and lock it, encrypted on their own device. Neither sees the other&apos;s choice.</li>
            <li><strong>Connect, or retry.</strong> If you both chose the same frequency, you connect. If not, you learn only that it failed — not whose pick was wrong — and you get one more attempt with the same signals.</li>
            <li><strong>Reveal.</strong> When the challenge ends, both hands and both choices are opened with a cryptographic proof so anyone can verify the score.</li>
          </ol>
        </section>

        <section className="docs-section" id="clues">
          <h2>Reading the clues</h2>
          <p>This is the part people get stuck on, so let&apos;s make it concrete.</p>
          <p>Exactly <strong>one column</strong> is the same for both of you. In the other three columns you hold <strong>opposite rows</strong>. The whole puzzle is finding <em>which column</em> matches, without ever seeing the other person&apos;s hand.</p>
          <p>The clues are fixed by role:</p>
          <ul className="docs-list">
            <li><strong>Operator A</strong> may say only <strong>“upper row”</strong> or <strong>“lower row”</strong>.</li>
            <li><strong>Operator B</strong> may say only <strong>“left half”</strong> (columns 1–2) or <strong>“right half”</strong> (columns 3–4).</li>
          </ul>
          <p>These clues let the two of you share just enough information to locate the shared column — but not enough for anyone outside to solve it. A worked example follows below.</p>
          <div className="docs-callout">
            <strong>A concrete worked example.</strong> You (Operator A) see <strong>1U, 2L, 3U, 4L</strong> lit. Your partner (B) sees <strong>1L, 2L, 3L, 4U</strong>. Walk down the columns: in column 1 you&apos;re upper and they&apos;re lower (opposite); column 2 you&apos;re both lower (<strong>match</strong>); column 3 upper vs lower (opposite); column 4 lower vs upper (opposite). The shared frequency is <strong>2L</strong>. The clues exist to let you reach exactly this conclusion together, in secret.
          </div>
          <p>You can also talk outside the game on a call — that&apos;s allowed and expected. The clues are the structured part; the contract can&apos;t see what you say out loud.</p>
          <div id="practice"><TrainingRound /></div>
        </section>

        <section className="docs-section" id="scoring">
          <h2>Scoring</h2>
          <ul className="docs-list">
            <li><strong>2 points</strong> — you connect on the first attempt.</li>
            <li><strong>1 point</strong> — you connect on the second attempt.</li>
            <li><strong>0 points</strong> — you miss both attempts.</li>
          </ul>
          <p>Three challenges make a match, so the best possible score is <strong>6/6</strong> — your <strong>synchronization rating</strong>. A failed first attempt keeps both choices sealed, so neither of you learns whether your partner was the one who was wrong.</p>
        </section>

        <section className="docs-section" id="ghost">
          <h2>Practice with Ghost</h2>
          <p><strong>Ghost</strong> is an onchain bot that plays Operator B so you can practice solo. During play its hand is readable by no one — not even you. Its rule is public and honest:</p>
          <div className="docs-callout">
            <strong>Ghost&apos;s rule.</strong> It always picks the <strong>lowest-numbered</strong> frequency that is live for both of you, and its clue truthfully names the half that frequency is in.
          </div>
          <p>Because Ghost tells you the correct half, solo play is a gentle introduction: try each of the two columns in that half and you are guaranteed to connect within two attempts. It is training, not the full two-player deduction.</p>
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

        <section className="docs-section" id="why">
          <h2>Why it&apos;s encrypted</h2>
          <p>If both hands were public, either player could compute the shared frequency and the puzzle would vanish. The contract deals the signals itself with encrypted randomness, so there is no human dealer and the deployer has no special read permission. Each wallet can decrypt only its own hand.</p>
          <p>During a challenge, the only thing published is <strong>“connected” or “not”</strong>. Everything else — the hands, the choices, the shared column — stays encrypted until the challenge ends and is then opened with a proof anyone can check.</p>
        </section>

        <section className="docs-section" id="trust">
          <h2>Trust &amp; limits</h2>
          <ul className="docs-list">
            <li>Decryptions are authenticated by Zama&apos;s key management network and checked onchain with <code>FHE.checkSignatures</code>.</li>
            <li>The proof does not show the quality of the randomness, and nothing proves what anyone said out loud.</li>
            <li>No anti-collusion or Sybil claim: two people can always talk, and the clue rule is a rule of the game, not something the contract can police.</li>
            <li>Pass-and-play keeps both demo wallets in one browser tab; its curtain protects against glances only.</li>
            <li>Completed gameplay values are permanently public on Sepolia.</li>
            <li>An unfinished room can be closed by anyone after the mover&apos;s ten minutes. Closing opens no secret; once opening starts, settlement can be retried by anyone, forever.</li>
          </ul>
          <div className="docs-callout"><strong>No stakes.</strong> There is no token, no fee and no prize. You only need Sepolia test ETH for gas — and demo wallets get it from the site.</div>
          <p><a href={addrUrl(CONTRACT)} target="_blank" rel="noreferrer">View the contract</a> · <a href={REPO_URL} target="_blank" rel="noreferrer">Source and checker</a></p>
        </section>
      </article>
    </div>
  );
}
