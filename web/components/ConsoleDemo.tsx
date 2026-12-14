"use client";
import { useEffect, useState } from "react";

const STEPS = ["Deal the secret signals", "Exchange one clue each", "Lock a frequency in secret", "Check the connection", "Reveal the transcript with a proof"];
const A = [0, 1, 0, 1]; // row bit per column: 0 = upper, 1 = lower
const B = [1, 1, 1, 0];
const SHARED_COL = 1; // the only column where A and B agree

function Half({ mask, label, connected }: { mask: number[]; label: string; connected: boolean }) {
  return (
    <div className="half">
      <span className="who">{label}</span>
      {[0, 1].map((row) => (
        <div className="freqrow" key={row}>
          {mask.map((bit, col) => {
            const active = bit === row;
            const both = connected && active && col === SHARED_COL;
            return <span key={col} className={`cell ${both ? "both" : active ? "lit" : ""}`}>{col + 1}</span>;
          })}
        </div>
      ))}
    </div>
  );
}

export function ConsoleDemo() {
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setPhase((p) => (p >= STEPS.length ? 0 : p + 1)), 1250);
    return () => clearInterval(t);
  }, []);
  const connected = phase >= 4;

  return (
    <div className="conwin" aria-hidden>
      <aside className="con-rail">
        <div className="con-lights"><i /><i /><i /></div>
        <div className="rl">Signal Room</div>
        <div className="row is-on"><span>New round</span></div>
        <div className="row"><span>Pass and play</span></div>
        <div className="row"><span>Play the Ghost</span></div>
        <div className="rl" style={{ marginTop: 8 }}>Room #42</div>
        <div className="row is-on"><span>Operator A</span><span className="spin" /></div>
        <div className="row"><span>Operator B</span></div>
      </aside>

      <div className="con-main">
        <div className="con-bar"><b>Example room</b> · Challenge 1 of 3 <span className="pill">illustration</span></div>
        <div className="con-body">
          <div className="consignal">
            <Half mask={A} label="Operator A sees" connected={connected} />
            <Half mask={B} label="Operator B sees" connected={connected} />
          </div>
          <div className="con-log">
            {STEPS.map((s, i) => (
              <div key={i} className={`step ${i < phase ? "done" : ""}`}>
                <span className="ico">
                  {i === phase && <span className="ring" />}
                  <span className="check">✓</span>
                </span>
                <span className="lbl">{s}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="con-panel">
        <div className="con-bar"><b>Transcript</b> <span className="pill">public</span></div>
        <pre className="transcript">
          {`room #42 · sepolia
challenge 1 of 3
signal A  0b1010
signal B  0b0101
choice A  3
choice B  3
result    ${connected ? "connected" : "checking…"}
points    ${connected ? "2" : "—"}`}
        </pre>
      </div>
    </div>
  );
}
