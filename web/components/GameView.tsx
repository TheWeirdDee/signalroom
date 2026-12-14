"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Hex } from "viem";
import { lockChoice, settle, simpleTx, type SettleKind, type Step } from "@/lib/actions";
import { explainError, type Challenge, type Room } from "@/lib/chain";
import { attemptRead } from "@/lib/fhe";
import { Phase, PHASE_NAME } from "@/lib/rules";
import { useNow, useRoom } from "@/lib/useRoom";
import { short, type Wallet } from "@/lib/wallet";
import { HISTORY_KEY, type RecentMatch } from "./RecentMatches";
import { PrivateTerminal } from "./PrivateTerminal";
import { ClueBoard, Notice, Readiness, ResultBanner, RevealCard, StepList } from "./ui";
import { GasHelp, needsGas } from "./GasHelp";

export type Seat = "A" | "B";
export type Mode = "remote" | "pass" | "ghost";

function actingSeats(r?: Room, c?: Challenge): Seat[] {
  if (!r) return [];
  if (r.phase === Phase.Waiting) return ["B"];
  if (!c) return [];
  if (r.phase === Phase.Clues) return c.clueA === 0 ? ["A"] : !r.ghost && c.clueB === 0 ? ["B"] : [];
  if (r.phase === Phase.Choosing) {
    const s: Seat[] = [];
    if (!c.lockedA[c.attempt]) s.push("A");
    if (!r.ghost && !c.lockedB[c.attempt]) s.push("B");
    return s;
  }
  return [];
}

function pendingSettle(r?: Room, c?: Challenge): SettleKind | null {
  if (!r || !c) return null;
  if (r.ghost && r.phase === Phase.Clues && c.clueA !== 0 && c.clueB === 0) return "ghostClue";
  if (r.phase === Phase.Resolving) return "attempt";
  if (r.phase === Phase.Revealing) return "challenge";
  return null;
}

const fmt = (s: number) => (s <= 0 ? "0:00" : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);

