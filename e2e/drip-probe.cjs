// Probes the live drip: funds N fresh wallets at once and reports what each got. Usage: node e2e/drip-probe.cjs [base] [count]
const { generatePrivateKey, privateKeyToAccount } = require("viem/accounts");
const { createPublicClient, http, formatEther } = require("viem");
const { sepolia } = require("viem/chains");

const base = process.argv[2] ?? "https://signalroom-game.vercel.app";
const count = Number(process.argv[3] ?? 2);
const pub = createPublicClient({ chain: sepolia, transport: http("https://ethereum-sepolia-rpc.publicnode.com") });

(async () => {
  const wallets = Array.from({ length: count }, () => privateKeyToAccount(generatePrivateKey()).address);
  const results = await Promise.all(
    wallets.map(async (address) => {
      const res = await fetch(`${base}/api/drip`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address }),
      });
      return { address, status: res.status, body: await res.text() };
    }),
  );
  for (const r of results) console.log(r.address, r.status, r.body.slice(0, 200));
  await new Promise((r) => setTimeout(r, 25_000));
  for (const r of results) console.log(r.address, "balance", formatEther(await pub.getBalance({ address: r.address })));
})().catch((e) => { console.error(e); process.exit(1); });
