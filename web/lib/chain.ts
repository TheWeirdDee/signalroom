import { createPublicClient, http, fallback, decodeErrorResult, BaseError, ContractFunctionRevertedError, type Hex, type WalletClient, type Account, type Chain, type Transport } from "viem";
import { sepolia } from "viem/chains";
import abiJson from "./abi.json";
import { CONTRACT, DEPLOY_BLOCK, RPC_URL, RPC_LOGS } from "./config";
import { Phase } from "./rules";

export const abi = abiJson as readonly unknown[];
export const publicClient = createPublicClient({ chain: sepolia, transport: http(RPC_URL, { batch: true }) });

// Old logs only: publicnode has pruned them, and the gateway is rate limited for everything else.
const logClient = createPublicClient({ chain: sepolia, transport: fallback([http(RPC_LOGS, { batch: true }), http(RPC_URL, { batch: true })]) });

export type Room = {
  id: bigint; playerA: Hex; playerB: Hex; invited: Hex; ghost: boolean; phase: Phase; challengeIndex: number;
  rating: number; forfeitMask: number; createdAt: number; deadline: number;
};
export type Challenge = {
  maskA: Hex; maskB: Hex; selA: Hex[]; selB: Hex[]; success: Hex[]; ghostHalf: Hex;
  clueA: number; clueB: number; attempt: number; lockedA: boolean[]; lockedB: boolean[]; result: number[];
  points: number; revealed: boolean; clearMaskA: number; clearMaskB: number; clearSelA: number[]; clearSelB: number[]; drawnAt: number;
};

export async function readRoom(id: bigint, blockNumber?: bigint): Promise<Room> {
  const r = (await publicClient.readContract({ address: CONTRACT, abi, functionName: "getRoom", args: [id], blockNumber })) as readonly unknown[];
  return {
    id, playerA: r[0] as Hex, playerB: r[1] as Hex, invited: r[2] as Hex, ghost: r[3] as boolean, phase: Number(r[4]) as Phase,
    challengeIndex: Number(r[5]), rating: Number(r[6]), forfeitMask: Number(r[7]), createdAt: Number(r[8]), deadline: Number(r[9]),
  };
}

export async function readChallenge(id: bigint, idx: number, blockNumber?: bigint): Promise<Challenge> {
  const c = (await publicClient.readContract({ address: CONTRACT, abi, functionName: "getChallenge", args: [id, idx], blockNumber })) as any;
  const n = (x: unknown) => Number(x);
  return {
    maskA: c.maskA, maskB: c.maskB, selA: [...c.selA], selB: [...c.selB], success: [...c.success], ghostHalf: c.ghostHalf,
    clueA: n(c.clueA), clueB: n(c.clueB), attempt: n(c.attempt), lockedA: [...c.lockedA], lockedB: [...c.lockedB],
    result: c.result.map(n), points: n(c.points), revealed: c.revealed, clearMaskA: n(c.clearMaskA), clearMaskB: n(c.clearMaskB),
    clearSelA: c.clearSelA.map(n), clearSelB: c.clearSelB.map(n), drawnAt: n(c.drawnAt),
  };
}

export async function readRevealHandles(id: bigint): Promise<Hex[]> {
  return [...((await publicClient.readContract({ address: CONTRACT, abi, functionName: "revealHandles", args: [id] })) as Hex[])];
}

export async function readCounters() {
  const [roomCount, finished, abandoned] = (await Promise.all(
    ["roomCount", "finishedRooms", "abandonedRooms"].map((f) => publicClient.readContract({ address: CONTRACT, abi, functionName: f })),
  )) as bigint[];
  return { roomCount, finished, abandoned };
}

export type RoomLog = { event: string; args: Record<string, unknown>; tx: Hex; block: bigint };

/** Every event of a room, oldest first. Reads in chunks from the deployment block. */
const completedLogCache = new Map<string, RoomLog[]>();
export async function readRoomLogs(id: bigint, createdAt?: number, finished = false): Promise<RoomLog[]> {
  const cacheKey = `${CONTRACT}-${id}`;
  if (finished && completedLogCache.has(cacheKey)) return completedLogCache.get(cacheKey)!;
  const latest = await logClient.getBlockNumber();
  const out: RoomLog[] = [];
  const step = 25_000n;
  // Locate the creation timestamp so old rooms do not require scanning the entire deployment history.
  let start = DEPLOY_BLOCK;
  if (createdAt) {
    let low = DEPLOY_BLOCK, high = latest;
    while (low < high) {
      const mid = (low + high) / 2n;
      const block = await logClient.getBlock({ blockNumber: mid });
      if (block.timestamp < BigInt(createdAt)) low = mid + 1n; else high = mid;
    }
    start = low;
  }
  for (let from = start; from <= latest; from += step) {
    const to = from + step - 1n > latest ? latest : from + step - 1n;
    const logs = await logClient.getContractEvents({ address: CONTRACT, abi, args: { roomId: id }, fromBlock: from, toBlock: to } as any);
    for (const l of logs as any[]) {
      if (l.args?.roomId !== id) continue;
      out.push({ event: l.eventName, args: l.args, tx: l.transactionHash, block: l.blockNumber });
    }
  }
  if (finished) completedLogCache.set(cacheKey, out);
  return out;
}

