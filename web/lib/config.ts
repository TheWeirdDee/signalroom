export const CHAIN_ID = 11155111;
export const CONTRACT = (process.env.NEXT_PUBLIC_CONTRACT ?? "0x927639f34D95505678c3426E5D6c2dAfBEe156B3") as `0x${string}`;
export const DEPLOY_BLOCK = BigInt(process.env.NEXT_PUBLIC_DEPLOY_BLOCK ?? "12308172");
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";
// publicnode prunes old logs ("pruned history unavailable"), which breaks the receipt page for finished rooms,
// so event reads go to the Tenderly gateway, which keeps the full history. It is rate limited, so it does not
// carry the game's own traffic.
export const RPC_LOGS = process.env.NEXT_PUBLIC_RPC_LOGS ?? "https://sepolia.gateway.tenderly.co";
export const EXPLORER = "https://sepolia.etherscan.io";
export const REPO_URL = "https://github.com/TheWeirdDee/signalroom";
/** A completed live round anyone can inspect read-only. */
export const SAMPLE_ROOM = process.env.NEXT_PUBLIC_SAMPLE_ROOM ?? "2";
export const DISCLAIMER = "This project is not audited, endorsed or operated by Zama. Use at your own risk.";
export const txUrl = (h: string) => `${EXPLORER}/tx/${h}`;
export const addrUrl = (a: string) => `${EXPLORER}/address/${a}`;
