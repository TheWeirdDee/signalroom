"use client";
import { useEffect, useState } from "react";

const COLS = [0, 1, 2, 3];
const ROWS = ["UPPER", "LOWER"] as const;
const A = [0, 1, 0, 1]; // row per column: 0 = upper, 1 = lower
const B = [1, 1, 1, 0];
const SHARED = 1; // the only column where A and B agree (both lower)
const LABEL = (col: number, row: number) => `${col + 1}${ROWS[row][0]}`;

const STAGES = [
  { text: "The contract deals two secret hands — four frequencies each.", caption: "Nobody, not even us, can read them." },
  { text: "You see only your own four. They see only theirs.", caption: "Each wallet can decrypt just its own signals." },
  { text: "In exactly one column, you match. That's the connection.", caption: "Every other column is opposite." },
  { text: "One clue each narrows it down: a row, then a half.", caption: "“Lower row” + “left half” → column 2." },
  { text: "You both lock the frequency you share.", caption: "Encrypted on your device before it is sent." },
  { text: "Connected — and anyone can verify it onchain.", caption: "Decrypted with a proof, never by a browser." },
];

function OpGrid({ label, mask, visible, stage }: { label: string; mask: number[]; visible: boolean; stage: number }) {
  const shared = stage >= 2;
  const picked = stage >= 4;
  const connected = stage >= 5;
  return (
    <div className="demo-op">
      <span className="demo-op-label">{label}</span>
      {ROWS.map((rowName, row) => (
        <div className="demo-row" key={rowName}>
          <span className="demo-row-label">{rowName}</span>
          {COLS.map((col) => {
            const active = mask[col] === row;
            const isShared = active && shared && col === SHARED;
            const isPicked = active && picked && col === SHARED;
            const isConn = active && connected && col === SHARED;
            const cls = isConn ? "both" : isPicked || isShared ? "picked" : active && visible ? "lit" : "";
            return (
              <span key={col} className={`demo-cell ${cls}`}>
                <b>{LABEL(col, row)}</b>
                {isConn ? <small>CONNECT</small> : active && visible ? <small>ON</small> : ""}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function ConsoleDemo() {
  const [stage, setStage] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setStage(5); return; }
    const t = setInterval(() => setStage((s) => (s + 1) % STAGES.length), 3000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="demo">
      <span className="demo-tag">Illustrated example</span>
      <div className="demo-ops">
        <OpGrid label="Operator A · your screen" mask={A} visible={stage >= 1} stage={stage} />
        <OpGrid label="Operator B · their screen" mask={B} visible={stage >= 2} stage={stage} />
      </div>
      {stage >= 3 && (
        <div className="demo-clues">
          <span className="demo-clue">A says <b>lower row</b></span>
          <span className="demo-clue">B says <b>left half</b></span>
        </div>
      )}
      <p className="demo-caption" aria-live="polite">{STAGES[stage].text}</p>
      <p className="demo-sub">{STAGES[stage].caption}</p>
      <div className="demo-dots" aria-hidden>
        {STAGES.map((_, i) => <span key={i} className={i === stage ? "on" : ""} />)}
      </div>
    </div>
  );
}
