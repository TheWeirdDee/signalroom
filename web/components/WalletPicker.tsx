"use client";
import { useEffect, useState } from "react";
import { formatEther } from "viem";
import { balanceOf, connectInjected, demoWallet, fundDemoWallet, forgetDemoWallet, rememberWallet, hasInjected, short, type Wallet } from "@/lib/wallet";
import { explainError } from "@/lib/chain";
import { Notice } from "./ui";

/** Choose how to play: a demo wallet the site funds with test ETH, or your own wallet on Sepolia. */
export function WalletPicker({ slot, onReady, cta = "Continue" }: { slot: string; onReady: (w: Wallet) => void; cta?: string }) {
  const [injected, setInjected] = useState(false);
  useEffect(() => { setInjected(hasInjected()); }, []);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [reason, setReason] = useState<string>();
  useEffect(() => { let active = true; fetch("/api/drip").then(r => r.json()).then(v => { if (active) { setAvailable(v.available === true); setReason(v.message); } }).catch(() => { if (active) { setAvailable(false); setReason("Demo funding is temporarily unavailable. Connect a funded Sepolia wallet, or retry later."); } }); return () => { active = false; }; }, []);
  const [status, setStatus] = useState<string>();
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);

  const useDemo = async () => {
    setBusy(true); setErr(undefined);
    try {
      const w = demoWallet(slot)!;
      setStatus(`Demo wallet ${short(w.address)} created in this tab`);
      await fundDemoWallet(w, setStatus);
      setStatus(undefined);
      rememberWallet(w); onReady(w);
    } catch (e) { setErr(explainError(e)); setStatus(undefined); }
    finally { setBusy(false); }
  };
  const useMine = async () => {
    setBusy(true); setErr(undefined);
    try {
      setStatus("Asking your wallet to connect");
      const w = await connectInjected();
      const bal = await balanceOf(w.address);
      if (bal === 0n) { setErr(`${short(w.address)} has no Sepolia test ETH for gas. Get some from a Sepolia faucet, or use a demo wallet.`); setStatus(undefined); return; }
      setStatus(undefined);
      rememberWallet(w); onReady(w);
    } catch (e) { setErr(explainError(e)); setStatus(undefined); }
    finally { setBusy(false); }
  };

  return (
    <div className="picker">
      <button className="btn primary big" disabled={busy || available !== true} onClick={useDemo}>
        {cta} with a demo wallet
        <small>{available === null ? "Checking demo funding..." : available ? "The page makes a throwaway Sepolia wallet and covers its gas." : "Demo funding is currently unavailable."}</small>
      </button>
      <button className="btn big" disabled={busy || !injected} onClick={useMine}>
        Use my own wallet
        <small>{injected ? "MetaMask or similar, on the Sepolia test network, with a little test ETH." : "No browser wallet detected on this device."}</small>
      </button>
      {available === false && <Notice kind="warn">{reason ?? "Demo funding is unavailable. Use a funded Sepolia wallet."} <button className="btn small" onClick={() => window.location.reload()}>Check again</button></Notice>}
      {status && <p role="status"><span className="spinner" aria-hidden /> {status}…</p>}
      {err && <Notice kind="error">{err} <button className="btn small" disabled={busy} onClick={() => { forgetDemoWallet(slot); setErr(undefined); }}>Reset demo wallet</button></Notice>}
      <p className="tiny muted">Everything is on the Sepolia test network. No real money, no token, no fee.</p>
    </div>
  );
}

export function WalletBadge({ w }: { w: Wallet }) {
  const [bal, setBal] = useState<string>();
  return (
    <span className="pill" onMouseEnter={async () => setBal(formatEther(await balanceOf(w.address)).slice(0, 7))} title={bal ? `${bal} test ETH` : undefined}>
      {w.label} {short(w.address)}
    </span>
  );
}
