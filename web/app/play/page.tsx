"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { readRoom, explainError, type Room } from "@/lib/chain";
import { simpleTx, type Step } from "@/lib/actions";
import { resetWalletSdks } from "@/lib/fhe";
import { Phase } from "@/lib/rules";
import { connectInjected, restoreWallet, short, type Wallet } from "@/lib/wallet";
import { GameView } from "@/components/GameView";
import { WalletPicker } from "@/components/WalletPicker";
import { Back, Notice, StepList } from "@/components/ui";
import { GasHelp, needsGas } from "@/components/GasHelp";

const ZERO = "0x0000000000000000000000000000000000000000";

function Play() {
  const params = useSearchParams();
  const router = useRouter();
  const raw = params.get("room");
  const id = raw && /^\d+$/.test(raw) ? BigInt(raw) : null;
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [restored, setRestored] = useState(false);
  const [room, setRoom] = useState<Room>();
  const [err, setErr] = useState<string>();
  const [readErr, setReadErr] = useState<string>();
  const [steps, setSteps] = useState<Step[]>([]);
  const [busy, setBusy] = useState(false);

  // Resume: a demo wallet from this tab, or a browser wallet connected earlier in this tab.
  useEffect(() => {
    (async () => {
      setWallet(await restoreWallet());
      setRestored(true);
    })();
  }, []);
  useEffect(() => {
    if (id === null) return;
    let active = true, reading = false;
    const update = async () => {
      if (reading) return;
      reading = true;
      try { const next = await readRoom(id); if (active) { setRoom(next); setReadErr(undefined); } }
      catch (e) { if (active) setReadErr(explainError(e)); }
      finally { reading = false; }
    };
    update();
    const timer = setInterval(update, 3500);
    return () => { active = false; clearInterval(timer); };
  }, [id, steps]);

  useEffect(() => {
    const eth = window.ethereum;
    const changed = () => { resetWalletSdks(); if (wallet?.kind === "injected") { setWallet(null); setErr("Your wallet account or network changed. Reconnect to continue."); } };
    eth?.on?.("accountsChanged", changed); eth?.on?.("chainChanged", changed);
    return () => { eth?.removeListener?.("accountsChanged", changed); eth?.removeListener?.("chainChanged", changed); };
  }, [wallet?.kind]);

  if (id === null) return <div className="narrow"><Back /><Notice kind="error">This link has no room number. Start a new match from the home page.</Notice></div>;
  if (readErr && !room) return <div className="narrow"><Back /><Notice kind="error">{readErr} <button className="btn" onClick={() => { setReadErr(undefined); readRoom(id).then(setRoom).catch(e => setReadErr(explainError(e))); }}>Retry</button></Notice></div>;
  if (!room || room.id !== id || !restored) return <div className="narrow"><p><span className="spinner" /> Reading room #{id.toString()} from Sepolia…</p></div>;
  if (room.phase === Phase.None) return <div className="narrow"><Back /><Notice kind="error">Room #{id.toString()} does not exist.</Notice></div>;

  const isA = wallet && room.playerA.toLowerCase() === wallet.address.toLowerCase();
  const isB = wallet && room.playerB.toLowerCase() === wallet.address.toLowerCase();
  const seats = { A: isA ? wallet! : undefined, B: isB ? wallet! : undefined };
  const rematch = () => router.push(room.ghost ? "/new?mode=ghost" : "/new?mode=friend");

  // Someone opening an invite: offer the Operator B seat.
  if (room.phase === Phase.Waiting && !isA) {
    const pinned = room.invited !== ZERO;
    const allowed = !pinned || (wallet && wallet.address.toLowerCase() === room.invited.toLowerCase());
    return (
      <div className="narrow">
        <Back />
        <p className="eyebrow">Room #{id.toString()}</p>
        <h1>You are invited to Signal Room</h1>
        <p>{short(room.playerA)} is Operator A. Join as <strong>Operator B</strong>: you will each see four secret signals and must find the one frequency you both hold, with one clue each.</p>
        <Notice kind="warn">When each challenge ends, its signals and choices become <strong>permanently public</strong> on Sepolia. Wallets and timing are visible. Talk freely on your call, but never describe your screen.</Notice>
        {pinned && <p className="tiny">This seat is reserved for {short(room.invited)}.</p>}
        {!wallet ? <WalletPicker slot="me" onReady={setWallet} cta="Join" /> : !allowed ? (
          <Notice kind="error">This room is reserved for a different wallet ({short(room.invited)}). You are {short(wallet.address)}. <button className="btn small" onClick={() => { resetWalletSdks(); setWallet(null); }}>Change wallet</button></Notice>
        ) : (
          <div className="panel">
            <button className="btn small" onClick={() => { resetWalletSdks(); setWallet(null); }}>Change wallet</button>
            <p>Joining as {wallet.label} <code>{short(wallet.address)}</code>. Joining also draws the first challenge onchain.</p>
            <button className="btn primary big" disabled={busy} onClick={async () => {
              setBusy(true);
              try { await simpleTx(wallet, "joinRoom", [id], "Join and draw the first challenge", setSteps); } catch (e) { setErr(explainError(e)); }
              finally { setBusy(false); }
            }}>Join as Operator B</button>
            <StepList steps={steps} />
            {err && <Notice kind="error">{err}{needsGas(err) && <GasHelp address={wallet.address} />}</Notice>}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="wide">
      {err && <Notice kind="error">{err}</Notice>}
      {!isA && !isB && <Notice>
        <strong>You’re watching room #{id.toString()}.</strong>
        <p>{wallet ? `${short(wallet.address)} is not a player here. ` : ""}To play in this room, reconnect the wallet that joined. A new wallet cannot take an existing player’s seat.</p>
        <div className="row-buttons"><Link className="btn small" href="/new?mode=friend">Start your own match</Link><Link className="btn small" href={`/receipt?room=${id}`}>View public receipt</Link></div>
      </Notice>}
      {![Phase.Finished, Phase.Expired].includes(room.phase) && (!wallet ? <WalletPicker slot="me" onReady={w => { resetWalletSdks(); setWallet(w); setErr(undefined); }} existingPlayers={[room.playerA, room.playerB]} /> : <button className="btn small" onClick={() => { resetWalletSdks(); setWallet(null); }}>Change wallet</button>)}
      <GameView roomId={id} seats={seats} mode={room.ghost ? "ghost" : "remote"} onRematch={isA || isB ? rematch : undefined} />
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={<p className="narrow">Loading…</p>}><Play /></Suspense>;
}
