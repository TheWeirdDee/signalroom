// Shared Node setup for the gate scripts and the checker. Reads RPC from ../.env (never prints keys).
import "dotenv/config";
import { config as loadEnv } from "dotenv";
import { createConfig } from "@zama-fhe/sdk/viem";
import { ZamaSDK, memoryStorage } from "@zama-fhe/sdk";
import { node } from "@zama-fhe/sdk/node";
import { sepolia, type FheChain } from "@zama-fhe/sdk/chains";
import { createPublicClient, createWalletClient, http, type Hex } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { sepolia as sepoliaViem } from "viem/chains";
import path from "node:path";
import { fileURLToPath } from "node:url";

loadEnv({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.env") });
export const RPC = process.env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";
export const publicClient = createPublicClient({ chain: sepoliaViem, transport: http(RPC) });
// publicnode has pruned old logs, so event reads go to the Tenderly gateway.
export const LOGS_RPC = process.env.SEPOLIA_LOGS_RPC_URL ?? "https://sepolia.gateway.tenderly.co";
export const logsClient = createPublicClient({ chain: sepoliaViem, transport: http(LOGS_RPC) });

export function makeSdk(privateKey?: Hex) {
  const account = privateKeyToAccount(privateKey ?? generatePrivateKey());
  const walletClient = createWalletClient({ account, chain: sepoliaViem, transport: http(RPC) });
  const chain = { ...sepolia, network: RPC } as const satisfies FheChain;
  const sdk = new ZamaSDK(
    createConfig({ chains: [chain], publicClient, walletClient, storage: memoryStorage, relayers: { [chain.id]: node() } }),
  );
  return { sdk, account, walletClient };
}
