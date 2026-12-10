// Plays real Signal Room matches on Sepolia from Node and records latency for every step.
// Usage: tsx src/live-match.ts <contract> [pair|ghost]
import { readFileSync, writeFileSync } from "node:fs";
import { parseEventLogs, parseEther, type Hex, type Address } from "viem";
import { generatePrivateKey } from "viem/accounts";
import { makeSdk, publicClient } from "./sdk.js";

const ADDR = process.argv[2] as Address;
const MODE = (process.argv[3] ?? "pair") as "pair" | "ghost";
const abi = JSON.parse(readFileSync(new URL("./SignalRoom.abi.json", import.meta.url), "utf8"));
const FLOOR: Record<string, bigint> = { createGhostRoom: 3_100_000n, joinRoom: 1_900_000n, lockChoice: 2_900_000n, settleAttempt: 1_400_000n, settleChallenge: 3_700_000n };
const rows: { step: string; ms: number; tx?: string; gas?: string; note?: string }[] = [];
const rec = (step: string, ms: number, extra: Partial<(typeof rows)[0]> = {}) => {
  rows.push({ step, ms, ...extra });
  console.log(`${step.padEnd(34)} ${String(ms).padStart(6)} ms ${extra.tx ?? ""} ${extra.note ?? ""}`);
};

const A = makeSdk(process.env.DEPLOYER_PRIVATE_KEY as Hex);
const drip = makeSdk(process.env.DRIP_PRIVATE_KEY as Hex);
const B = makeSdk(generatePrivateKey());

async function tx(who: ReturnType<typeof makeSdk>, fn: string, args: unknown[], label = fn) {
  const t0 = Date.now();
  // FHE input verification costs more gas on-chain than eth_estimateGas reports: add a 60% margin.
  const est = await publicClient.estimateContractGas({ account: who.account, address: ADDR, abi, functionName: fn, args });
  const hash = await who.walletClient.writeContract({ address: ADDR, abi, functionName: fn, args, gas: ((est * 16n) / 10n > (FLOOR[fn] ?? 0n) ? (est * 16n) / 10n : FLOOR[fn]) });
  const rc = await publicClient.waitForTransactionReceipt({ hash });
  if (rc.status !== "success") throw new Error(`${fn} reverted: ${hash}`);
  rec(label, Date.now() - t0, { tx: hash, gas: rc.gasUsed.toString() });
  return rc;
}
const roomRaw = async (id: bigint) => (await publicClient.readContract({ address: ADDR, abi, functionName: "getRoom", args: [id] })) as any[];
const room = async (id: bigint, need: (r: any[]) => boolean = () => true) => {
  for (let k = 0; ; k++) { const r = await roomRaw(id); if (need(r) || k > 20) return r; await new Promise((res) => setTimeout(res, 1500)); }
};
const ZERO = "0x" + "0".repeat(64);
const chRaw = async (id: bigint, i: number) => (await publicClient.readContract({ address: ADDR, abi, functionName: "getChallenge", args: [id, i] })) as any;
// The RPC is load-balanced: a read right after a receipt can come from a node one block behind. Re-read until the
// handles this step needs are set.
const ch = async (id: bigint, i: number, need: (c: any) => boolean = () => true) => {
  for (let k = 0; ; k++) { const c = await chRaw(id, i); if (need(c) || k > 20) return c; await new Promise((r) => setTimeout(r, 1500)); }
};
async function readOwn(who: ReturnType<typeof makeSdk>, h: Hex, label: string) {
  const t0 = Date.now();
  const v = await who.sdk.decryption.decryptValues([{ encryptedValue: h, contractAddress: ADDR }]);
  rec(label, Date.now() - t0);
  return Number(v[h]);
}
async function pub(handles: Hex[], label: string) {
  const t0 = Date.now();
  // The ACL grant can take a few seconds to be visible to the relayer after the receipt: retry with backoff.
  let r: Awaited<ReturnType<typeof A.sdk.decryption.decryptPublicValues>> | undefined;
  for (let i = 0; ; i++) {
    try { r = await A.sdk.decryption.decryptPublicValues(handles); break; }
    catch (e: any) { if (i >= 12 || !/not allowed for public decryption/i.test(String(e?.cause?.message ?? e?.message))) throw e; await new Promise((s) => setTimeout(s, 2500)); }
  }
  rec(label, Date.now() - t0, { note: `${handles.length} handle(s)` });
  return r!;
}
async function lock(who: ReturnType<typeof makeSdk>, id: bigint, v: number, label: string) {
  const t0 = Date.now();
  const e = await who.sdk.encrypt({ values: [{ value: BigInt(v), type: "euint8" }], contractAddress: ADDR, userAddress: who.account.address });
  rec(`${label}: encrypt on device`, Date.now() - t0);
  return tx(who, "lockChoice", [id, e.encryptedValues[0], e.inputProof], `${label}: lockChoice tx`);
}
const bit = (m: number, i: number) => (m >> i) & 1;

