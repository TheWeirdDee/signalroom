"use client";
import Link from "next/link";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Hex } from "viem";
import { readChallenge, readRoom, readRoomLogs, explainError, type Challenge, type Room, type RoomLog } from "@/lib/chain";
import { publicDecrypt } from "@/lib/fhe";
import { CONTRACT, addrUrl, txUrl } from "@/lib/config";
import { Phase, PHASE_NAME, connects, ghostPick, ghostHalf, pointsFor } from "@/lib/rules";
import { short } from "@/lib/wallet";
import { Back, Notice, RevealCard } from "@/components/ui";

type Data = { room: Room; chs: Challenge[]; logs: RoomLog[] };

function Receipt() {
  const raw = useSearchParams().get("room");
  const id = raw && /^\d+$/.test(raw) ? BigInt(raw) : null;
  const [data, setData] = useState<Data>();
  const [err, setErr] = useState<string>();
  const [logsError, setLogsError] = useState<string>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (id === null) return;
    let active = true;
    setData(undefined); setErr(undefined); setLogsError(undefined);
    (async () => {
      try {
        const block = await (await import("@/lib/chain")).publicClient.getBlockNumber({ cacheTime: 0 });
        const room = await readRoom(id, block);
        if (room.phase === Phase.None) throw new Error(`Room #${id} does not exist.`);
        const n = room.phase === Phase.Waiting ? 0 : room.challengeIndex + 1;
        const chs = await Promise.all(Array.from({ length: n }, (_, i) => readChallenge(id, i, block)));
        if (!active) return;
        setData({ room, chs, logs: [] });
        try {
          const logs = await readRoomLogs(id, room.createdAt, room.phase === Phase.Finished);
          if (active) setData({ room, chs, logs });
        } catch (e) { if (active) setLogsError(explainError(e)); }
      } catch (e) { if (active) setErr(explainError(e)); }
    })();
    return () => { active = false; };
  }, [id, attempt]);

  if (id === null) return <div className="narrow"><Back /><Notice kind="error">No room number in this link.</Notice></div>;
  if (err) return <div className="narrow"><Back /><Notice kind="error">{err} <button className="btn" onClick={() => setAttempt(n => n + 1)}>Retry</button></Notice></div>;
  if (!data) return <div className="narrow"><p><span className="spinner" /> Reading room #{id.toString()} and its transactions from Sepolia…</p></div>;

  const { room, chs, logs } = data;
  const revealed = chs.filter((c) => c.revealed);
  return (
    <div className="wide receipt">
      <Back />
      <div className="receipt-paper">
        <p className="eyebrow">Match receipt · room #{id.toString()} · {room.ghost ? "solo with Ghost" : "two players"}</p>
        <h1>You connected · {room.rating}/6 points</h1>
        <p className="muted">{PHASE_NAME[room.phase]}. Player A {short(room.playerA)} · {room.ghost ? "Ghost" : `Player B ${short(room.playerB)}`}.</p>
      </div>
      {room.phase !== Phase.Finished && <Notice>This match is not finished. Only settled challenge transcripts are shown. Pending disclosures may already be publicly decryptable. <Link href={`/play?room=${id}`}>Open the room</Link></Notice>}

      {room.phase === Phase.Finished && <ShareCard room={room} chs={chs} />}

      {revealed.map((c, i) => <RevealCard key={i} c={c} index={i} ghost={room.ghost} />)}
      {revealed.length === 0 && <p>No settled challenge transcript is available yet. A pending disclosure may already be publicly decryptable.</p>}

      <section className="panel">
        <h2>What was never decrypted early</h2>
        <ul>
          <li>Each operator&apos;s four signals: readable only by that operator&apos;s wallet until the challenge ended.{room.ghost ? " Ghost's signals were readable by nobody." : ""}</li>
          <li>The column you both shared: computed under encryption and not directly disclosed before the challenge ends. Players may infer it from clues and results.</li>
          <li>Every locked choice: encrypted in the player&apos;s browser, opened only after the challenge ended.</li>
          <li>During a challenge the only value published was “connected / not connected”{room.ghost ? ", plus Ghost's clue after Operator A's clue" : ""}.</li>
        </ul>
      </section>

      {logsError && <Notice kind="warn">The stored score is available, but transaction history could not load: {logsError} <button className="btn" onClick={() => setAttempt(n => n + 1)}>Retry history</button></Notice>}
      <CheckDrawer data={data} />
    </div>
  );
}