export function GameView({ roomId, seats, mode, onRematch }: { roomId: bigint; seats: Partial<Record<Seat, Wallet>>; mode: Mode; onRematch?: () => void }) {
  const { room, current: c, past, error: readErr, loading, lastUpdated, refresh } = useRoom(roomId);
  const now = useNow();
  const [steps, setSteps] = useState<Step[]>([]);
  const [stepsTitle, setStepsTitle] = useState<string>();
  const [actionErr, setActionErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Record<Seat, number | null>>({ A: null, B: null });
  const [closeSignal, setCloseSignal] = useState(0);
  const [viewSeat, setViewSeat] = useState<Seat>("A");
  const [coverFor, setCoverFor] = useState<Seat | null>(null);
  const [ack, setAck] = useState<string | null>(null);
  const [denied, setDenied] = useState<string>();
  const settleTried = useRef<string>("");

  // Which local seat is on screen
  const mySeat: Seat | undefined = useMemo(() => {
    if (!room) return undefined;
    if (mode === "pass") return viewSeat;
    if (seats.A && room.playerA.toLowerCase() === seats.A.address.toLowerCase()) return "A";
    if (seats.B && room.playerB.toLowerCase() === seats.B.address.toLowerCase()) return "B";
    return undefined;
  }, [room, mode, viewSeat, seats]);
  const me = mySeat ? seats[mySeat] : undefined;
  const acting = actingSeats(room, c);
  const myTurn = !!mySeat && acting.includes(mySeat);
  const pending = pendingSettle(room, c);

  useEffect(() => {
    if (!room || !mySeat) return;
    try {
      const items: RecentMatch[] = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]");
      localStorage.setItem(HISTORY_KEY, JSON.stringify([{ id: roomId.toString(), mode, phase: room.phase, rating: room.rating }, ...items.filter(r => r.id !== roomId.toString())].slice(0, 10)));
    } catch { /* local history never blocks a match */ }
  }, [roomId, room?.phase, room?.rating, mySeat, mode]);

  // Pass-and-play: hand the device over whenever the other operator must act (and after every lock).
  const settlementKey = pending && room && c ? `${roomId}-${pending}-${room.challengeIndex}-${c.attempt}` : "";
  useEffect(() => {
    if (mode !== "pass" || busy || !room) return;
    if (acting.length && !acting.includes(viewSeat)) {
      const next = acting[0];
      setCoverFor(next); setViewSeat(next); setCloseSignal((x) => x + 1); setSteps([]); setActionErr(undefined); setDenied(undefined);
    }
  }, [mode, busy, room, acting, viewSeat]);

  // Results to celebrate: the newest settled attempt the player has not acknowledged yet.
  const latest = useMemo(() => {
    if (!room) return null;
    if (c && c.result[0] && !c.revealed && room.phase === Phase.Choosing) return { key: `${room.challengeIndex}-0`, connected: false, attempt: 0, idx: room.challengeIndex };
    if (c && c.result[0] === 1 && room.phase === Phase.Revealing) return { key: `${room.challengeIndex}-0`, connected: true, attempt: 0, idx: room.challengeIndex };
    const last = past[past.length - 1] ?? (room.phase === Phase.Finished ? c : undefined);
    if (room.phase === Phase.Finished && c?.revealed) {
      const t = c.result[1] ? 1 : 0;
      return { key: `${room.challengeIndex}-final`, connected: c.result[t] === 1, attempt: t, idx: room.challengeIndex, points: c.points, reveal: c };
    }
    if (last && last.revealed) {
      const t = last.result[1] ? 1 : 0;
      return { key: `${past.length - 1}-final`, connected: last.result[t] === 1, attempt: t, idx: past.length - 1, points: last.points, reveal: last };
    }
    return null;
  }, [room, c, past]);
  const firstLoad = useRef(true);
  useEffect(() => {
    if (firstLoad.current && latest !== undefined && room) { firstLoad.current = false; setAck(latest?.key ?? ""); }
  }, [latest, room]);
  const showBanner = latest && ack !== null && latest.key !== ack;

  const run = useCallback(async (title: string, f: (on: (s: Step[]) => void) => Promise<unknown>) => {
    setBusy(true); setActionErr(undefined); setStepsTitle(title); setSteps([]);
    try { await f(setSteps); await refresh(); return true; }
    catch (e) { setActionErr(explainError(e)); await refresh(); return false; }
    finally { setBusy(false); }
  }, [refresh]);

  // Permissionless settlement: done automatically by a player's client, with a manual retry.
  const settler = seats.A ?? seats.B;
  const doSettle = useCallback((kind: SettleKind) => settler && run(
    kind === "ghostClue" ? "Opening Ghost's clue" : kind === "attempt" ? "Checking the connection" : "Opening this challenge for everyone",
    (on) => settle(kind, roomId, settler, on, room && c ? { challenge: room.challengeIndex, attempt: c.attempt } : undefined)), [run, roomId, settler, room?.challengeIndex, c?.attempt]);
  const settlementAction = useRef(doSettle);
  settlementAction.current = doSettle;
  useEffect(() => {
    if (!pending || !settler || busy || !settlementKey) return;
    const key = settlementKey;
    if (settleTried.current === key) return;
    // In a two-browser game Operator A settles at once and Operator B steps in after 20 s if A is gone.
    const delay = mode === "remote" && mySeat === "B" ? 20_000 : 0;
    const t = setTimeout(() => { settleTried.current = key; settlementAction.current(pending); }, delay);
    return () => clearTimeout(t);
  }, [pending, !!settler, busy, settlementKey, mode, mySeat]);

  if (loading && !room) return <div className="panel"><p><span className="spinner" /> Reading room #{roomId.toString()} from Sepolia…</p></div>;
  if (readErr && !room) return <Notice kind="error">{readErr} <button className="btn small" onClick={refresh}>Retry</button></Notice>;
  if (!room || room.phase === Phase.None) return <Notice kind="error">Room #{roomId.toString()} does not exist on the contract.</Notice>;

  const left = room.deadline - now;
  const expirable = left < 0 && [Phase.Waiting, Phase.Clues, Phase.Choosing].includes(room.phase) && pending !== "ghostClue";
  const scoreSoFar = room.rating;
  const otherSeat: Seat = mySeat === "A" ? "B" : "A";
  const otherMaskHandle: Hex | undefined = c ? (mySeat === "A" ? c.maskB : c.maskA) : undefined;
  const partnerName = room.ghost ? "Ghost" : "your partner";

  // ---------------------------------------------------------------- hand-off cover (pass-and-play)
  if (mode === "pass" && coverFor) {
    return (
      <div className="handoff" role="dialog" aria-modal="true" aria-label="Pass the device">
        <p className="eyebrow">Pass and play</p>
        <h1>Hand the device to Operator {coverFor}</h1>
        <p>Operator {coverFor === "A" ? "B" : "A"}, look away now. Your signals are covered.</p>
        <button className="btn primary big" autoFocus onClick={() => setCoverFor(null)}>I am Operator {coverFor}, show my screen</button>
      </div>
    );
  }

  return (
    <div className="game console-shell">
      {readErr && <Notice kind="warn">Connection interrupted. The displayed round may be out of date. {lastUpdated && <>Last synced {new Date(lastUpdated).toLocaleTimeString()}. </>}{readErr} <button className="btn small" onClick={refresh}>Reconnect</button></Notice>}
      <header className="game-head">
        <div>
          <p className="eyebrow">Room #{roomId.toString()} · {mode === "ghost" ? "Solo with Ghost, an onchain bot" : mode === "pass" ? "Pass and play · demo wallets" : "Two players"}</p>
          <h1>{room.phase === Phase.Finished ? "Match complete" : room.phase === Phase.Waiting ? "Waiting for Operator B" : `Challenge ${Math.min(room.challengeIndex + 1, 3)} of 3`}</h1>
        </div>
        <dl className="stats">
          <div><dt>Score</dt><dd>{scoreSoFar} / 6</dd></div>
          {c && room.phase !== Phase.Finished && room.phase !== Phase.Expired && <div><dt>Attempt</dt><dd>{c.attempt + 1} / 2</dd></div>}
          {mySeat && <div><dt>You are</dt><dd>Operator {mySeat}</dd></div>}
          {[Phase.Waiting, Phase.Clues, Phase.Choosing].includes(room.phase) && pending !== "ghostClue" && <div><dt>Time</dt><dd className={left < 60 ? "warn" : ""}>{left > 0 ? fmt(left) : "timed out"}</dd></div>}
        </dl>
      </header>

      {mySeat && ![Phase.Finished, Phase.Expired].includes(room.phase) && <section className="panel" aria-label="Next step" aria-live="polite">
        <strong>{busy ? stepsTitle : pending === "ghostClue" ? "Opening Ghost’s clue" : pending === "attempt" ? "Checking the connection" : pending === "challenge" ? "Revealing this challenge" : room.phase === Phase.Waiting ? "Send the invite link to your friend" : myTurn ? room.phase === Phase.Clues ? "Open your signals, then send one clue" : selected[mySeat] === null ? "Pick one of your lit frequencies" : "Lock your frequency" : `Waiting for ${partnerName}`}</strong>
        <StepList steps={steps} />
        {busy && <p className="tiny muted">Keep this page open. Sepolia and encrypted checks can take 15–60 seconds per step, sometimes longer.</p>}
        {!busy && steps.some(s => s.state === "done") && <p className="tiny muted">Last confirmed: {steps.filter(s => s.state === "done").at(-1)?.label}</p>}
        {actionErr && <Notice kind="error">{actionErr}{needsGas(actionErr) && <GasHelp address={settler?.address} />}</Notice>}
      </section>}

      {showBanner && latest && (
        <div className="banner-wrap">
          <ResultBanner connected={latest.connected} attempt={latest.attempt} points={latest.points} onNext={() => setAck(latest.key)} />
          {latest.reveal && <RevealCard c={latest.reveal} index={latest.idx} ghost={room.ghost} />}
        </div>
      )}

      {room.phase !== Phase.Waiting && room.phase !== Phase.Expired && room.phase !== Phase.Finished && <ClueBoard c={c} ghost={room.ghost} />}

      {mySeat && room.phase === Phase.Clues && <details className="panel"><summary>How do I choose a clue?</summary><p>{room.ghost ? "Your row clue does not change Ghost’s pick. Ghost’s half-clue narrows the answer to two columns. Try one of your lit signals there; after a miss, try the other column." : "A names a row; B names a half. You do not know the shared signal yet. Agree what your clues mean before playing—for example, which of your signals they describe. Clues guide your partner but do not guarantee the answer."}</p><Link href="/how" target="_blank">Try the worked example ↗</Link></details>}
      {me && c && [Phase.Clues, Phase.Choosing, Phase.Resolving, Phase.Revealing].includes(room.phase) && (
        <PrivateTerminal
          wallet={me}
          maskHandle={mySeat === "A" ? c.maskA : c.maskB}
          operator={mySeat!}
          selectable={room.phase === Phase.Choosing && myTurn && !busy}
          selected={selected[mySeat!]}
          onSelect={(f) => setSelected((s) => ({ ...s, [mySeat!]: f }))}
          closeSignal={closeSignal}
        />
      )}

      <section className="panel action" aria-live="polite">
        {pending === "ghostClue" && !busy && settler && <button className="btn" onClick={() => doSettle("ghostClue")}>{actionErr ? "Retry opening Ghost’s clue" : "Open Ghost’s clue"}</button>}
        {room.phase === Phase.Waiting && mySeat === "A" && <InviteBox room={room} />}
        {room.phase === Phase.Waiting && mySeat !== "A" && <p>Waiting for Operator B to join.</p>}

        {room.phase === Phase.Clues && c && (
          myTurn ? (
            <div>
              <h2>Send your one clue</h2>
              <p className="muted">{mySeat === "A" ? "You may only say a row. Your partner hears it before choosing their clue." : `Operator A said “${c.clueA === 1 ? "Upper row" : "Lower row"}”. You may only say a half.`}</p>
              <div className="clue-buttons">
                {(mySeat === "A" ? ["Upper row", "Lower row"] : ["Left half (columns 1–2)", "Right half (columns 3–4)"]).map((label, i) => (
                  <button key={i} className="btn big" disabled={busy} onClick={() => run("Sending your clue", (on) => simpleTx(me!, "sendClue", [roomId, i + 1], "Clue", on))}>{label}</button>
                ))}
              </div>
              <p className="tiny muted">Clues are public by design. Talking outside the game is allowed; the contract cannot see it.</p>
            </div>
          ) : pending === "ghostClue" ? <p>Ghost&apos;s clue is being opened from its encrypted pick…</p>
            : <p>Waiting for {acting[0] === "A" ? "Operator A" : room.ghost ? "Ghost" : "Operator B"} to send a clue.</p>
        )}

        {room.phase === Phase.Choosing && c && (
          <div>
            <Readiness c={c} ghost={room.ghost} />
            {myTurn ? (
              <>
                <h2>Choose the frequency you both hold</h2>
                {room.ghost && <p>Ghost narrowed it to columns {c.clueB === 1 ? "1–2" : "3–4"}. Try one of your two lit signals in those columns.{c.attempt === 1 ? " Your first pick missed; try the other column." : ""}</p>}
                <p className="muted">Open your terminal to see your four lit frequencies — one in each column. Exactly one column matches your partner&apos;s, and the clues above tell you where to look. Pick that one; your choice is encrypted before it leaves this device.</p>
                <button className="btn primary big" disabled={busy || selected[mySeat!] === null}
                  onClick={async () => {
                    const f = selected[mySeat!]!;
                    const ok = await run("Locking your transmission", (on) => lockChoice(me!, roomId, f, on));
                    if (ok) { setSelected((s) => ({ ...s, [mySeat!]: null })); setCloseSignal((x) => x + 1); }
                  }}>
                  {selected[mySeat!] === null ? "Pick a lit frequency above" : "Lock frequency"}
                </button>
              </>
            ) : mySeat ? <p>Your choice is sealed. Waiting for {partnerName}.</p> : <p>Both operators are choosing.</p>}
          </div>
        )}

        {(room.phase === Phase.Resolving || room.phase === Phase.Revealing) && (
          <div>
            <h2>{room.phase === Phase.Resolving ? "Checking the connection" : "Opening the challenge"}</h2>
            <p className="muted">{room.phase === Phase.Resolving
              ? "Only one bit is published: connected or not. The Zama network decrypts it and the contract checks the proof."
              : "This challenge is over. Both signal sets and every choice are now decrypted with a proof so anyone can check the score."}</p>
            {!busy && settler && <button className="btn" onClick={() => { settleTried.current = ""; doSettle(pending!); }}>{actionErr ? "Retry" : "Settle now"}</button>}
            {!settler && <p className="tiny">Any player&apos;s page settles this automatically.</p>}
          </div>
        )}

        {room.phase === Phase.Finished && (
          <div className="finished">
            <p className="eyebrow">Match complete</p>
            <p className="rating">{room.rating}<span>/6</span></p>
            <div className="row-buttons">
              <Link className="btn primary" href={`/receipt?room=${roomId}`}>See the match receipt</Link>
              {onRematch && <button className="btn" onClick={onRematch}>Rematch with this partner</button>}
            </div>
            {onRematch && <p className="tiny muted">A rematch starts a fresh room with a new invite link — your partner joins the same way as before.</p>}
          </div>
        )}

        {room.phase === Phase.Expired && (
          <div>
            <h2>This room was closed</h2>
            <p>{room.forfeitMask === 0 ? "The creator cancelled it before anyone joined." : `It timed out: ${[room.forfeitMask & 1 ? "Operator A" : "", room.forfeitMask & 2 ? (room.playerB === "0x0000000000000000000000000000000000000000" ? "the invited partner" : "Operator B") : ""].filter(Boolean).join(" and ")} did not move in time. Closing opened no additional secrets; earlier completed challenges remain public.`}</p>
            {onRematch && <button className="btn primary" onClick={onRematch}>Start a new match</button>}
          </div>
        )}

        {expirable && (seats.A || seats.B) && (
          <div className="expire">
            <p>{myTurn ? "Your time ran out." : `${acting.map((s) => `Operator ${s}`).join(" and ") || "The other player"} did not move in time.`} Anyone can close this room; closing opens no additional secrets.</p>
            <button className="btn" disabled={busy} onClick={() => run("Closing the room", (on) => simpleTx((seats.A ?? seats.B)!, "expireRoom", [roomId], "Close room", on))}>Close this room</button>
          </div>
        )}

        {(!mySeat || [Phase.Finished, Phase.Expired].includes(room.phase)) && <><StepList steps={steps} title={stepsTitle} />{actionErr && <Notice kind="error">{actionErr}{needsGas(actionErr) && <GasHelp address={settler?.address} />}</Notice>}</>}
      </section>

      {me && c && otherMaskHandle && [Phase.Clues, Phase.Choosing].includes(room.phase) && !room.ghost && (
        <details className="panel denied">
          <summary>Try to read Operator {otherSeat}&apos;s signals</summary>
          <p className="tiny">This asks the Zama network to decrypt the other operator&apos;s signals with your wallet. The contract never granted you access, so it must refuse.</p>
          <button className="btn small" onClick={async () => {
            setDenied("Asking…");
            const r = await attemptRead(me, otherMaskHandle);
            setDenied(r.ok ? `UNEXPECTED: read value ${r.value}` : `${r.denied ? "Denied" : "Access check unavailable; retry"} ${r.error.slice(0, 260)}`);
          }}>Attempt the read with {short(me.address)}</button>
          {denied && <pre className="denied-out">{denied}</pre>}
        </details>
      )}

      {past.length > 0 && (
        <details className="panel">
          <summary>Finished challenges ({past.length})</summary>
          {past.map((p, i) => <RevealCard key={i} c={p} index={i} ghost={room.ghost} />)}
        </details>
      )}

      <p className="tiny muted center">
        {PHASE_NAME[room.phase]} · players {short(room.playerA)} and {room.ghost ? "Ghost (onchain bot)" : room.playerB !== "0x0000000000000000000000000000000000000000" ? short(room.playerB) : "—"} ·{" "}
        <Link href={`/receipt?room=${roomId}`}>round details</Link>
      </p>
    </div>
  );
}

