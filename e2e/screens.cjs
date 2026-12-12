// Captures every read-only screen of the live site at phone and desktop sizes.
// Usage: node e2e/screens.cjs <base> <outDir>
const { chromium, devices } = require("playwright");
const [base = "http://localhost:3000", out = "screenshots"] = process.argv.slice(2);
const fs = require("fs");

const pages = [
  ["landing", "/"],
  ["how", "/how"],
  ["new-friend", "/new?mode=friend"],
  ["new-ghost", "/new?mode=ghost"],
  ["pass", "/pass"],
  ["play-finished", "/play?room=2"],
  ["receipt-human", "/receipt?room=2"],
  ["receipt-ghost", "/receipt?room=5"],
  ["error-room", "/play?room=999999"],
];

(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const sizes = [
    ["phone", { ...devices["iPhone 13"] }],
    ["desktop", { viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 }],
  ];
  for (const [kind, opts] of sizes) {
    const dir = `${out}/${kind}`;
    fs.mkdirSync(dir, { recursive: true });
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    for (const [name, path] of pages) {
      await page.goto(base + path, { waitUntil: "networkidle", timeout: 120000 });
      await page.waitForTimeout(name.startsWith("receipt") ? 6000 : 1200);
      await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
      console.log("shot", kind, name);
    }
    await ctx.close();
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
