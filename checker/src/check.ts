// Independent, read-only Signal Room checker. Reads Sepolia directly (no website involved), re-requests the public
// decryption of every opened handle from the Zama network, compares with what the contract stored, and recomputes the
// score from the rules. Usage: npm run check -- <roomId> [contractAddress]
import { readFileSync } from "node:fs";
import { type Address, type Hex } from "viem";
import { makeSdk, publicClient, logsClient } from "./sdk.js";

const args = process.argv.slice(2).filter(a => !a.startsWith("--"));
const partial = process.argv.includes("--partial");
const roomId = BigInt(args[0] ?? "2");
const ADDR = (args[1] ?? "0x927639f34D95505678c3426E5D6c2dAfBEe156B3") as Address;
const DEPLOY_BLOCK = BigInt(process.env.DEPLOY_BLOCK ?? "12308172");
const abi = JSON.parse(readFileSync(new URL("./SignalRoom.abi.json", import.meta.url), "utf8"));

// ---- the rules, written independently of the website
const bit = (m: number, i: number) => (m >> i) & 1;
const active = (m: number, f: number) => bit(m, f >> 1) === (f & 1);
const connects = (a: number, b: number, fa: number, fb: number) => fa === fb && active(a, fa) && active(b, fb);
const shared = (a: number, b: number) => [0, 1, 2, 3].filter((c) => bit(a, c) === bit(b, c));

let failures = 0;
const ok = (cond: boolean, msg: string) => { console.log(`${cond ? "  ✓" : "  ✗"} ${msg}`); if (!cond) failures++; };

const room = (await publicClient.readContract({ address: ADDR, abi, functionName: "getRoom", args: [roomId] })) as any[];
const [playerA, playerB, , ghost, phase, idx, rating] = room;
console.log(`Signal Room checker · contract ${ADDR} · Sepolia 11155111 · room ${roomId}`);
console.log(`players A ${playerA} B ${ghost ? "Ghost (onchain bot)" : playerB} · phase ${phase} · stored rating ${rating}/6`);
if (Number(phase) === 0) { console.log("room does not exist"); process.exit(2); }

// events: which handles were opened, in which order, by which transactions
const latest = await logsClient.getBlockNumber();
const logs: any[] = [];
for (let from = DEPLOY_BLOCK; from <= latest; from += 25_000n) {
  const to = from + 24_999n > latest ? latest : from + 24_999n;
  logs.push(...(await logsClient.getContractEvents({ address: ADDR, abi, args: { roomId }, fromBlock: from, toBlock: to } as any)));
}
const { sdk } = makeSdk();
let total = 0;
let revealedCount = 0;
for (let i = 0; i <= Number(idx) && i < 3; i++) {
  const c = (await publicClient.readContract({ address: ADDR, abi, functionName: "getChallenge", args: [roomId, i] })) as any;
  console.log(`\nChallenge ${i + 1}`);
  if (!c.revealed) { console.log("  not finished: still encrypted, nothing to check"); continue; }
  revealedCount++;
  const a = Number(c.clearMaskA), b = Number(c.clearMaskB);
  const two = Number(c.result[1]) !== 0;
  const draw = logs.find((l) => l.eventName === "ChallengeDrawn" && Number(l.args.challenge) === i);
  const rev = logs.find((l) => l.eventName === "RevealRequested" && Number(l.args.challenge) === i);
  const settled = logs.find((l) => l.eventName === "ChallengeSettled" && Number(l.args.challenge) === i);
  console.log(`  drawn in ${draw?.transactionHash} · opened in ${rev?.transactionHash} · settled in ${settled?.transactionHash}`);

  // 1. the opened handles are the challenge's own handles, in the contract's fixed order
  const expectH: Hex[] = [c.maskA, c.maskB, c.selA[0], ...(ghost ? [] : [c.selB[0]]), ...(two ? [c.selA[1], ...(ghost ? [] : [c.selB[1]]), c.success[1]] : []), ...(ghost ? [c.selB[0]] : [])];
  const opened = (rev?.args.handles ?? []) as Hex[];
  ok(opened.length === expectH.length && opened.every((h, k) => h.toLowerCase() === expectH[k].toLowerCase()), `opened ${opened.length} handles match the stored handles in the fixed order`);
  ok(draw && draw.args.maskA === c.maskA && draw.args.maskB === c.maskB, "the masks opened are the ones emitted at the draw (no replacement)");

  // 2. ask the Zama network ourselves and compare with what the contract stored
  const r = await sdk.decryption.decryptPublicValues(opened);
  const vals = opened.map((h) => Number(r.clearValues[h] as any));
  const stored = [a, b, Number(c.clearSelA[0]), ...(ghost ? [] : [Number(c.clearSelB[0])]), ...(two ? [Number(c.clearSelA[1]), ...(ghost ? [] : [Number(c.clearSelB[1])]), Number(c.result[1]) === 1 ? 1 : 0] : []), ...(ghost ? [Number(c.clearSelB[0])] : [])];
  ok(vals.length === stored.length && vals.every((v, k) => v === stored[k]), `public decryption [${vals.join(", ")}] equals stored [${stored.join(", ")}]`);
  if (Number(c.result[0])) {
    const r0 = await sdk.decryption.decryptPublicValues([c.success[0]]);
    ok((Number(r0.clearValues[c.success[0]] as any) === 1) === (Number(c.result[0]) === 1), "attempt 1 result equals its public decryption");
  }

  // 3. recompute everything from the rules
  ok(shared(a, b).length === 1, `signals A=${a.toString(2).padStart(4, "0")} B=${b.toString(2).padStart(4, "0")} share exactly one frequency`);
  const res = [connects(a, b, Number(c.clearSelA[0]), Number(c.clearSelB[0]))];
  if (two) res.push(connects(a, b, Number(c.clearSelA[1]), Number(c.clearSelB[1])));
  ok(res.every((x, t) => x === (Number(c.result[t]) === 1)), `attempt results recomputed: ${res.map((x) => (x ? "connected" : "missed")).join(", ")}`);
  ok(!(res[0] && two), "no second attempt after a connection");
  const pts = res[0] ? 2 : res[1] ? 1 : 0;
  ok(pts === Number(c.points), `points recomputed ${pts} = stored ${c.points}`);
  if (ghost) {
    const g = shared(a, b)[0];
    ok(Number(c.clearSelB[0]) === 2 * g + bit(a, g), "Ghost chose the lowest shared frequency (its public rule)");
    ok(Number(c.clueB) === (g >> 1) + 1, "Ghost's clue named the true half");
  }
  total += pts;
}
console.log(`\nRating recomputed ${total}/6, stored ${rating}/6`);
ok(total === Number(rating), "match rating matches settled challenges");
if (!partial) ok(Number(phase) === 6 && Number(idx) === 2 && revealedCount === 3, "full match finished with three revealed challenges");
console.log(failures ? `\nFAILED: ${failures} check(s)` : (partial ? "\nPARTIAL TRANSCRIPT CHECKS PASSED (not full-match verification)" : "\nALL CHECKS PASSED"));
console.log("Note: KMS signatures authenticate decryptions under Zama's trust model; they do not prove randomness quality or what players said aloud.");
process.exit(failures ? 1 : 0);
