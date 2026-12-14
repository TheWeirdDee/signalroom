import Link from "next/link";
import { RecentMatches } from "@/components/RecentMatches";
import { ConsoleDemo } from "@/components/ConsoleDemo";
import { TrainingRound } from "@/components/TrainingRound";
import { TuneScene } from "@/components/TuneScene";
import { SAMPLE_ROOM } from "@/lib/config";

const WORD = (w: string, i: number, accent = false) => (
  <span className="word" key={i}>
    <span className={accent ? "accent" : undefined} style={{ "--w": i } as any}>{w}&nbsp;</span>
  </span>
);

export default function Home() {
  const line1 = ["You", "see", "four", "signals."];
  const line2 = ["Your", "partner", "sees", "four", "others."];

  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-top">
          <div className="hero-grain" aria-hidden />
          <div className="hero-copy">
            <a className="hero-pill" href="/how">
              <span className="dot" /> Live on Sepolia, encrypted with Zama FHE <span className="arrow">→</span>
            </a>
            <h1 id="hero-title" className="hero-title">
              <span className="line">{line1.map((w, i) => WORD(w, i))}</span>
              <span className="line">{line2.map((w, i) => WORD(w, i + 4))}</span>
              <span className="line">
                {WORD("One", 9, true)}{WORD("frequency", 10, true)}{WORD("works", 11)}{WORD("for", 12)}{WORD("both.", 13)}
              </span>
            </h1>
            <p className="hero-lead">You and a friend each get four secret signals. Trade one clue each, then try to pick the same one — without ever showing your screen.</p>
            <div className="hero-actions">
              <Link className="btn btn-light" href="#practice">Try a practice round <span className="arrow">→</span></Link>
              <Link className="btn btn-signal" href="/new?mode=friend">Play with a friend <span className="arrow">→</span></Link>
              <Link className="btn btn-ghost" href="/new?mode=ghost">Practice with Ghost</Link>
              <Link className="btn btn-ghost" href="/pass">Pass and play</Link>
            </div>
            <p className="hero-fine">Use your own Sepolia wallet, or a funded demo wallet when demo funding is available. New here? Try the worked example under How it works.</p>
          </div>
        </div>
        <div className="work">
          <div className="work-frame">
            <ConsoleDemo />
          </div>
        </div>
      </section>

      <section className="section" id="practice" style={{ paddingTop: 40 }}>
        <div className="wrap">
          <TrainingRound />
        </div>
      </section>

      <section className="section" aria-labelledby="how-h">
        <div className="wrap">
          <div className="section-head">
            <p className="kicker" data-enter>How a round plays</p>
            <h2 className="h2" id="how-h" data-enter style={{ "--enter-i": 1 } as any}>Three challenges. Two tries each. One shared secret.</h2>
            <p className="lede" data-enter style={{ "--enter-i": 2 } as any}>The contract deals each of you a private set of four frequencies. Exactly one column is live for both of you — and only you can read yours.</p>
          </div>
          <div className="steps">
            <div className="step-card" data-enter style={{ "--enter-i": 0 } as any}>
              <span className="n">01</span>
              <h3>Deal, in secret</h3>
              <p>The contract draws both signal sets with onchain randomness. Each operator&apos;s wallet can decrypt only its own four.</p>
            </div>
            <div className="step-card" data-enter style={{ "--enter-i": 1 } as any}>
              <span className="n">02</span>
              <h3>One clue each</h3>
              <p>Operator A may say “upper” or “lower”. Operator B may say “left half” or “right half”. That&apos;s all the channel carries.</p>
            </div>
            <div className="step-card" data-enter style={{ "--enter-i": 2 } as any}>
              <span className="n">03</span>
              <h3>Lock, then reveal</h3>
              <p>Both lock a frequency in secret. Same one means connected — two points. When the challenge ends, everything opens with a proof.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="why-h">
        <div className="wrap">
          <div className="section-head">
            <p className="kicker" data-enter>Why encryption matters</p>
            <h2 className="h2" id="why-h" data-enter style={{ "--enter-i": 1 } as any}>On a transparent chain, this game cannot exist.</h2>
            <p className="lede" data-enter style={{ "--enter-i": 2 } as any}>If either set of signals were public, the puzzle would solve itself. The protocol is the dealer — not a server, not us, not the players.</p>
          </div>
          <div className="split">
            <div className="tbl dark" data-enter style={{ "--enter-i": 0 } as any}>
              <h3>Stays encrypted</h3>
              <ul>
                <li><span className="mark">✓</span> Your four frequencies <span className="tag">your wallet only</span></li>
                <li><span className="mark">✓</span> Their four frequencies <span className="tag">their wallet only</span></li>
                <li><span className="mark">✓</span> The shared column <span className="tag">hidden until reveal</span></li>
                <li><span className="mark">✓</span> Every locked choice <span className="tag">until it ends</span></li>
              </ul>
            </div>
            <div className="tbl light" data-enter style={{ "--enter-i": 1 } as any}>
              <h3>Only ever public</h3>
              <ul>
                <li><span className="mark">✓</span> Connected, or not <span className="tag">with a KMS proof</span></li>
                <li><span className="mark">✓</span> Clues, wallets, timing <span className="tag">by design</span></li>
                <li><span className="mark">✓</span> The finished transcript <span className="tag">after the challenge</span></li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="live-h">
        <div className="wrap-wide">
          <div className="console">
            <div className="console-top">
              <div>
                <p className="kicker" data-enter>Illustrated example</p>
                <h2 className="h2" id="live-h" data-enter style={{ "--enter-i": 1 } as any}>Deal, clue, lock, verified.</h2>
                <p data-enter style={{ "--enter-i": 2 } as any}>This fixed illustration walks through a real round&apos;s steps. In the live game, each step is a real Sepolia transaction whose result is decrypted by the Zama network and checked onchain — not computed in either browser.</p>
              </div>
              <div data-enter style={{ "--enter-i": 3 } as any}>
                <Link className="btn btn-light" href={`/receipt?room=${SAMPLE_ROOM}`}>Inspect a finished round <span className="arrow">→</span></Link>
              </div>
            </div>
            <div className="con-stage" data-enter="scale" style={{ "--enter-i": 0 } as any}>
              <div className="con-glow" aria-hidden />
              <div className="con-lift">
                <ConsoleDemo />
              </div>
            </div>
          </div>
        </div>
      </section>

      <RecentMatches />
      <TuneScene />

      <section className="section" aria-labelledby="check-h">
        <div className="wrap">
          <div className="section-head">
            <p className="kicker" data-enter>Verifiable, end to end</p>
            <h2 className="h2" id="check-h" data-enter style={{ "--enter-i": 1 } as any}>Don&apos;t take our word for it.</h2>
            <p className="lede" data-enter style={{ "--enter-i": 2 } as any}>The contract is source-verified on Sepolia. An independent checker re-reads the chain, re-decrypts every value through the Zama network, and recomputes the score from the rules.</p>
          </div>
          <div className="center" data-enter style={{ "--enter-i": 0 } as any}>
            <Link className="link" href={`/receipt?room=${SAMPLE_ROOM}`}>Check a finished round <span className="arrow">→</span></Link>
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingBottom: 140 }} aria-labelledby="play-h">
        <div className="wrap">
          <div className="section-head">
            <p className="kicker" data-enter>Ready to play</p>
            <h2 className="h2" id="play-h" data-enter style={{ "--enter-i": 1 } as any}>Grab a friend, or go solo.</h2>
          </div>
          <div className="steps">
            <div className="step-card" data-enter style={{ "--enter-i": 0 } as any}>
              <h3>Play with a friend</h3>
              <p>Send an invite link. Play on a call, on two devices, with real secrecy.</p>
              <Link className="btn btn-dark" href="/new?mode=friend">Start a room <span className="arrow">→</span></Link>
            </div>
            <div className="step-card" data-enter style={{ "--enter-i": 1 } as any}>
              <h3>Pass and play</h3>
              <p>Two people, one phone. The screen asks you to hand the device over.</p>
              <Link className="btn btn-dark" href="/pass">Pass the device <span className="arrow">→</span></Link>
            </div>
            <div className="step-card" data-enter style={{ "--enter-i": 2 } as any}>
              <h3>Practice with Ghost</h3>
              <p>Practice solo against an onchain bot whose hand is encrypted during play.</p>
              <Link className="btn btn-dark" href="/new?mode=ghost">Play solo <span className="arrow">→</span></Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
