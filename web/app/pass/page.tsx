"use client";
import { useEffect, useState } from "react";
import { parseEventLogs } from "viem";
import { abi, explainError, readRoom } from "@/lib/chain";
import { simpleTx, type Step } from "@/lib/actions";
import { demoWallet, forgetDemoWallet, fundDemoWallet, short, type Wallet } from "@/lib/wallet";
import { Phase } from "@/lib/rules";
import { GameView } from "@/components/GameView";
import { Back, Notice, StepList } from "@/components/ui";
import { GasHelp, needsGas } from "@/components/GasHelp";

const ROOM_KEY = "signalroom.pass.room";

export default function PassAndPlay() {
  const [room, setRoom] = useState<bigint | null>(null);
  const [seats, setSeats] = useState<{ A: Wallet; B: Wallet }>();
  const [status, setStatus] = useState<string>();
  const [steps, setSteps] = useState<Step[]>([]);
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [fundingAddress, setFundingAddress] = useState<string>();
  const [savedSetup, setSavedSetup] = useState(false);
  const [fundingAvailable, setFundingAvailable] = useState<boolean | null>(null);
  useEffect(() => { fetch("/api/drip").then(r => r.json()).then(v => setFundingAvailable(v.available === true)).catch(() => setFundingAvailable(false)); }, []);

  useEffect(() => {
    const r = sessionStorage.getItem(ROOM_KEY);
    const A = demoWallet("passA", false), B = demoWallet("passB", false);
    if (r && /^\d+$/.test(r) && A && B) { setSavedSetup(true); setSeats({ A, B }); readRoom(BigInt(r)).then(room => { if (room.phase !== Phase.Waiting) setRoom(BigInt(r)); else setStatus("Your room is saved. Continue setup to join Operator B."); }).catch(e => setErr(explainError(e))); }
  }, []);

  const start = async (fresh: boolean) => {
    setBusy(true); setErr(undefined); setSteps([]);
    try {
      if (fresh) { forgetDemoWallet("passA"); forgetDemoWallet("passB"); sessionStorage.removeItem(ROOM_KEY); setRoom(null); }
      const A = demoWallet("passA")!, B = demoWallet("passB")!;
      setSeats({ A, B });
      if (!sessionStorage.getItem(ROOM_KEY)) {
        setStatus(`Funding Operator A's demo wallet ${short(A.address)}`);
        setFundingAddress(A.address);
        await fundDemoWallet(A, (s) => setStatus(`Operator A: ${s}`));
        setStatus(`Funding Operator B's demo wallet ${short(B.address)}`);
        setFundingAddress(B.address);
        await fundDemoWallet(B, (s) => setStatus(`Operator B: ${s}`));
      }
      setStatus(undefined);
      const saved = sessionStorage.getItem(ROOM_KEY);
      let id: bigint;
      if (saved && /^\d+$/.test(saved)) {
        id = BigInt(saved);
      } else {
        setFundingAddress(A.address);
        const rc = await simpleTx(A, "createRoom", [B.address], "Operator A creates the room", setSteps);
        id = (parseEventLogs({ abi: abi as any, logs: rc.logs, eventName: "RoomCreated" })[0] as any).args.roomId as bigint;
        sessionStorage.setItem(ROOM_KEY, id.toString());
        setSavedSetup(true);
      }
      const existing = await readRoom(id);
      if (existing.phase === Phase.Waiting) { setFundingAddress(B.address); await simpleTx(B, "joinRoom", [id], "Operator B joins and the first challenge is drawn", setSteps); }
      setRoom(id);
    } catch (e) { setErr(explainError(e)); setStatus(undefined); }
    finally { setBusy(false); }
  };

  if (room !== null && seats) {
    return <div className="wide"><GameView roomId={room} seats={seats} mode="pass" onRematch={() => start(true)} /></div>;
  }

  return (
    <div className="narrow">
      <Back />
      <h1>Pass and play</h1>
      <p>Two people, one phone or laptop. The page makes two <strong>demo wallets</strong> (one per operator) on the Sepolia test network and covers their gas. Each operator&apos;s signals are covered until they hold to view, and the screen asks you to hand over after every move.</p>
      <Notice kind="warn">The curtain only protects against glances: both demo wallets live in this browser tab. For real secrecy, play on two devices. When each challenge ends its signals and choices become permanently public on Sepolia.</Notice>
      <button className="btn primary big" disabled={busy || (fundingAvailable !== true && !savedSetup)} onClick={() => start(false)}>{busy ? "Setting up your match…" : savedSetup ? "Continue saved setup" : "Start a pass-and-play match"}</button>
      {fundingAvailable === false && <Notice kind="warn">Demo funding is unavailable. <a href="/new?mode=friend">Play on two devices with funded Sepolia wallets</a>, or check again after the host enables funding.</Notice>}
      {status && <p role="status"><span className="spinner" aria-hidden /> {status}…</p>}
      <StepList steps={steps} />
      {err && <Notice kind="error">{err}{needsGas(err) && <GasHelp address={fundingAddress} />} <button className="btn small" disabled={busy} onClick={() => start(false)}>Retry setup</button></Notice>}
      <p className="tiny muted">Cover your signals, hand over the device, then let the other player open theirs. Each onchain step can take 15–60 seconds, sometimes longer; a full match takes several minutes.</p>
    </div>
  );
}
