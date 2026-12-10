"use client";
import { useState } from "react";
import { formatEther } from "viem";
import { balanceOf, connectInjected, demoWallet, fundDemoWallet, hasInjected, short, type Wallet } from "@/lib/wallet";
import { explainError } from "@/lib/chain";
import { Notice } from "./ui";

/** Choose how to play: a demo wallet the site funds with test ETH, or your own wallet on Sepolia. */
export function WalletPicker({ slot, onReady, cta = "Continue" }: { slot: string; onReady: (w: Wallet) => void; cta?: string }) {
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
      onReady(w);
    } catch (e) { setErr(explainError(e)); setStatus(undefined); }
    finally { setBusy(false); }
  };
  const useMine = async () => {
    setBusy(true); setErr(undefined);
    try {
      setStatus("Asking your wallet to connect");
      const w = await connectInjected();
      sessionStorage.setItem("signalroom.wallet", "injected");
      const bal = await balanceOf(w.address);
      if (bal === 0n) { setErr(`${short(w.address)} has no Sepolia test ETH for gas. Get some from a Sepolia faucet, or use a demo wallet.`); setStatus(undefined); return; }
      setStatus(undefined);
      onReady(w);
    } catch (e) { setErr(explainError(e)); setStatus(undefined); }
    finally { setBusy(false); }
  };

  return (
    <div className="picker">
      <button className="btn primary big" disabled={busy} onClick={useDemo}>
        {cta} with a demo wallet
        <small>No setup. The page makes a throwaway Sepolia wallet and covers its gas.</small>
      </button>
      <button className="btn big" disabled={busy || !hasInjected()} onClick={useMine}>
        Use my own wallet
        <small>{hasInjected() ? "MetaMask or similar, on the Sepolia test network, with a little test ETH." : "No browser wallet detected on this device."}</small>
      </button>
      {status && <p role="status"><span className="spinner" aria-hidden /> {status}…</p>}
      {err && <Notice kind="error">{err}</Notice>}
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
