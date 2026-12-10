// Section 12 gates 2-4 and 6 on real Sepolia, against the deployed Probe contract.
import { readFileSync, writeFileSync } from "node:fs";
import { parseEventLogs, type Hex, type Address } from "viem";
import { makeSdk, publicClient } from "./sdk.js";

const PROBE = process.argv[2] as Address;
const abi = JSON.parse(readFileSync("../contracts/artifacts/contracts/Probe.sol/Probe.json", "utf8")).abi;
const log: Record<string, unknown>[] = [];
const step = (name: string, data: Record<string, unknown>) => { const e = { step: name, ...data }; log.push(e); console.log(JSON.stringify(e)); };
const t = () => Date.now();

const owner = makeSdk(process.env.DEPLOYER_PRIVATE_KEY as Hex); // funded
const other = makeSdk(); // fresh, unfunded: decryption needs only a signature, no gas

async function send(fn: string, args: unknown[]) {
  const t0 = t();
  const hash = await owner.walletClient.writeContract({ address: PROBE, abi, functionName: fn, args });
  const rc = await publicClient.waitForTransactionReceipt({ hash });
  if (rc.status !== "success") throw new Error(`${fn} reverted ${hash}`);
  return { hash, rc, ms: t0 ? t() - t0 : 0 };
}

// Gate 2: draw randEuint8(16), user-decrypt as the owner
const d = await send("draw", []);
const ev = parseEventLogs({ abi, logs: d.rc.logs, eventName: "Drawn" })[0] as any;
const id = ev.args.id as bigint, handle = ev.args.handle as Hex;
step("draw", { tx: d.hash, ms: d.ms, id: id.toString(), handle, gas: d.rc.gasUsed.toString() });
let t0 = t();
const mine = await owner.sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: PROBE }]);
step("userDecrypt(owner)", { ms: t() - t0, value: String(mine[handle]), inRange: Number(mine[handle]) < 16 });

// Gate 4: denied read by a second wallet
t0 = t();
try {
  const v = await other.sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: PROBE }]);
  step("DENIED-READ-FAILED: other wallet read the value!", { v: String(v[handle]) });
  process.exitCode = 1;
} catch (e: any) {
  step("userDecrypt(other wallet) denied", { ms: t() - t0, wallet: other.account.address, error: `${e?.name}: ${String(e?.message).slice(0, 300)}` });
}

// Gate 3: publish -> publicDecrypt -> checkSignatures on-chain
const p = await send("publish", [id]);
step("makePubliclyDecryptable", { tx: p.hash, ms: p.ms });
t0 = t();
const pub = await other.sdk.decryption.decryptPublicValues([handle]);
step("publicDecrypt", { ms: t() - t0, clear: String(pub.clearValues[handle]), proofBytes: (pub.decryptionProof.length - 2) / 2 });
const v = await send("verify", [id, pub.abiEncodedClearValues, pub.decryptionProof]);
const info = (await publicClient.readContract({ address: PROBE, abi, functionName: "info", args: [id] })) as any[];
step("checkSignatures on-chain", { tx: v.hash, ms: v.ms, verified: info[2], storedClear: Number(info[3]), matchesUserDecrypt: Number(info[3]) === Number(mine[handle]) });

// Invalid proof is rejected on-chain (simulation)
try {
  const bad = (pub.decryptionProof.slice(0, -10) + "0000000000") as Hex;
  await publicClient.simulateContract({ account: owner.account, address: PROBE, abi, functionName: "verify", args: [id, pub.abiEncodedClearValues, bad] });
  step("INVALID-PROOF-ACCEPTED", {});
} catch (e: any) { step("invalid proof rejected", { error: String(e?.shortMessage ?? e?.message).slice(0, 160) }); }

// Gate 6: column-forcing draw, each mask readable only by its own wallet, always >=1 shared column
for (let i = 0; i < 3; i++) {
  const pr = await send("drawPair", [other.account.address]);
  const evs = parseEventLogs({ abi, logs: pr.rc.logs, eventName: "Drawn" }) as any[];
  const ha = evs[0].args.handle as Hex, hb = evs[1].args.handle as Hex;
  const a = Number((await owner.sdk.decryption.decryptValues([{ encryptedValue: ha, contractAddress: PROBE }]))[ha]);
  const b = Number((await other.sdk.decryption.decryptValues([{ encryptedValue: hb, contractAddress: PROBE }]))[hb]);
  let crossDenied = 0;
  for (const [s, h] of [[owner, hb], [other, ha]] as const) {
    try { await s.sdk.decryption.decryptValues([{ encryptedValue: h, contractAddress: PROBE }]); } catch { crossDenied++; }
  }
  const shared = [0, 1, 2, 3].filter((c) => ((a >> c) & 1) === ((b >> c) & 1)).length;
  step("drawPair", { tx: pr.hash, gas: pr.rc.gasUsed.toString(), shared, crossReadsDenied: `${crossDenied}/2` });
}
writeFileSync(`gate-log-${Date.now()}.json`, JSON.stringify(log, null, 2));
process.exit(process.exitCode ?? 0);
