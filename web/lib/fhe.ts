"use client";
// Browser FHE: Zama SDK with the web() transport. Loaded lazily so nothing runs during server rendering.
import type { Hex } from "viem";
import { CONTRACT, RPC_URL } from "./config";
import { publicClient } from "./chain";
import type { Wallet } from "./wallet";

type Sdk = import("@zama-fhe/sdk").ZamaSDK;
const sdks = new Map<string, Promise<Sdk>>();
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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Signed user decryption of values this wallet is allowed to read. */
export async function readPrivate(wallet: Wallet, handles: Hex[]): Promise<Record<string, number>> {
  const sdk = await sdkFor(wallet);
  let lastErr: unknown;
  // A freshly granted permission can take a few seconds to reach the decryption network.
  for (let i = 0; i < 5; i++) {
    try {
      const v = await sdk.decryption.decryptValues(handles.map((h) => ({ encryptedValue: h, contractAddress: CONTRACT })));
      return Object.fromEntries(handles.map((h) => [h, Number(v[h as keyof typeof v])]));
    } catch (e) {
      lastErr = e;
      if (!/not entitled|propagat|timeout|network|fetch/i.test(String((e as any)?.message) + String((e as any)?.cause?.message))) throw e;
      await sleep(2500);
    }
  }
  throw lastErr;
}

/** Try to read a value this wallet is NOT allowed to read. Used for the live "denied read" demonstration. */
export async function attemptRead(wallet: Wallet, handle: Hex): Promise<{ ok: true; value: number } | { ok: false; error: string }> {
  const sdk = await sdkFor(wallet);
  try {
    const v = await sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: CONTRACT }]);
    return { ok: true, value: Number(v[handle as keyof typeof v]) };
  } catch (e: any) {
    return { ok: false, error: `${e?.name ?? "Error"}: ${String(e?.message ?? e)}` };
  }
}

/** Encrypts a frequency (0..7) on this device for this wallet and the game contract. */
export async function encryptChoice(wallet: Wallet, freq: number): Promise<{ handle: Hex; proof: Hex }> {
  const sdk = await sdkFor(wallet);
  const r = await sdk.encrypt({ values: [{ value: BigInt(freq), type: "euint8" }], contractAddress: CONTRACT, userAddress: wallet.address });
  return { handle: r.encryptedValues[0] as Hex, proof: r.inputProof as Hex };
}

/** Public decryption with the KMS proof, in the exact order given. Anyone can do this once values are public. */
export async function publicDecrypt(handles: Hex[], wallet?: Wallet) {
  const sdk = wallet ? await sdkFor(wallet) : await sdkReadOnly();
  for (let i = 0; ; i++) {
    try {
      return await sdk.decryption.decryptPublicValues(handles);
    } catch (e: any) {
      const m = String(e?.message) + String(e?.cause?.message);
      if (i >= 15 || !/not allowed for public decryption|timeout|network|fetch/i.test(m)) throw e;
      await sleep(2500);
    }
  }
}
