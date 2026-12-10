// Gate 0 (no funds): the Sepolia relayer is reachable, keys download, an input encrypts with a proof.
import { makeSdk } from "./sdk.js";
const { sdk, account } = makeSdk();
const t0 = Date.now();
const r = await sdk.encrypt({ values: [{ value: 5n, type: "euint8" }], contractAddress: "0x000000000000000000000000000000000000dEaD", userAddress: account.address });
console.log(JSON.stringify({ ok: true, ms: Date.now() - t0, handle: r.encryptedValues[0], proofBytes: (r.inputProof.length - 2) / 2 }));
sdk.terminate?.();
process.exit(0);
