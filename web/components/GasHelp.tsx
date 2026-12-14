"use client";
import { useState } from "react";

export const SEPOLIA_FAUCET = "https://cloud.google.com/application/web3/faucet/ethereum/sepolia";
export const needsGas = (message?: string) => /test ETH|insufficient funds|enough.*gas/i.test(message ?? "");

export function GasHelp({ address }: { address?: string }) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  return <div className="gas-help">
    <p>Get free Sepolia test ETH, then return here and retry. The faucet opens in a new tab and may ask you to sign in.</p>
    {address && <input aria-label="Wallet address for faucet" readOnly value={address} onFocus={e => e.currentTarget.select()} />}
    <div className="row-buttons">
      <a className="btn small" href={SEPOLIA_FAUCET} target="_blank" rel="noreferrer">Get free test ETH ↗</a>
      {address && <button className="btn small" onClick={async () => {
        try { await navigator.clipboard.writeText(address); setCopied(true); setCopyError(false); }
        catch { setCopyError(true); }
      }}>{copied ? "Address copied" : "Copy wallet address"}</button>}
    </div>
    {copyError && <p role="status">Select the address above and copy it manually.</p>}
  </div>;
}