function CheckDrawer({ data }: { data: Data }) {
  const { room, chs, logs } = data;
  const [rerun, setRerun] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const by = (ev: string, idx?: number) => logs.filter((l) => l.event === ev && (idx === undefined || Number(l.args.challenge) === idx));

  const checks = useMemo(() => chs.map((c, i) => {
    if (!c.revealed) return { i, ok: null as boolean | null, lines: ["Not finished: still encrypted."] };
    const lines: string[] = [];
    let ok = true;
    const tries = c.result[1] ? 2 : 1;
    const res: number[] = [];
    for (let t = 0; t < tries; t++) {
      const conn = connects(c.clearMaskA, c.clearMaskB, c.clearSelA[t], c.clearSelB[t]);
      res.push(conn ? 1 : 2);
      const match = (c.result[t] === 1) === conn;
      ok &&= match;
      lines.push(`Attempt ${t + 1}: recomputed ${conn ? "connected" : "missed"}; contract stored ${c.result[t] === 1 ? "connected" : "missed"} ${match ? "✓" : "✗"}`);
    }
    if (c.result[0] === 1 && tries === 2) { ok = false; lines.push("✗ a second attempt after a connection"); }
    const pts = pointsFor(res);
    ok &&= pts === c.points;
    lines.push(`Points: rule gives ${pts}, contract stored ${c.points} ${pts === c.points ? "✓" : "✗"}`);
    const shared = [0, 1, 2, 3].filter((k) => ((c.clearMaskA >> k) & 1) === ((c.clearMaskB >> k) & 1)).length;
    lines.push(`Signals share exactly one frequency: ${shared === 1 ? "✓" : `✗ (${shared})`}`); ok &&= shared === 1;
    if (room.ghost) {
      const g = ghostPick(c.clearMaskA, c.clearMaskB);
      const gOk = c.clearSelB[0] === g && c.clueB === ghostHalf(c.clearMaskA, c.clearMaskB) + 1;
      ok &&= gOk;
      lines.push(`Ghost followed its public rule (lowest shared frequency, truthful half): ${gOk ? "✓" : "✗"}`);
    }
    return { i, ok, lines };
  }), [chs, room.ghost]);
  const total = chs.reduce((s, c) => s + (c.revealed ? c.points : 0), 0);

  const reverify = async () => {
    setRunning(true); setRerun([]);
    const out: string[] = [];
    if (!by("RevealRequested").length) { setRerun(["No disclosure events loaded. Load transaction history before verifying decryptions."]); setRunning(false); return; }
    for (const l of by("RevealRequested")) {
      const idx = Number(l.args.challenge);
      const handles = l.args.handles as Hex[];
      try {
        const r = await publicDecrypt(handles);
        const vals = handles.map((h) => Number(r.clearValues[h as keyof typeof r.clearValues] as any));
        const c = chs[idx];
        const expect = [c.clearMaskA, c.clearMaskB, c.clearSelA[0], ...(room.ghost ? [] : [c.clearSelB[0]]), ...(c.result[1] ? [c.clearSelA[1], ...(room.ghost ? [] : [c.clearSelB[1]]), c.result[1] === 1 ? 1 : 0] : []), ...(room.ghost ? [c.clearSelB[0]] : [])];
        const same = vals.length === expect.length && vals.every((v, k) => v === expect[k]);
        out.push(`Challenge ${idx + 1}: Zama network re-decrypted ${handles.length} handles → [${vals.join(", ")}]; stored [${expect.join(", ")}] ${same ? "✓" : "✗"}`);
      } catch (e) { out.push(`Challenge ${idx + 1}: re-decryption failed: ${explainError(e)}`); }
      setRerun([...out]);
    }
    setRunning(false);
  };

  return (
    <details className="panel check" open>
      <summary><h2>Check this round</h2></summary>
      <p>Contract: <a href={addrUrl(CONTRACT)} target="_blank" rel="noreferrer">{CONTRACT}</a> on Sepolia (chain 11155111), source published and verified.</p>
      <h3>Rule calculation, recomputed in your browser</h3>
      {checks.map((k) => (
        <div key={k.i} className={`check-block ${k.ok === null ? "" : k.ok ? "pass" : "failc"}`}>
          <strong>Challenge {k.i + 1}</strong>
          <ul>{k.lines.map((x, j) => <li key={j}>{x}</li>)}</ul>
        </div>
      ))}
      <p>Total from the rules: {total}/6; contract rating: {room.rating}/6 {total === room.rating ? "✓" : "✗"}</p>

      <h3>Transactions</h3>
      <ul className="tx-list">
        {logs.map((l, k) => (
          <li key={k}>
            <a href={txUrl(l.tx)} target="_blank" rel="noreferrer">{describe(l, room.ghost)}</a>
          </li>
        ))}
      </ul>

      <h3>Ordered handles opened for each challenge</h3>
      {by("RevealRequested").map((l, k) => (
        <div key={k} className="handles">
          <p>Challenge {Number(l.args.challenge) + 1} ({(l.args.handles as Hex[]).length} values, order: maskA, maskB, choice A1{room.ghost ? "" : ", choice B1"}{chs[Number(l.args.challenge)]?.result[1] ? `, choice A2${room.ghost ? "" : ", choice B2"}, result 2` : ""}{room.ghost ? ", Ghost choice" : ""})</p>
          <ol>{(l.args.handles as Hex[]).map((h) => <li key={h}><code>{h}</code></li>)}</ol>
        </div>
      ))}
      <button className="btn" disabled={running} onClick={reverify}>{running ? "Asking the Zama network…" : "Re-run public decryption and compare"}</button>
      {rerun.length > 0 && <ul>{rerun.map((x, k) => <li key={k}>{x}</li>)}</ul>}

      <h3>What this proves, and what it does not</h3>
      <ul>
        <li>The KMS signatures checked by the contract authenticate each decryption under Zama&apos;s trust model (a threshold of key holders).</li>
        <li>They do <strong>not</strong> prove the quality of the onchain randomness, and nothing proves what anyone said out loud.</li>
        <li>No anti-collusion or Sybil claim: wallets, timing, room membership and phase are public.</li>
        <li>For an independent check outside this website, run the checker in the repository: <code>npm run check -- {room.id.toString()}</code>.</li>
      </ul>
    </details>
  );
}

