"use client";
import type { Hex } from "viem";
import { abi, publicClient, send, type Writer } from "./chain";
import { CONTRACT } from "./config";
import { encryptChoice, publicDecrypt } from "./fhe";
import type { Wallet } from "./wallet";

export type Step = { label: string; state: "todo" | "doing" | "done" | "error"; detail?: string; tx?: Hex; ms?: number };
export type OnSteps = (s: Step[]) => void;

function tracker(labels: string[], on: OnSteps) {
  const steps: Step[] = labels.map((label) => ({ label, state: "todo" }));
  let t0 = performance.now();
  const emit = () => on(steps.map((s) => ({ ...s })));
  emit();
  return {
    start(i: number, detail?: string) { t0 = performance.now(); steps[i] = { ...steps[i], state: "doing", detail }; emit(); },
    done(i: number, extra: Partial<Step> = {}) { steps[i] = { ...steps[i], ...extra, state: "done", ms: Math.round(performance.now() - t0) }; emit(); },
    fail(i: number, detail: string) { steps[i] = { ...steps[i], state: "error", detail }; emit(); },
    finish(detail: string) { steps.forEach((step, i) => { steps[i] = { ...step, state: "done", detail: i === steps.length - 1 ? detail : step.detail }; }); emit(); },
    note(i: number, extra: Partial<Step>) { steps[i] = { ...steps[i], ...extra }; emit(); },
  };
}

const ZERO = ("0x" + "0".repeat(64)) as Hex;

/** Encrypt on device -> sign -> sent -> sealed onchain. */
export async function lockChoice(wallet: Wallet, roomId: bigint, freq: number, on: OnSteps) {
  const t = tracker(["Encrypting on your device", wallet.kind === "injected" ? "Waiting for your signature" : "Signing with the demo wallet", "Sent to Sepolia", "Sealed onchain"], on);
  let i = 0;
  try {
    t.start(0, "First time on this device: downloading the encryption key can take a while.");
    const { handle, proof } = await encryptChoice(wallet, freq);
    t.done(0); i = 1; t.start(1);
    await send(wallet.client as Writer, "lockChoice", [roomId, handle, proof], (tx) => { t.done(1, { tx }); i = 2; t.start(2); t.done(2, { tx }); i = 3; t.start(3); });
    t.done(3);
  } catch (e) {
    t.fail(i, String((e as any)?.message ?? e));
    throw e;
  }
}

export type SettleKind = "ghostClue" | "attempt" | "challenge";

/**
 * Anyone can settle: read the handles the contract expects, ask the Zama network for the public decryption and
 * its KMS proof, and submit both. The contract checks the signatures; it never takes handles from the caller.
 */
export async function settle(kind: SettleKind, roomId: bigint, payer: Wallet, on: OnSteps, target?: { challenge: number; attempt: number }) {
  const t = tracker(["Reading the sealed values", "Zama network decrypting (with proof)", "Submitting the proof", "Verified onchain"], on);
  let i = 0;
  let expectedChallenge = target?.challenge;
  const completed = (room: any, ch: any) => expectedChallenge !== undefined && (Number(room[5]) > expectedChallenge || (Number(room[5]) === expectedChallenge && (kind === "ghostClue" ? Number(ch.clueB) > 0 : kind === "attempt" ? Number(ch.result?.[target?.attempt ?? 0]) > 0 : ch.revealed === true)));
  try {
    t.start(0);
    let handles: Hex[] = [];
    for (let k = 0; k < 20; k++) {
      // read at one block so the phase and the handles agree even on a load-balanced RPC
      const blockNumber = await publicClient.getBlockNumber();
      let room: any, ch: any;
      try {
        room = await publicClient.readContract({ address: CONTRACT, abi, functionName: "getRoom", args: [roomId], blockNumber });
        ch = await publicClient.readContract({ address: CONTRACT, abi, functionName: "getChallenge", args: [roomId, room[5]], blockNumber });
      } catch { await new Promise((r) => setTimeout(r, 1500)); continue; }
      const phase = Number(room[4]);
      expectedChallenge ??= Number(room[5]);
      if (completed(room, ch)) { t.finish("Another player has already completed this step."); return; }
      if (kind === "ghostClue" && phase === 2) handles = [ch.ghostHalf];
      if (kind === "attempt" && phase === 4) handles = [ch.success[Number(ch.attempt)]];
      if (kind === "challenge" && phase === 5)
        handles = [...((await publicClient.readContract({ address: CONTRACT, abi, functionName: "revealHandles", args: [roomId], blockNumber })) as Hex[])];
      if (handles.length && !handles.includes(ZERO)) break;
      handles = [];
      await new Promise((r) => setTimeout(r, 1500));
    }
    if (!handles.length) throw new Error("Nothing to settle right now (someone may have settled it already).");
    t.done(0, { detail: `${handles.length} value${handles.length > 1 ? "s" : ""}, in the contract's fixed order` });
    i = 1; t.start(1);
    const r = await publicDecrypt(handles, payer);
    t.done(1); i = 2; t.start(2);
    const fn = kind === "ghostClue" ? "settleGhostClue" : kind === "attempt" ? "settleAttempt" : "settleChallenge";
    await send(payer.client as Writer, fn, [roomId, r.abiEncodedClearValues, r.decryptionProof], (tx) => { t.done(2, { tx }); i = 3; t.start(3); });
    t.done(3);
  } catch (e) {
    // Both players may relay the same proof. A successful relay by the partner is normal progress.
    if (expectedChallenge !== undefined) {
      try {
        const latest = await publicClient.readContract({ address: CONTRACT, abi, functionName: "getRoom", args: [roomId] }) as any;
        const challenge = await publicClient.readContract({ address: CONTRACT, abi, functionName: "getChallenge", args: [roomId, expectedChallenge] }) as any;
        if (completed(latest, challenge)) {
          t.finish("Another player has already completed this step."); return;
        }
      } catch { /* keep the original error when chain state cannot be confirmed */ }
    }
    t.fail(i, String((e as any)?.message ?? e));
    throw e;
  }
}

/** Single-step transactions (create, join, clue, expire, cancel). */
export async function simpleTx(wallet: Wallet, fn: string, args: unknown[], label: string, on: OnSteps) {
  const t = tracker([wallet.kind === "injected" ? `${label}: confirm in your wallet` : `${label}: signing`, "Confirmed onchain"], on);
  let i = 0;
  try {
    t.start(0);
    const rc = await send(wallet.client as Writer, fn, args, (tx) => { t.done(0, { tx }); i = 1; t.start(1); });
    t.done(1);
    return rc;
  } catch (e) {
    t.fail(i, String((e as any)?.message ?? e));
    throw e;
  }
}
