"use client";
import { useState } from "react";
import { FrequencyGrid } from "./FrequencyGrid";
export function TrainingRound() {
  const [step, setStep] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [choice, setChoice] = useState<number | null>(null);
  return <section className="panel" aria-labelledby="practice-title">
    <h2 id="practice-title">Try a practice connection</h2>
    <p>This illustration shows both hands to teach the rules. It uses fixed example signals, no wallet, and no chain transactions. Real matches keep the other hand hidden until disclosure.</p>
    <p>Operator A holds 1U, 2L, 3U, 4L. Operator B holds 1L, 2L, 3L, 4U. Their only shared frequency is <strong>2L</strong>.</p>
    {step === 0 && <><p>A sends a row clue. For this worked example, tell B to look at the lower row.</p><button className="btn" onClick={() => { setStep(1); setFeedback("A said lower row. Now B narrows the search to a half."); }}>Send “lower row”</button></>}
    {step === 1 && <><p>B sees that 2L is in the left half. Send that clue back.</p><button className="btn" onClick={() => { setStep(2); setFeedback("B said left half. A has only one lit lower frequency in that half: 2L."); }}>Send “left half”</button></>}
    {step === 2 && <><p>Playing as A, choose the lit frequency consistent with both clues.</p><FrequencyGrid mask={10} selected={choice} onSelect={f => { setChoice(f); if (f === 3) { setStep(3); setFeedback("Connected! Both chose 2L. A real first-try connection earns two points."); } else setFeedback("That is one of A’s signals, but it does not fit both clues. Try lower row in the left half."); }} /></>}
    {step === 3 && <><p><strong>Connected: 2 points.</strong> This example has a uniquely helpful clue. Other deals require inference or a second attempt.</p><button className="btn" onClick={() => { setStep(0); setChoice(null); setFeedback(""); }}>Practice again</button> <a className="btn primary" href="/new?mode=ghost">Train against Ghost on Sepolia</a></>}
    <p role="status" aria-live="polite">{feedback}</p>
  </section>;
}