function describe(l: RoomLog, ghost: boolean) {
  const ch = l.args.challenge !== undefined ? `challenge ${Number(l.args.challenge) + 1}` : "";
  switch (l.event) {
    case "RoomCreated": return "Room created";
    case "RoomJoined": return "Operator B joined";
    case "ChallengeDrawn": return `Secret signals drawn for ${ch}`;
    case "ClueSent": return `${Number(l.args.seat) === 0 ? "Operator A" : ghost ? "Ghost" : "Operator B"} clue, ${ch}`;
    case "GhostClueRequested": return `Ghost's clue opened for decryption, ${ch}`;
    case "ChoiceLocked": return `${Number(l.args.seat) === 0 ? "Operator A" : "Operator B"} locked attempt ${Number(l.args.attempt) + 1}, ${ch}`;
    case "AttemptSealed": return `Attempt ${Number(l.args.attempt) + 1} computed under encryption, ${ch}`;
    case "AttemptSettled": return `Attempt ${Number(l.args.attempt) + 1} verified: ${l.args.connected ? "connected" : "missed"}, ${ch}`;
    case "RevealRequested": return `Transcript opened, ${ch}`;
    case "ChallengeSettled": return `Transcript verified and stored, ${ch}: ${Number(l.args.points)} points`;
    case "MatchFinished": return `Match finished: ${Number(l.args.rating)}/6`;
    case "RoomExpired": return "Room expired";
    case "RoomCancelled": return "Room cancelled";
    default: return l.event;
  }
}

function ShareCard({ room, chs }: { room: Room; chs: Challenge[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const g = cv.getContext("2d")!; const W = 1080, H = 1080;
    cv.width = W; cv.height = H;
    g.fillStyle = "#15110e"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#e7a63c"; g.font = "600 44px system-ui, sans-serif"; g.fillText("SIGNAL ROOM", 80, 130);
    g.fillStyle = "#ece3d2"; g.font = "800 300px system-ui, sans-serif"; g.fillText(`${room.rating}`, 80, 470);
    const w = g.measureText(`${room.rating}`).width;
    g.fillStyle = "#9b8c76"; g.font = "600 120px system-ui, sans-serif"; g.fillText("/6", 100 + w, 470);
    g.fillStyle = "#ece3d2"; g.font = "500 48px system-ui, sans-serif"; g.fillText(room.ghost ? "in sync with Ghost, an onchain bot" : "in sync, without seeing each other's signals", 80, 560);
    chs.forEach((c, i) => {
      const x = 80 + i * 320, y = 660;
      g.fillStyle = c.points === 2 ? "#7fae54" : c.points === 1 ? "#e7a63c" : "#6d6152";
      g.fillRect(x, y, 280, 160);
      g.fillStyle = c.points === 0 ? "#ece3d2" : "#1c1204"; g.font = "700 56px system-ui, sans-serif";
      g.fillText(c.points === 2 ? "1st try" : c.points === 1 ? "2nd try" : "missed", x + 24, y + 100);
    });
    g.fillStyle = "#9b8c76"; g.font = "400 34px system-ui, sans-serif";
    g.fillText(`Room #${room.id} · Sepolia · encrypted with Zama FHE`, 80, 960);
    setUrl(cv.toDataURL("image/png"));
  }, [room, chs]);
  const share = async () => {
    if (!url) return;
    const blob = await (await fetch(url)).blob();
    const file = new File([blob], `signal-room-${room.id}.png`, { type: "image/png" });
    const text = `We scored ${room.rating}/6 in Signal Room.`;
    if ((navigator as any).canShare?.({ files: [file] })) await navigator.share({ files: [file], text, url: window.location.href });
    else { const a = document.createElement("a"); a.href = url; a.download = file.name; a.click(); }
  };
  return (
    <div className="share">
      <canvas ref={ref} className="share-canvas" aria-label={`Share image: ${room.rating} out of 6`} />
      <button className="btn primary" onClick={share}>Share the rating</button>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={<p className="narrow">Loading…</p>}><Receipt /></Suspense>;
}
