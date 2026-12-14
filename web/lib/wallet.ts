"use client";
import { createWalletClient, custom, http, parseEther, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { RPC_URL, CHAIN_ID } from "./config";
import { publicClient, type Writer } from "./chain";

export type WalletKind = "demo" | "injected";
export type Wallet = { kind: WalletKind; address: Hex; client: Writer; label: string };

// Demo wallets are throwaway Sepolia keys kept in sessionStorage (this tab only, cleared when it closes).
// These keys authorize private reads. Never share them or fund them with real assets.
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
  return bounded(publicClient.getBalance({ address: a }), 15_000, "Could not check your Sepolia balance. Check your connection and retry.");
}

async function bounded<T>(operation: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  try {
    return await Promise.race([operation, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); })]);
  } finally { clearTimeout(timer!); }
}

/** Asks the site's drip to send this demo wallet a little Sepolia test ETH for gas. */
export async function fundDemoWallet(w: Wallet, onStatus?: (s: string) => void): Promise<void> {
  const have = await balanceOf(w.address);
  const gasPrice = await publicClient.getGasPrice();
  const needed = gasPrice * 24_000_000n > parseEther("0.002") ? gasPrice * 24_000_000n : parseEther("0.002");
  if (have >= needed) return;
  if (have > 0n || await publicClient.getTransactionCount({ address: w.address }) > 0) throw new Error(`This demo wallet needs more Sepolia test ETH for another match. Send test ETH to ${w.address}, or start with a fresh demo wallet.`);
  onStatus?.("Requesting test ETH for gas");
  let body: { tx?: Hex; error?: string; retryAfter?: number } = {};
  for (let attempt = 0; ; attempt++) {
    const res = await fetch("/api/drip", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: w.address }), signal: AbortSignal.timeout(170_000) });
    body = await res.json().catch(() => ({}));
    if (res.ok) break;
    if (res.status === 429 && body.retryAfter && attempt < 19) {
      onStatus?.("Another wallet is being funded; yours is queued for a retry");
      await new Promise(resolve => setTimeout(resolve, Math.min(5, body.retryAfter!) * 1000));
      continue;
    }
    throw new Error(body.error ?? `The drip refused (${res.status}).`);
  }
  onStatus?.("Waiting for the gas money to arrive onchain");
  if (body.tx) {
    const receipt = await publicClient.waitForTransactionReceipt({ hash: body.tx as Hex, timeout: 180_000 }).catch(() => {
      throw new Error("Funding is not confirmed yet. Retry this same demo wallet to check again; keep this tab open.");
    });
    if (receipt.status !== "success") throw new Error("The test ETH transfer failed on Sepolia. Retry, or get test ETH from the faucet.");
  }
  // belt and braces: the balance must be there before the first transaction is signed
  for (let i = 0; i < 20 && (await balanceOf(w.address)) === 0n; i++) await new Promise((r) => setTimeout(r, 1500));
  if ((await balanceOf(w.address)) === 0n) throw new Error("The gas money did not arrive. Try again in a minute.");
}

declare global {
  interface Window { ethereum?: { request: (a: { method: string; params?: unknown[] }) => Promise<any>; on?: (e: string, f: (...a: any[]) => void) => void; removeListener?: (e: string, f: (...a: any[]) => void) => void } }
}

export const hasInjected = () => typeof window !== "undefined" && !!window.ethereum;

export async function connectInjected(interactive = true, onStatus?: (message: string) => void, signal?: AbortSignal): Promise<Wallet> {
  const eth = window.ethereum;
  if (!eth) throw new Error("No browser wallet found. Use a demo wallet instead, or open this page in a wallet app's browser.");
  const request = async (method: string, params?: unknown[]) => {
    try {
      signal?.throwIfAborted();
      const result = await bounded(eth.request({ method, ...(params ? { params } : {}) }), interactive ? 30_000 : 5_000,
        "Your wallet has not responded. Open your wallet extension, unlock it and approve the pending request. If you want to retry, close or reject the old request first.");
      signal?.throwIfAborted();
      return result;
    } catch (e: any) {
      if (e?.code === -32002) throw new Error("A request is already waiting in your wallet. Open the wallet extension and approve it, or reject it before retrying here.");
      if (e?.code === 4001) throw new Error("You cancelled the wallet request. Connect again when you’re ready.");
      throw e;
    }
  };
  onStatus?.("Open your wallet extension, unlock it and approve the connection");
  const [addr] = (await request(interactive ? "eth_requestAccounts" : "eth_accounts")) as Hex[];
  if (!addr) throw new Error("Connect your wallet to resume this room.");
  onStatus?.("Checking your wallet’s network");
  const chainId = parseInt(await request("eth_chainId"), 16);
  if (chainId !== CHAIN_ID) {
    if (!interactive) throw new Error("Switch your wallet to Sepolia, then reconnect.");
    try {
      onStatus?.("Approve the switch to Sepolia in your wallet");
      await request("wallet_switchEthereumChain", [{ chainId: "0xaa36a7" }]);
    } catch (e: any) {
      if (e?.code === 4902) {
        onStatus?.("Approve adding Sepolia in your wallet");
        await request("wallet_addEthereumChain", [{ chainId: "0xaa36a7", chainName: "Sepolia", nativeCurrency: { name: "Sepolia ETH", symbol: "ETH", decimals: 18 }, rpcUrls: [RPC_URL], blockExplorerUrls: ["https://sepolia.etherscan.io"] }]);
      } else throw e;
    }
  }
  const client = createWalletClient({ account: addr, chain: sepolia, transport: custom(eth) }) as unknown as Writer;
  return { kind: "injected", address: addr, client, label: "your wallet" };
}

export const short = (a?: string) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");

export function rememberWallet(wallet: Wallet) {
  sessionStorage.setItem("signalroom.wallet", wallet.kind);
  sessionStorage.setItem("signalroom.wallet.address", wallet.address.toLowerCase());
}
export async function restoreWallet(): Promise<Wallet | null> {
  const kind = sessionStorage.getItem("signalroom.wallet");
  if (kind === "injected") return connectInjected(false).catch(() => null);
  return demoWallet("me", false);
}
