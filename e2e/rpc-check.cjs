// Calls each candidate Sepolia RPC from a real browser page and prints status. Usage: node e2e/rpc-check.cjs <origin>
const { chromium } = require("playwright");
const origin = process.argv[2] ?? "https://signalroom-game.vercel.app";
const rpcs = [
  "https://ethereum-sepolia-rpc.publicnode.com",
  "https://sepolia.drpc.org",
  "https://1rpc.io/sepolia",
  "https://rpc.sepolia.org",
  "https://sepolia.gateway.tenderly.co",
];
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext()).newPage();
  await page.goto(origin);
  for (const url of rpcs) {
    const r = await page.evaluate(async (u) => {
      try {
        const res = await fetch(u, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }),
        });
        return { status: res.status, body: (await res.text()).slice(0, 160) };
      } catch (e) {
        return { status: "ERR", body: String(e).slice(0, 160) };
      }
    }, url);
    console.log(url, r.status, r.body);
  }
  await browser.close();
})();
