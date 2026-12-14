"use client";
import Link from "next/link";
import type { Step } from "@/lib/actions";
import { txUrl } from "@/lib/config";
import { clueText, freqLong } from "@/lib/rules";
import type { Challenge } from "@/lib/chain";
import { FrequencyGrid } from "./FrequencyGrid";

export function StepList({ steps, title }: { steps: Step[]; title?: string }) {
  if (!steps.length) return null;
  return (
    <div className="steps" role="status" aria-live="polite">
      {title && <p className="steps-title">{title}</p>}
      <ol>
        {steps.map((s, i) => (
          <li key={i} className={`step ${s.state}`}>
            <span className="step-icon" aria-hidden>{s.state === "done" ? "✓" : s.state === "doing" ? <span className="spinner" /> : s.state === "error" ? "!" : "·"}</span>
            <span className="step-label">
              {s.label}
              {s.ms !== undefined && s.state === "done" && <span className="muted"> · {(s.ms / 1000).toFixed(1)} s</span>}
              {s.tx && <> · <a href={txUrl(s.tx)} target="_blank" rel="noreferrer">transaction</a></>}
              {s.detail && <small className={s.state === "error" ? "error" : "muted"}>{s.detail}</small>}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function ClueBoard({ c, ghost }: { c?: Challenge; ghost: boolean }) {
  return (
    <section className="clues" aria-label="Clues">
      <div className={`clue ${c?.clueA ? "set" : ""}`}>
        <span className="clue-who">Operator A</span>
        <span className="clue-text">{c?.clueA ? clueText(0, c.clueA) : "…"}</span>
        <span className="clue-hint">says a row</span>
      </div>
      <div className={`clue ${c?.clueB ? "set" : ""}`}>
        <span className="clue-who">{ghost ? "Ghost (bot)" : "Operator B"}</span>
        <span className="clue-text">{c?.clueB ? clueText(1, c.clueB) : "…"}</span>
        <span className="clue-hint">says a half</span>
      </div>
    </section>
  );
}

export function Readiness({ c, ghost }: { c: Challenge; ghost: boolean }) {
  const a = c.attempt;
  return (
    <div className="ready" aria-label="Who has locked">
      <span className={`ready-dot ${c.lockedA[a] ? "on" : ""}`}>Operator A {c.lockedA[a] ? "locked" : "choosing"}</span>
      <span className={`ready-dot ${ghost || c.lockedB[a] ? "on" : ""}`}>{ghost ? "Ghost locked (computed onchain)" : `Operator B ${c.lockedB[a] ? "locked" : "choosing"}`}</span>
    </div>
  );
}

export function ResultBanner({ connected, attempt, points, onNext }: { connected: boolean; attempt: number; points?: number; onNext?: () => void }) {
  return (
    <div className={`result ${connected ? "ok" : "fail"}`} role="alert">
      <div className="result-anim" aria-hidden>
        <span className="node" /><span className="wire" /><span className="node" />
      </div>
      <h2>{connected ? "Connection established" : "No connection"}</h2>
      <p>
        {connected
          ? `Both operators chose the same shared frequency on attempt ${attempt + 1}. ${points !== undefined ? `+${points} point${points === 1 ? "" : "s"}.` : ""}`
          : attempt === 0
            ? "The two choices did not meet. You do not learn whose was wrong. One more attempt with the same signals."
            : "Both attempts missed. This challenge scores 0."}
      </p>
      <p className="muted tiny">This verdict was decrypted by the Zama network and its proof checked by the contract. Neither browser computed it.</p>
      {onNext && <button className="btn primary" onClick={onNext}>Continue</button>}
    </div>
  );
}

export function RevealCard({ c, index, ghost }: { c: Challenge; index: number; ghost: boolean }) {
  const picks: { label: string; freq: number }[] = [];
  const tries = c.result[1] ? 2 : 1;
  for (let t = 0; t < tries; t++) {
    picks.push({ label: `A${t + 1}`, freq: c.clearSelA[t] });
    if (!ghost || t === 0) picks.push({ label: ghost ? "G" : `B${t + 1}`, freq: c.clearSelB[t] });
  }
  return (
    <article className="reveal-card">
      <header><h3>Challenge {index + 1}</h3><span className={`score s${c.points}`}>{c.points} / 2</span></header>
      <FrequencyGrid mask={c.clearMaskA} otherMask={c.clearMaskB} picks={picks} size="sm" />
      <p className="tiny">
        {(() => {
          const shared = [0, 1, 2, 3].find((k) => ((c.clearMaskA >> k) & 1) === ((c.clearMaskB >> k) & 1));
          return shared === undefined ? "" : `They shared ${freqLong(2 * shared + ((c.clearMaskA >> shared) & 1))}. `;
        })()}
        Clues: A “{clueText(0, c.clueA)}”, {ghost ? "Ghost" : "B"} “{clueText(1, c.clueB)}”.{" "}
        {Array.from({ length: tries }, (_, t) => `Attempt ${t + 1}: A ${freqLong(c.clearSelA[t])}, ${ghost ? "Ghost" : "B"} ${freqLong(c.clearSelB[t])} → ${c.result[t] === 1 ? "connected" : "missed"}`).join(". ")}.
      </p>
    </article>
  );
}

export function Notice({ kind = "info", children }: { kind?: "info" | "warn" | "error"; children: React.ReactNode }) {
  return <div className={`notice ${kind}`} role={kind === "error" ? "alert" : "note"}>{children}</div>;
}

export function Back() {
  return <Link className="back" href="/">← Signal Room</Link>;
}