const FRIENDLY: Record<string, string> = {
  NoSuchRoom: "This room does not exist.",
  WrongPhase: "That move is not possible at this point of the round. The page will refresh.",
  NotYourRoom: "This wallet is not a player in this room.",
  NotYourTurn: "It is not your turn yet.",
  AlreadyDone: "You already did that.",
  SameAddress: "Both operators cannot use the same wallet.",
  NotInvited: "This room was set up for a different wallet.",
  TooLate: "The time for this move ran out. Anyone can now close the room.",
  NotExpired: "The room has not timed out yet.",
  BadClue: "That clue is not allowed.",
  InputReused: "That encrypted choice was already used. Please lock again.",
  BadCleartexts: "The decryption result did not match. Retrying usually fixes this.",
  InvalidKMSSignatures: "The decryption proof was rejected.",
};

export function explainError(e: unknown): string {
  if (e instanceof BaseError) {
    const rev = e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    const name = rev?.data?.errorName;
    if (name && FRIENDLY[name]) return FRIENDLY[name];
    const raw = (e.walk() as any)?.data as Hex | undefined;
    if (raw) {
      try { const d = decodeErrorResult({ abi, data: raw }); if (FRIENDLY[d.errorName]) return FRIENDLY[d.errorName]; } catch { /* not ours */ }
    }
    if (/user rejected|denied transaction|rejected the request/i.test(e.message)) return "You cancelled the request in your wallet.";
    if (/insufficient funds/i.test(e.message)) return "This wallet does not have enough Sepolia test ETH to pay for gas.";
    return e.shortMessage || e.message;
  }
  const err = e as any;
  const m = String(err?.message ?? err?.reason ?? err?.shortMessage ?? (typeof err?.data?.message === "string" ? err.data.message : e));
  if (err?.code === 4001 || /user rejected|rejected the request|denied the request|cancelled by user/i.test(m)) return "You cancelled the connection in your wallet. Approve the request to continue.";
  if (err?.code === -32002) return "A wallet request is already pending. Open your wallet, approve or dismiss it, then try again.";
  if (!m || m === "[object Object]" || m === "undefined" || m === "null") {
    return typeof err?.code === "number" ? `Your wallet returned an error (code ${err.code}). Please try again.` : "Something went wrong. Please try again.";
  }
  if (/not allowed for public decryption/i.test(m)) return "The network has not caught up with the last transaction yet.";
  if (/not entitled|not authorized|NotEntitled/i.test(m)) return "Access denied: this wallet is not allowed to read that value.";
  return m.length > 240 ? m.slice(0, 240) + "…" : m;
}

export type Writer = WalletClient<Transport, Chain, Account>;

/** Gas floors: about 1.4x the most gas each call has used on Sepolia. An FHE call that runs short of gas does not
 *  always fail as "out of gas": inside the input verifier it can surface as a bogus InvalidSigner error. Estimates
 *  from a load-balanced RPC were seen to come in at a third of the real cost, so never send less than this. */
const GAS_FLOOR: Record<string, bigint> = {
  createRoom: 700_000n, createGhostRoom: 3_100_000n, joinRoom: 1_900_000n, cancelRoom: 300_000n, expireRoom: 600_000n,
  sendClue: 450_000n, settleGhostClue: 600_000n, lockChoice: 2_900_000n, settleAttempt: 1_400_000n, settleChallenge: 3_700_000n,
};

/** Sends a contract call with max(estimate x 1.6, floor) gas. */
export async function send(w: Writer, functionName: string, args: unknown[], onHash?: (h: Hex) => void) {
  const est = await publicClient.estimateContractGas({ account: w.account, address: CONTRACT, abi, functionName, args });
  const margin = (est * 16n) / 10n, floor = GAS_FLOOR[functionName] ?? 0n;
  const gas = margin > floor ? margin : floor;
  const hash = await w.writeContract({ address: CONTRACT, abi, functionName, args, gas, chain: sepolia, account: w.account });
  onHash?.(hash);
  const rc = await publicClient.waitForTransactionReceipt({ hash, timeout: 180_000 });
  if (rc.status !== "success") throw new Error(`The transaction was included but reverted. See ${hash}`);
  return rc;
}