function InviteBox({ room }: { room: Room }) {
  const [copied, setCopied] = useState(false);
  const [shareError, setShareError] = useState<string>();
  const url = typeof window !== "undefined" ? `${window.location.origin}/play?room=${room.id}` : "";
  const pinned = room.invited !== "0x0000000000000000000000000000000000000000";
  return (
    <div>
      <h2>Invite your partner</h2>
      <p>Send this link. {pinned ? `Only ${short(room.invited)} can take the seat.` : "The first other wallet to join takes the seat."}</p>
      <div className="invite">
        <input readOnly value={url} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} />
        <button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setShareError(undefined); setTimeout(() => setCopied(false), 2000); } catch { setShareError("Select the invite link above and copy it manually."); } }}>{copied ? "Copied" : "Copy"}</button>
        {typeof navigator !== "undefined" && "share" in navigator && <button className="btn" onClick={async () => { try { await navigator.share({ title: "Signal Room", text: "Find the one frequency we both hold.", url }); } catch (e) { if ((e as Error).name !== "AbortError") setShareError("Sharing is unavailable. Copy the invite link instead."); } }}>Share</button>}
      </div>
      {shareError && <p role="status">{shareError}</p>}
      <p className="tiny muted">The page updates by itself when they join. Talk on a call while you play.</p>
    </div>
  );
}