let id: bigint;
if (MODE === "pair") {
  const t0 = Date.now();
  const h = await drip.walletClient.sendTransaction({ to: B.account.address, value: parseEther("0.01") });
  await publicClient.waitForTransactionReceipt({ hash: h });
  rec("fund operator B (drip)", Date.now() - t0, { tx: h });
  const rc = await tx(A, "createRoom", [B.account.address]);
  id = (parseEventLogs({ abi, logs: rc.logs, eventName: "RoomCreated" })[0] as any).args.roomId;
  await tx(B, "joinRoom", [id], "joinRoom + draw");
} else {
  const rc = await tx(A, "createGhostRoom", [], "createGhostRoom + draw");
  id = (parseEventLogs({ abi, logs: rc.logs, eventName: "RoomCreated" })[0] as any).args.roomId;
}
console.log(`room ${id}`);

for (let i = 0; i < 3; i++) {
  console.log(`--- challenge ${i + 1}`);
  const c = await ch(id, i, (x) => x.maskA !== ZERO);
  const a = await readOwn(A, c.maskA, "A private read (user decrypt)");
  // Protocol: A says 'upper' (1) if columns 1-2 share a row; B deduces the half.
  await tx(A, "sendClue", [id, (bit(a, 0) ^ bit(a, 1)) === 0 ? 1 : 2], "A clue");
  let half: number;
  if (MODE === "pair") {
    const b = await readOwn(B, c.maskB, "B private read (user decrypt)");
    const clueA = Number((await ch(id, i, (c) => Number(c.clueA) > 0)).clueA);
    const aSame = clueA === 1; // A's columns 1-2 have the same row
    const bSame = (bit(b, 0) ^ bit(b, 1)) === 0;
    half = aSame === bSame ? 1 : 0; // equal parity => shared column is in 3-4
    await tx(B, "sendClue", [id, half + 1], "B clue");
    const cols = half ? [2, 3] : [0, 1];
    await lock(A, id, 2 * cols[0] + bit(a, cols[0]), "A");
    await lock(B, id, 2 * cols[0] + bit(b, cols[0]), "B");
    let r = await pub([(await ch(id, i, (c) => c.success[0] !== ZERO)).success[0]], "public decrypt: attempt result");
    await tx(A, "settleAttempt", [id, r.abiEncodedClearValues, r.decryptionProof], "settleAttempt tx");
    if (Number((await room(id, (r) => Number(r[4]) !== 4))[4]) === 3) {
      await lock(A, id, 2 * cols[1] + bit(a, cols[1]), "A (2nd)");
      await lock(B, id, 2 * cols[1] + bit(b, cols[1]), "B (2nd)");
    }
  } else {
    const g = (await ch(id, i)).ghostHalf as Hex;
    const r0 = await pub([g], "public decrypt: Ghost clue");
    await tx(A, "settleGhostClue", [id, r0.abiEncodedClearValues, r0.decryptionProof], "settleGhostClue tx");
    half = Number((await ch(id, i, (c) => Number(c.clueB) > 0)).clueB) - 1;
    const cols = half ? [2, 3] : [0, 1];
    await lock(A, id, 2 * cols[0] + bit(a, cols[0]), "A");
    const r = await pub([(await ch(id, i, (c) => c.success[0] !== ZERO)).success[0]], "public decrypt: attempt result");
    await tx(A, "settleAttempt", [id, r.abiEncodedClearValues, r.decryptionProof], "settleAttempt tx");
    if (Number((await room(id, (r) => Number(r[4]) !== 4))[4]) === 3) await lock(A, id, 2 * cols[1] + bit(a, cols[1]), "A (2nd)");
  }
  await room(id, (r) => Number(r[4]) === 5);
  const handles = (await publicClient.readContract({ address: ADDR, abi, functionName: "revealHandles", args: [id] })) as Hex[];
  const r = await pub(handles, "public decrypt: transcript");
  await tx(A, "settleChallenge", [id, r.abiEncodedClearValues, r.decryptionProof], i < 2 ? "settleChallenge + next draw" : "settleChallenge (final)");
  const done = await ch(id, i, (c) => c.revealed);
  console.log(`points ${done.points}  masks A=${done.clearMaskA} B=${done.clearMaskB}  sel A=${done.clearSelA} B=${done.clearSelB}`);
}
const R = await room(id);
console.log(`MATCH ${MODE} room ${id}: phase ${R[4]} rating ${R[6]}/6`);
writeFileSync(`live-${MODE}-room${id}.json`, JSON.stringify({ contract: ADDR, room: id.toString(), rating: Number(R[6]), playerB: B.account.address, rows }, null, 2));
process.exit(0);
