"use client";
import { useEffect, useRef, useState } from "react";
import { formatEther } from "viem";
import { balanceOf, connectInjected, demoWallet, fundDemoWallet, forgetDemoWallet, rememberWallet, hasInjected, short, type Wallet } from "@/lib/wallet";
import { explainError } from "@/lib/chain";
import { Notice } from "./ui";
import { GasHelp, needsGas, SEPOLIA_FAUCET } from "./GasHelp";

/** Choose how to play: a demo wallet the site funds with test ETH, or your own wallet on Sepolia. */
export function WalletPicker({ slot, onReady, cta = "Continue", existingPlayers }: { slot: string; onReady: (w: Wallet) => void; cta?: string; existingPlayers?: string[] }) {
  const [injected, setInjected] = useState(false);
  useEffect(() => { setInjected(hasInjected()); }, []);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [fundingCheck, setFundingCheck] = useState(0);
  const [fundingUnreachable, setFundingUnreachable] = useState(false);
  useEffect(() => { let active = true; setAvailable(null); setFundingUnreachable(false); fetch("/api/drip", { cache: "no-store", signal: AbortSignal.timeout(10_000) }).then(r => { if (!r.ok) throw new Error("Funding check failed"); return r.json(); }).then(v => { if (active) setAvailable(v.available === true); }).catch(() => { if (active) { setAvailable(false); setFundingUnreachable(true); } }); return () => { active = false; }; }, [fundingCheck]);
  const [status, setStatus] = useState<string>();
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState<"demo" | "injected">();
  const [address, setAddress] = useState<string>();
  const connection = useRef(0);
  const connectionAbort = useRef<AbortController | null>(null);
  useEffect(() => () => { connection.current++; connectionAbort.current?.abort(); }, []);
  const [savedDemo, setSavedDemo] = useState<Wallet | null>(null);
  useEffect(() => { setSavedDemo(demoWallet(slot, false)); }, [slot]);
  const canResumeDemo = !!savedDemo && !!existingPlayers?.some(a => a.toLowerCase() === savedDemo.address.toLowerCase());

  const useDemo = async () => {
    setBusy(true); setErr(undefined); setSource("demo"); setAddress(undefined);
    try {
      const w = demoWallet(slot, !existingPlayers);
      if (!w || (existingPlayers && !canResumeDemo)) throw new Error("This tab does not have a demo wallet for this room. Reconnect the wallet that joined, or start a new match.");
      setAddress(w.address);
      setStatus(`Demo wallet ${short(w.address)} created in this tab`);
      if (!existingPlayers) await fundDemoWallet(w, setStatus);
      setStatus(undefined);
      rememberWallet(w); onReady(w);
    } catch (e) { setErr(explainError(e)); setStatus(undefined); }
    finally { setBusy(false); }
  };
  const useMine = async () => {
    const attempt = ++connection.current;
    connectionAbort.current?.abort();
    const controller = new AbortController(); connectionAbort.current = controller;
    const current = () => connection.current === attempt;
    setBusy(true); setErr(undefined); setSource("injected"); setAddress(undefined);
    try {
      setStatus("Asking your wallet to connect");
      const w = await connectInjected(true, message => { if (current()) setStatus(message); }, controller.signal);
      if (!current()) return;
      setAddress(w.address);
      if (existingPlayers && !existingPlayers.some(a => a.toLowerCase() === w.address.toLowerCase())) {
        setErr("This wallet is not a player in this room. Choose the account that joined in your wallet app, then reconnect."); setStatus(undefined); return;
      }
      setStatus("Checking your Sepolia test ETH balance");
      const bal = await balanceOf(w.address);
      if (!current()) return;
      if (bal === 0n) { setErr(`${short(w.address)} needs Sepolia test ETH to play.`); setStatus(undefined); return; }
      setStatus(undefined);
      rememberWallet(w); onReady(w);
    } catch (e) { if (current()) { setErr(explainError(e)); setStatus(undefined); } }
    finally { if (current()) setBusy(false); }
  };

  return (
    <div className="picker">
      {(!existingPlayers || canResumeDemo) && <button className="btn primary big" disabled={busy || (!existingPlayers && available !== true)} onClick={useDemo}>
        {existingPlayers ? "Resume with this tab’s demo wallet" : `${cta} with a demo wallet`}
        <small>{existingPlayers ? "Reconnect the wallet that already played in this room." : available === null ? "Checking demo funding..." : available ? "No setup. We create the wallet and cover test gas." : "Demo funding is currently unavailable."}</small>
      </button>}
      <button className="btn big" disabled={busy || !injected} onClick={useMine}>
        {existingPlayers ? "Reconnect player wallet" : "Use my own wallet"}
        <small>{injected ? "Connect MetaMask or another wallet. We’ll ask to switch to Sepolia." : existingPlayers ? "Open this page in the wallet browser you used to join." : "No wallet extension found. Use the demo wallet above."}</small>
      </button>
      {!existingPlayers && available === false && !err && <Notice kind="warn">{fundingUnreachable ? "Couldn’t reach demo funding. Check your connection and try again." : "Demo wallets are unavailable right now. Use your own wallet, or check again."} <a href={SEPOLIA_FAUCET} target="_blank" rel="noreferrer">Get free test ETH ↗</a> <button className="btn small" onClick={() => setFundingCheck(n => n + 1)}>Check again</button></Notice>}
      {status && <p role="status"><span className="spinner" aria-hidden /> {status}…</p>}
      {busy && source === "injected" && <button className="btn small" onClick={() => { connection.current++; connectionAbort.current?.abort(); setBusy(false); setStatus(undefined); setErr("Stopped waiting. This does not close your wallet popup. Reject any pending request there before connecting again, or use a demo wallet."); }}>Stop waiting</button>}
      {err && <Notice kind="error">{err}
        {needsGas(err) && <GasHelp address={address} />}
        <div className="row-buttons">
          <button className="btn small" disabled={busy} onClick={source === "injected" ? useMine : useDemo}>{source === "injected" ? "Reconnect / check balance" : "Retry demo wallet"}</button>
          {source === "demo" && !existingPlayers && <button className="btn small" disabled={busy} onClick={() => { forgetDemoWallet(slot); setErr(undefined); setAddress(undefined); }}>Use a fresh demo wallet</button>}
        </div>
      </Notice>}
      <p className="tiny muted">Sepolia testnet only. No real money or game fees. Transactions use free test ETH for gas.</p>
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
