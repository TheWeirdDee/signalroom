import Link from "next/link";
import { TrainingRound } from "@/components/TrainingRound";

export const metadata = {
  title: "How it works",
  description: "Signal Room explained: the board, your secret signals, the one shared frequency, the clues, and how scoring works.",
};

const SECTIONS = [
  ["practice", "Try a practice connection"],
  ["board", "The board"],
  ["challenge", "A challenge, step by step"],
  ["clues", "Reading the clues"],
  ["scoring", "Scoring"],
  ["ghost", "Practice with Ghost"],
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
          <p className="docs-lede">You and a partner each get a private set of four frequencies. Exactly one of them is live for both of you. Your job is to find it together, using only a couple of tiny clues and a secret, encrypted choice.</p>
        </header>

        <section className="docs-section" id="practice">
          <TrainingRound />
        </section>

        <section className="docs-section" id="board">
          <h2>The board</h2>
          <p>There are <strong>eight frequencies</strong> in <strong>four columns</strong>. Each column has an <strong>upper</strong> and a <strong>lower</strong> position — so column 1 has 1U and 1L, column 2 has 2U and 2L, and so on.</p>
          <p>Each operator is dealt <strong>exactly one lit frequency per column</strong>, so you always have four lit. Your partner also has four, but they are different from yours.</p>
          <div className="docs-callout">
            <strong>Why the puzzle exists.</strong> If both hands were public, either player could line them up and read off the answer. Here the contract deals the signals itself with encrypted randomness, so there is no human dealer and each wallet can decrypt only its own hand. That is what makes the game possible on a public chain.
          </div>
        </section>

        <section className="docs-section" id="challenge">
          <h2>A challenge, step by step</h2>
          <ol className="docs-list">
            <li><strong>Deal.</strong> The contract draws two secret hands. During play, each wallet can decrypt only its own four frequencies.</li>
            <li><strong>Look at your hand.</strong> Open your private terminal to see which four are lit for you. Keep the screen to yourself.</li>
            <li><strong>One clue each.</strong> Operator A sends a clue first, then Operator B. The clues are public and restricted.</li>
            <li><strong>Lock in secret.</strong> Both pick one of their lit frequencies and lock it, encrypted on their own device.</li>
            <li><strong>Connect, or retry.</strong> Same pick means connected. Otherwise you learn only that it failed — not whose pick was wrong — and get one more attempt with the same signals.</li>
            <li><strong>Reveal.</strong> When the challenge ends, both hands and both choices open with a proof so anyone can verify the score.</li>
          </ol>
        </section>

        <section className="docs-section" id="clues">
          <h2>Reading the clues</h2>
          <p>This is the part people get stuck on, so here are two worked examples.</p>
          <p>The clue words are fixed by role: <strong>Operator A</strong> may say only <strong>“upper row”</strong> or <strong>“lower row”</strong>; <strong>Operator B</strong> may say only <strong>“left half”</strong> (columns 1–2) or <strong>“right half”</strong> (columns 3–4). What those words <em>mean</em> is up to the two of you — the game only restricts the vocabulary, not the strategy.</p>

          <div className="docs-callout">
            <strong>Example 1 — the clue pins it down.</strong> You see <strong>1U, 2L, 3U, 4L</strong>. You say “lower row” (the shared column is on the lower for you). Your partner replies “left half”. In the left half you have 1U and 2L — only <strong>2L</strong> is on the lower row, so you lock 2L. One answer, first try.
          </div>
          <div className="docs-callout">
            <strong>Example 2 — the clue leaves two reasonable picks.</strong> This time you see <strong>1L, 2L, 3U, 4U</strong>. You say “lower row”, they reply “left half”. In the left half both your signals are lower — <strong>1L and 2L</strong>. You cannot tell which is shared, so you pick one, and use your second attempt for the other if it misses. That is exactly what the second attempt is for.
          </div>

          <p>How much can you talk? You can talk freely on a call — the contract cannot see what you say out loud. The challenge survives as long as you do not literally describe your hand (“I have 2L lit”). The clues plus reasonable side conversation keep the deduction real.</p>
        </section>

        <section className="docs-section" id="scoring">
          <h2>Scoring</h2>
          <ul className="docs-list">
            <li><strong>2 points</strong> — connect on the first attempt.</li>
            <li><strong>1 point</strong> — connect on the second attempt.</li>
            <li><strong>0 points</strong> — miss both attempts.</li>
          </ul>
          <p>Three challenges make a match, so the best possible score is <strong>6/6</strong> — your synchronization rating. A failed first attempt keeps both choices sealed, so neither of you learns whose pick was wrong.</p>
        </section>

        <section className="docs-section" id="ghost">
          <h2>Practice with Ghost</h2>
          <p><strong>Ghost</strong> is an onchain bot that plays Operator B so you can practice solo. During play its hand is readable by no one — not even you. Its rule is public and honest: it always picks the only shared frequency and truthfully names the half it is in.</p>
          <div className="docs-callout">
            <strong>How to win against Ghost.</strong> Its half-clue narrows the answer to two columns. Try one of your lit signals in that half; if it misses, try the other column. You connect within two attempts every time — which is why Ghost is training, not the full two-player deduction.
          </div>
          <p>For the full rules and the trust model, see <Link href="/docs">the docs</Link>.</p>
        </section>
      </article>
    </div>
  );
}
