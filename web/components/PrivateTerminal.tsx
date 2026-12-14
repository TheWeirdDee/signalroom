"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Hex } from "viem";
import { FrequencyGrid } from "./FrequencyGrid";
import { readPrivate } from "@/lib/fhe";
import { explainError } from "@/lib/chain";
import type { Wallet } from "@/lib/wallet";
import { freqLong } from "@/lib/rules";

type Props = {
  wallet: Wallet;
  maskHandle: Hex;
  operator: "A" | "B";
  selectable: boolean;
  selected: number | null;
  onSelect: (f: number | null) => void;
  /** bump to force the curtain closed (e.g. after a lock or a device hand-off) */
  closeSignal: number;
  onMask?: (m: number | undefined) => void;
};

/**
 * Your private terminal. Covered by default. "Hold to view" peeks while pressed; "Open" keeps it open until the tab
 * loses focus, the screen is passed, or you lock. The decrypted mask lives only in memory and is wiped on blur.
 * The curtain protects against glances only.
 */
export function PrivateTerminal({ wallet, maskHandle, operator, selectable, selected, onSelect, closeSignal, onMask }: Props) {
  const [mask, setMask] = useState<number>();
  const [open, setOpen] = useState(false);
  const [holding, setHolding] = useState(false);
  const [status, setStatus] = useState<"idle" | "reading" | "error">("idle");
  const [err, setErr] = useState<string>();
  const [readMs, setReadMs] = useState<number>();
  const decryptedIdentity = useRef("");
  const handleRef = useRef(maskHandle);
  const readingRef = useRef(false);
  const generation = useRef(0);
  const identity = `${wallet.address.toLowerCase()}-${maskHandle}`;
  const currentIdentity = useRef(identity); currentIdentity.current = identity;
  const visible = (open || holding) && mask !== undefined && decryptedIdentity.current === identity;
  const cb = useRef({ onMask, onSelect });
  cb.current = { onMask, onSelect };

  const wipe = useCallback(() => {
    generation.current++; readingRef.current = false; setStatus("idle");
    setMask(undefined); setOpen(false); setHolding(false); cb.current.onMask?.(undefined);
  }, []);

  useEffect(() => () => { generation.current++; }, []);

  // new challenge, other wallet, hand-off, or tab hidden => wipe the decrypted view
  useEffect(() => { if (handleRef.current !== maskHandle) { handleRef.current = maskHandle; wipe(); cb.current.onSelect(null); } }, [maskHandle, wipe]);
  useEffect(() => { wipe(); }, [wallet.address, closeSignal, wipe]);
  useEffect(() => {
    // a wallet's signature pop-up also blurs the page: do not wipe while a read is in flight
    const hide = () => { if (!readingRef.current) wipe(); };
    const vis = () => { if (document.visibilityState !== "visible") wipe(); };
    window.addEventListener("blur", hide);
    document.addEventListener("visibilitychange", vis);
    return () => { window.removeEventListener("blur", hide); document.removeEventListener("visibilitychange", vis); };
  }, [wipe]);

  const ensure = useCallback(async () => {
    if (mask !== undefined || status === "reading") return;
    setStatus("reading"); setErr(undefined); readingRef.current = true;
    const request = generation.current;
    const valid = () => generation.current === request && currentIdentity.current === identity;
    const t0 = performance.now();
    try {
      const v = await readPrivate(wallet, [maskHandle]);
      if (!valid()) return;
      decryptedIdentity.current = identity;
      const m = v[maskHandle];
      setMask(m); cb.current.onMask?.(m); setStatus("idle"); setReadMs(Math.round(performance.now() - t0));
    } catch (e) {
      if (valid()) { setStatus("error"); setErr(explainError(e)); }
    } finally {
      if (valid()) readingRef.current = false;
    }
  }, [mask, status, wallet, maskHandle, identity]);

  const startHold = () => { setHolding(true); ensure(); };
  const endHold = () => setHolding(false);

  return (
    <section className="terminal" aria-label={`Operator ${operator} private terminal`}>
      <header className="terminal-head">
        <h2>Your signals <span className="muted">· Operator {operator}</span></h2>
        <span className="pill">{wallet.label}</span>
      </header>

      <div className={`curtain-wrap ${visible ? "is-open" : "is-closed"}`}>
        <FrequencyGrid
          mask={visible ? mask : undefined}
          selected={visible ? selected : null}
          onSelect={selectable && visible ? (f) => onSelect(f === selected ? null : f) : undefined}
          caption={visible ? (selectable ? "Tap one of your lit frequencies to choose it." : "Your four active frequencies, one per column.") : undefined}
        />
        {!visible && (
          <div className="curtain" role="status">
            {status === "reading" ? (
              <p><span className="spinner" aria-hidden /> Decrypting your signals on this device… <br /><small>Your wallet signs a read permit; only this wallet can open them.</small></p>
            ) : status === "error" ? (
              <p className="error">Could not open your signals: {err} <br /><button className="btn small" onClick={() => { setStatus("idle"); ensure(); }}>Try again</button></p>
            ) : (
              <p>Your four signals are hidden here. <strong>Hold to view</strong> (or <strong>Open terminal</strong>) to see which frequencies are lit for you.</p>
            )}
          </div>
        )}
      </div>

      <div className="terminal-actions">
        <button
          type="button"
          className="btn ghost-btn"
          onPointerDown={startHold}
          onPointerUp={endHold}
          onPointerLeave={endHold}
          onPointerCancel={endHold}
          onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); startHold(); } }}
          onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") endHold(); }}
          onContextMenu={(e) => e.preventDefault()}
        >
          Hold to view
        </button>
        <button type="button" className="btn" aria-pressed={open} onClick={() => { if (open) setOpen(false); else { setOpen(true); ensure(); } }}>
          {open ? "Cover" : "Open terminal"}
        </button>
      </div>
      {selected !== null && visible && <p className="selected-note">Selected: <strong>{freqLong(selected)}</strong></p>}
      {readMs !== undefined && <p className="muted tiny">Private read took {(readMs / 1000).toFixed(1)} s.</p>}
    </section>
  );
}
