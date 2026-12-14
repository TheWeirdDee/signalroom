import { createHash, randomUUID } from "node:crypto";
import { createPublicClient, createWalletClient, http, isAddress, parseEther, formatEther, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { DripError, dripConfigured, redis, reserveScript, releaseScript } from "@/lib/drip-store";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;
const RPC = process.env.SEPOLIA_RPC_URL ?? process.env.NEXT_PUBLIC_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";
const prefix = "signalroom:drip:v2:";
export async function GET() {
  const configured = dripConfigured();
  if (!configured) return Response.json({ available: false, message: "Demo funding is not configured. Connect your own wallet with Sepolia test ETH, or ask the host to enable demo funding." });
  try {
    await redis("PING");
    const account = privateKeyToAccount(process.env.DRIP_PRIVATE_KEY as Hex);
    const pub = createPublicClient({ chain: sepolia, transport: http(RPC) });
    const balance = await pub.getBalance({ address: account.address });
    const available = balance >= parseEther("0.019");
    return Response.json({ available, message: available ? "Demo funding is available." : "Demo funding needs a refill. Use a funded Sepolia wallet, or check again later." });
  } catch { return Response.json({ available: false, message: "Demo funding is temporarily unavailable. Use a funded Sepolia wallet, or retry later." }); }
}
export async function POST(req: Request) {
  let lease: string | undefined;
  const lock = prefix + "sender";
  try {
    if (!dripConfigured()) throw new DripError("Demo funding is not configured. Use a funded Sepolia wallet.");
    const origin = req.headers.get("origin");
    if (origin && origin !== new URL(req.url).origin) throw new DripError("Funding requests must come from this game.", 403);
    const { address } = await req.json().catch(() => ({}));
    if (typeof address !== "string" || !isAddress(address)) throw new DripError("Not a valid address.", 400);
    const recipient = prefix + "recipient:" + address.toLowerCase();
    const existing = await redis("GET", recipient);
    if (existing?.startsWith("0x")) return Response.json({ tx: existing });
    lease = randomUUID();
    if (await redis("SET", lock, lease, "NX", "EX", 300) !== "OK") { lease = undefined; throw new DripError("Another demo wallet is being funded. Please retry shortly.", 429); }
    const pub = createPublicClient({ chain: sepolia, transport: http(RPC) });
    const account = privateKeyToAccount(process.env.DRIP_PRIVATE_KEY as Hex);
    const [balance, nonce, gasPrice, senderBalance, pending, confirmed] = await Promise.all([
      pub.getBalance({ address }), pub.getTransactionCount({ address }), pub.getGasPrice(), pub.getBalance({ address: account.address }),
      pub.getTransactionCount({ address: account.address, blockTag: "pending" }), pub.getTransactionCount({ address: account.address, blockTag: "latest" }),
    ]);
    if (balance > 0n || nonce > 0) throw new DripError("This wallet already has funds or history. Top it up directly, or reset the demo wallet.", 409);
    if (pending !== confirmed) throw new DripError("The previous funding transaction is still pending. Please retry shortly.", 429);
    let amount = gasPrice * 24_000_000n;
    if (amount < parseEther("0.006")) amount = parseEther("0.006");
    if (amount > parseEther("0.015")) throw new DripError("Sepolia gas is unusually high. Please retry later.");
    if (senderBalance < amount + parseEther("0.004") + gasPrice * 21_000n) throw new DripError("Demo funding needs a refill. Use a funded Sepolia wallet.");
    // Hash trusted ingress identity; no raw IP addresses or keys are stored.
    const identity = req.headers.get("x-vercel-forwarded-for") ?? req.headers.get("x-forwarded-for") ?? "unknown";
    const ip = createHash("sha256").update(identity.split(",")[0].trim()).digest("hex");
    const day = new Date().toISOString().slice(0, 10);
    const reservation = await redis("EVAL", reserveScript, 3, recipient, prefix + "ip:" + ip, prefix + "budget:" + day, 10, Number(amount / 1_000_000_000n), Number(parseEther(process.env.DRIP_DAILY_BUDGET_ETH ?? "0.12") / 1_000_000_000n));
    if (reservation !== "ok") throw new DripError(reservation === "recipient" ? "This wallet already requested funding. If no transaction arrived, reset it and retry later." : reservation === "quota" ? "Demo-wallet limit reached for this connection. Use your own wallet or try later." : "Today's demo funding budget has been reached. Use a funded Sepolia wallet.", 429);
    const wallet = createWalletClient({ account, chain: sepolia, transport: http(RPC) });
    // No blind send retries: an ambiguous RPC failure may already have broadcast a transaction.
    const hash = await wallet.sendTransaction({ to: address, value: amount, nonce: pending });
    await redis("SET", recipient, hash); // idempotent replies survive instance restarts
    const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
    if (receipt.status !== "success") throw new DripError("The funding transaction reverted. Please retry with a new demo wallet.");
    return Response.json({ tx: hash, amount: formatEther(amount) });
  } catch (error) {
    const status = error instanceof DripError ? error.status : 502;
    const message = error instanceof DripError ? error.message : "Funding could not complete. Please retry shortly; pending requests will not be sent twice.";
    const retryAfter = status === 429 && /Another demo wallet|previous funding transaction/.test(message) ? 3 : undefined;
    return Response.json({ error: message, retryAfter }, { status, headers: retryAfter ? { "Retry-After": String(retryAfter) } : undefined });
  } finally {
    if (lease) await redis("EVAL", releaseScript, 1, lock, lease).catch(() => undefined);
  }
}
