"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { isAddress, parseEventLogs, type Hex } from "viem";
import { abi } from "@/lib/chain";
import { simpleTx, type Step } from "@/lib/actions";
import { explainError } from "@/lib/chain";
import type { Wallet } from "@/lib/wallet";
import { WalletPicker } from "@/components/WalletPicker";
import { Back, Notice, StepList } from "@/components/ui";
import { GasHelp, needsGas } from "@/components/GasHelp";

function NewRoom() {
  const mode = useSearchParams().get("mode") === "ghost" ? "ghost" : "friend";
  const router = useRouter();
  const [wallet, setWallet] = useState<Wallet>();
  const [partner, setPartner] = useState("");
  const [steps, setSteps] = useState<Step[]>([]);
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  const badPartner = partner.trim() !== "" && (!isAddress(partner.trim()) || partner.trim().toLowerCase() === wallet?.address.toLowerCase());

  const create = async () => {
    if (!wallet) return;
    setBusy(true); setErr(undefined);
    try {
      const rc = mode === "ghost"
        ? await simpleTx(wallet, "createGhostRoom", [], "Create the room and draw the first challenge", setSteps)
        : await simpleTx(wallet, "createRoom", [partner.trim() ? partner.trim() : "0x0000000000000000000000000000000000000000"], "Create the room", setSteps);
      const ev = parseEventLogs({ abi: abi as any, logs: rc.logs, eventName: "RoomCreated" })[0] as any;
      router.replace(`/play?room=${ev.args.roomId as bigint}`);
    } catch (e) { setErr(explainError(e)); setBusy(false); }
  };

  return (
    <div className="narrow">
      <Back />
      <h1>{mode === "ghost" ? "Train with the Ghost" : "Play with a friend"}</h1>
      {mode === "ghost" ? (
        <p>You are Operator A. Ghost picks the only shared frequency and tells you which half it’s in. Try one of your lit signals in that half; you have two attempts. <a href="/how#practice">Try a practice round first</a>.</p>
      ) : (
        <p>You are Operator A. Send your friend the invite link; the first eligible wallet to join becomes Operator B. Play on a call, but keep your signals secret.</p>
      )}
      <Notice kind="warn">When each challenge ends, its signals and choices become <strong>permanently public</strong> on Sepolia, linked to the wallets that played. Wallets, timing and room membership are visible. Nothing here proves that nobody cheated out loud.</Notice>

      {!wallet ? (
        <WalletPicker slot="me" onReady={setWallet} cta="Start" />
      ) : (
        <div className="panel">
          <p>Playing as <strong>{wallet.label}</strong> <code>{wallet.address}</code></p>
          <button className="btn small" disabled={busy} onClick={() => { setWallet(undefined); setErr(undefined); setSteps([]); }}>Change wallet</button>
          {mode === "friend" && (
            <details><summary>Invite a specific wallet (optional)</summary><label className="field">
              Partner&apos;s address (optional)
              <input value={partner} onChange={(e) => setPartner(e.target.value)} placeholder="0x… leave empty to let anyone with the link join" spellCheck={false} />
              {badPartner && <span className="error">That is not a valid address, or it is your own.</span>}
            </label></details>
          )}
          <button className="btn primary big" disabled={busy || badPartner} onClick={create}>{mode === "ghost" ? "Start against Ghost" : "Create the room"}</button>
          <StepList steps={steps} />
          {err && <Notice kind="error">{err}{needsGas(err) && <GasHelp address={wallet.address} />}</Notice>}
        </div>
      )}
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={<p className="narrow">Loading…</p>}><NewRoom /></Suspense>;
}
