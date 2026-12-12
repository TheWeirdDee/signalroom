"use client";
import { createWalletClient, custom, http, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { RPC_URL, CHAIN_ID } from "./config";
import { publicClient, type Writer } from "./chain";

export type WalletKind = "demo" | "injected";
export type Wallet = { kind: WalletKind; address: Hex; client: Writer; label: string };

// Demo wallets are throwaway Sepolia keys kept in sessionStorage (this tab only, cleared when it closes).
// They are not game secrets: the game's secrets live only as ciphertexts onchain.
const key = (slot: string) => `signalroom.demo.${slot}`;

export function demoWallet(slot: string, create = true): Wallet | null {
  if (typeof window === "undefined") return null;
  let pk = sessionStorage.getItem(key(slot)) as Hex | null;
  if (!pk) {
    if (!create) return null;
    pk = generatePrivateKey();
    sessionStorage.setItem(key(slot), pk);
  }
  const account = privateKeyToAccount(pk);
  const client = createWalletClient({ account, chain: sepolia, transport: http(RPC_URL) }) as Writer;
  return { kind: "demo", address: account.address, client, label: "demo wallet" };
}

export function forgetDemoWallet(slot: string) {
  sessionStorage.removeItem(key(slot));
}

export async function balanceOf(a: Hex) {
  return publicClient.getBalance({ address: a });
}

/** Asks the site's drip to send this demo wallet a little Sepolia test ETH for gas. */
export async function fundDemoWallet(w: Wallet, onStatus?: (s: string) => void): Promise<void> {
  const have = await balanceOf(w.address);
  if (have > 0n) return;
  onStatus?.("Requesting test ETH for gas");
  const res = await fetch("/api/drip", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: w.address }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `The drip refused (${res.status}).`);
  onStatus?.("Waiting for the gas money to arrive onchain");
  if (body.tx) await publicClient.waitForTransactionReceipt({ hash: body.tx as Hex, timeout: 180_000 });
  // belt and braces: the balance must be there before the first transaction is signed
  for (let i = 0; i < 20 && (await balanceOf(w.address)) === 0n; i++) await new Promise((r) => setTimeout(r, 1500));
  if ((await balanceOf(w.address)) === 0n) throw new Error("The gas money did not arrive. Try again in a minute.");
}

declare global {
  interface Window { ethereum?: { request: (a: { method: string; params?: unknown[] }) => Promise<any>; on?: (e: string, f: (...a: any[]) => void) => void; removeListener?: (e: string, f: (...a: any[]) => void) => void } }
}

export const hasInjected = () => typeof window !== "undefined" && !!window.ethereum;

export async function connectInjected(): Promise<Wallet> {
  const eth = window.ethereum;
  if (!eth) throw new Error("No browser wallet found. Use a demo wallet instead, or open this page in a wallet app's browser.");
  const [addr] = (await eth.request({ method: "eth_requestAccounts" })) as Hex[];
  const chainId = parseInt(await eth.request({ method: "eth_chainId" }), 16);
  if (chainId !== CHAIN_ID) {
    try {
      await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0xaa36a7" }] });
    } catch (e: any) {
      if (e?.code === 4902) {
        await eth.request({
          method: "wallet_addEthereumChain",
          params: [{ chainId: "0xaa36a7", chainName: "Sepolia", nativeCurrency: { name: "Sepolia ETH", symbol: "ETH", decimals: 18 }, rpcUrls: [RPC_URL], blockExplorerUrls: ["https://sepolia.etherscan.io"] }],
        });
      } else throw new Error("Please switch your wallet to the Sepolia test network.");
    }
  }
  const client = createWalletClient({ account: addr, chain: sepolia, transport: custom(eth) }) as unknown as Writer;
  return { kind: "injected", address: addr, client, label: "your wallet" };
}

export const short = (a?: string) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");
