// The only server code in Signal Room: sends a small amount of Sepolia test ETH to a brand-new demo wallet so it
// can pay gas. It never sees, deals or decides anything in the game. The key lives only in Vercel's environment.
import { createPublicClient, createWalletClient, http, isAddress, parseEther, formatEther, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RPC = process.env.SEPOLIA_RPC_URL ?? process.env.NEXT_PUBLIC_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";
const GAS_BUDGET = 25_000_000n; // a full match for one seat with margin (~10 transactions)
const MIN = parseEther("0.01");
const MAX = parseEther("0.03");
const PER_IP_PER_HOUR = 20;
const hits = new Map<string, number[]>(); // best effort, per serverless instance

// Two players who open the invite link at the same time ask for gas at the same time.
// Sends from one key must not race for a nonce, so queue them inside this instance.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.then(() => undefined, () => undefined);
  return run;
}

export async function POST(req: Request) {
  const pk = process.env.DRIP_PRIVATE_KEY as Hex | undefined;
  if (!pk) return Response.json({ error: "The demo-wallet drip is not configured on this deployment." }, { status: 503 });
  const { address } = (await req.json().catch(() => ({}))) as { address?: string };
  if (!address || !isAddress(address)) return Response.json({ error: "Not a valid address." }, { status: 400 });

  const ip = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= PER_IP_PER_HOUR) return Response.json({ error: "Too many demo wallets from this connection in the last hour. Try again later." }, { status: 429 });

  const pub = createPublicClient({ chain: sepolia, transport: http(RPC) });
  const [bal, nonce, gasPrice] = await Promise.all([
    pub.getBalance({ address }), pub.getTransactionCount({ address }), pub.getGasPrice(),
  ]);
  // Only brand-new wallets: this is for demo wallets the page just generated, not a general faucet.
  if (bal > 0n || nonce > 0) return Response.json({ error: "This wallet already has history or funds; the drip only tops up new demo wallets." }, { status: 409 });

  let amount = gasPrice * 2n * GAS_BUDGET;
  if (amount < MIN) amount = MIN;
  if (amount > MAX) amount = MAX;
  const account = privateKeyToAccount(pk);
  const dripBal = await pub.getBalance({ address: account.address });
  if (dripBal < amount + parseEther("0.001")) return Response.json({ error: "The demo drip has run dry. Please use your own wallet with Sepolia test ETH." }, { status: 503 });

  const wallet = createWalletClient({ account, chain: sepolia, transport: http(RPC) });
  const sent = await serial(async () => {
    let last: any;
    let hash: Hex | undefined;
    for (let i = 0; i < 4; i++) {
      try {
        // pending nonce + a short random wait keeps retries from colliding with a send still in flight
        const nonceNow = await pub.getTransactionCount({ address: account.address, blockTag: "pending" });
        hash = await wallet.sendTransaction({ to: address, value: amount, nonce: nonceNow });
        // the public RPC can report the old pending nonce for a few seconds; wait until it counts this send,
        // otherwise the next queued request reuses the nonce and one of the two sends is dropped
        for (let w = 0; w < 20; w++) {
          const seen = await pub.getTransactionCount({ address: account.address, blockTag: "pending" }).catch(() => nonceNow);
          if (seen > nonceNow) break;
          await new Promise((r) => setTimeout(r, 700));
        }
        return { hash };
      } catch (e: any) {
        last = e;
        const msg = String(e?.message ?? e);
        // the node may answer "already known" or a bare parameter error when the same send is retried
        if (hash && /already known|known transaction/i.test(msg)) return { hash };
        const fresh = await pub.getBalance({ address }).catch(() => 0n);
        if (fresh > 0n) return { alreadyFunded: true };
        await new Promise((r) => setTimeout(r, 600 + Math.random() * 1200));
      }
    }
    return { error: last };
  });
  if ("error" in sent) {
    const last = (sent as { error: any }).error;
    return Response.json({ error: `The drip transaction failed: ${last?.shortMessage ?? last?.message ?? last}` }, { status: 502 });
  }
  recent.push(now);
  hits.set(ip, recent);
  const txHash = "hash" in sent ? (sent as { hash: Hex }).hash : undefined;
  return Response.json({ tx: txHash, amount: formatEther(amount) });
}
