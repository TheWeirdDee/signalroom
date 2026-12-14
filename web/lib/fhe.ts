"use client";
// Browser FHE: Zama SDK with the web() transport. Loaded lazily so nothing runs during server rendering.
import type { Hex } from "viem";
import { CONTRACT, RPC_URL } from "./config";
import { publicClient } from "./chain";
import type { Wallet } from "./wallet";

type Sdk = import("@zama-fhe/sdk").ZamaSDK;
const sdks = new Map<string, Promise<Sdk>>();
export function resetWalletSdks() { sdks.clear(); }
let readOnly: Promise<Sdk> | null = null;

async function build(wallet?: Wallet): Promise<Sdk> {
  const [{ createConfig }, { ZamaSDK, memoryStorage }, { web }, { sepolia }] = await Promise.all([
    import("@zama-fhe/sdk/viem"), import("@zama-fhe/sdk"), import("@zama-fhe/sdk/web"), import("@zama-fhe/sdk/chains"),
  ]);
  const chain = { ...sepolia, network: RPC_URL } as const;
  // Public decryption needs no wallet, but the SDK expects a signer object: give read-only use a throwaway key
  // that never signs or pays anything.
  let walletClient = wallet?.client as any;
  if (!walletClient) {
    const [{ createWalletClient, http }, { generatePrivateKey, privateKeyToAccount }, { sepolia: viemSepolia }] = await Promise.all([import("viem"), import("viem/accounts"), import("viem/chains")]);
    walletClient = createWalletClient({ account: privateKeyToAccount(generatePrivateKey()), chain: viemSepolia, transport: http(RPC_URL) });
  }
  // memoryStorage: decryption permits live only in this tab's memory and vanish on reload.
  const cfg = createConfig({
    chains: [chain], publicClient: publicClient as any, walletClient,
    storage: memoryStorage, relayers: { [chain.id]: web() },
  } as any);
  return new ZamaSDK(cfg as any);
}

export function sdkFor(wallet: Wallet): Promise<Sdk> {
  const k = wallet.address.toLowerCase();
  if (!sdks.has(k)) sdks.set(k, build(wallet).catch((e) => { sdks.delete(k); throw e; }));
  return sdks.get(k)!;
}
export function sdkReadOnly(): Promise<Sdk> {
  if (!readOnly) readOnly = build().catch((e) => { readOnly = null; throw e; });
  return readOnly;
}

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error(`${what} timed out after ${Math.round(ms / 1000)} s. Check your connection and try again.`)), ms);
    p.then((v) => { clearTimeout(t); res(v); }, (e) => { clearTimeout(t); rej(e); });
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Signed user decryption of values this wallet is allowed to read. */
export async function readPrivate(wallet: Wallet, handles: Hex[]): Promise<Record<string, number>> {
  let lastErr: unknown;
  // A freshly granted permission can take a few seconds to reach the decryption network.
  for (let i = 0; i < 5; i++) {
    try {
      const sdk = await sdkFor(wallet);
      const v = await withTimeout(sdk.decryption.decryptValues(handles.map((h) => ({ encryptedValue: h, contractAddress: CONTRACT }))), 60_000, "Private read");
      return Object.fromEntries(handles.map((h) => [h, Number(v[h as keyof typeof v])]));
    } catch (e) {
      lastErr = e;
      const m = String((e as any)?.message) + String((e as any)?.cause?.message);
      if (!/not entitled|propagat|timed? ?out|network|fetch/i.test(m)) throw e;
      // a network failure may have left the SDK holding a failed download: start fresh next time
      if (/timed? ?out|network|fetch/i.test(m)) sdks.delete(wallet.address.toLowerCase());
      await sleep(2500);
    }
  }
  throw lastErr;
}

/** Try to read a value this wallet is NOT allowed to read. Used for the live "denied read" demonstration. */
export async function attemptRead(wallet: Wallet, handle: Hex): Promise<{ ok: true; value: number } | { ok: false; denied: boolean; error: string }> {
  try {
    const sdk = await withTimeout(sdkFor(wallet), 30_000, "Wallet setup");
    const v = await withTimeout(sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: CONTRACT }]), 60_000, "Access check");
    return { ok: true, value: Number(v[handle as keyof typeof v]) };
  } catch (e: any) {
    const error = `${e?.name ?? "Error"}: ${String(e?.message ?? e)}`;
    return { ok: false, denied: /NotEntitled|not entitled|not authorized|unauthori[sz]ed|access denied/i.test(error), error };
  }
}

/** Encrypts a frequency (0..7) on this device for this wallet and the game contract.
 *  If the key download or proof request fails or hangs (a dropped connection can leave the SDK waiting forever),
 *  the SDK for this wallet is thrown away and the work is retried once on a fresh one. */
export async function encryptChoice(wallet: Wallet, freq: number): Promise<{ handle: Hex; proof: Hex }> {
  const k = wallet.address.toLowerCase();
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const sdk = await sdkFor(wallet);
      const r = await withTimeout(sdk.encrypt({ values: [{ value: BigInt(freq), type: "euint8" }], contractAddress: CONTRACT, userAddress: wallet.address }), 120_000, "Encryption");
      return { handle: r.encryptedValues[0] as Hex, proof: r.inputProof as Hex };
    } catch (e) {
      lastErr = e;
      sdks.delete(k);
    }
  }
  throw lastErr;
}

/** Public decryption with the KMS proof, in the exact order given. Anyone can do this once values are public. */
export async function publicDecrypt(handles: Hex[], wallet?: Wallet) {
  const deadline = Date.now() + 120_000;
  for (let i = 0; ; i++) {
    try {
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error("Public decryption timed out. Please retry.");
      const sdk = await withTimeout(wallet ? sdkFor(wallet) : sdkReadOnly(), Math.min(30_000, remaining), "Decryption setup");
      return await withTimeout(sdk.decryption.decryptPublicValues(handles), Math.max(1, deadline - Date.now()), "Public decryption");
    } catch (e: any) {
      const m = String(e?.message) + String(e?.cause?.message);
      if (Date.now() >= deadline || i >= 5 || !/not allowed for public decryption|timed? ?out|network|fetch/i.test(m)) throw e;
      if (wallet) sdks.delete(wallet.address.toLowerCase()); else readOnly = null;
      await sleep(2500);
    }
  }
}
