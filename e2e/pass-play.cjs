// Drives a full pass-and-play match in Chromium against the live Sepolia contract and screenshots every state.
// Usage: node e2e/pass-play.cjs <baseUrl> <outDir> [phone|desktop]
const { chromium, devices } = require("playwright");
const [base = "http://localhost:3000", out = "screenshots", kind = "phone"] = process.argv.slice(2);
const fs = require("fs");
fs.mkdirSync(out, { recursive: true });
(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost,127.0.0.1" } : undefined;
  const browser = await chromium.launch({ proxy });
  const ctx = await browser.newContext(kind === "phone" ? { ...devices["iPhone 13"] } : { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const logs = [];
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") logs.push(`${m.type()}: ${m.text()}`.slice(0, 300)); });
  let n = 0; const seen = new Set();
  const shot = async (name) => { if (seen.has(name)) return; seen.add(name); n++; await page.screenshot({ path: `${out}/${kind}-${String(n).padStart(2, "0")}-${name}.png`, fullPage: true }); console.log("shot", name, new Date().toISOString()); };
  const vis = async (sel) => (await page.locator(sel).count()) > 0 && (await page.locator(sel).first().isVisible());
  const t0 = Date.now();
  await page.goto(`${base}/pass`); await shot("pass-intro");
  await page.getByRole("button", { name: /Start a pass-and-play match/ }).click();
  await page.waitForTimeout(1500); await shot("pass-funding");
  let lastHead = "";
  for (let i = 0; i < 900; i++) {
    if (Date.now() - t0 > 40 * 60_000) throw new Error("timeout");
    const head = (await page.locator("h1").first().textContent().catch(() => "")) || "";
    if (await vis('button:has-text("show my screen")')) { await shot(`handoff-${head.slice(-1)}`); await page.locator('button:has-text("show my screen")').click(); continue; }
    if (await vis('button:has-text("Continue")')) { await shot(`result-${head.replace(/\W+/g, "-")}-${i}`); await page.getByRole("button", { name: "Continue" }).click(); continue; }
    if (await vis(".finished")) { await shot("finished"); break; }
    if (await vis(".notice.error")) { await shot(`error-${i}`); console.log("ERROR:", await page.locator(".notice.error").first().textContent()); }
    if (await vis(".clue-buttons button:not([disabled])")) {
      await shot(`clue-${head.replace(/\W+/g, "-")}`);
      await page.locator(".clue-buttons button").first().click(); await page.waitForTimeout(1200); await shot("clue-sending"); continue;
    }
    const lockBtn = page.locator('button:has-text("Lock transmission")');
    if (await vis('button:has-text("Open terminal")') && await vis('button:has-text("Open your terminal and pick a frequency")')) {
      await shot(`terminal-covered-${head.replace(/\W+/g, "-")}`);
      await page.getByRole("button", { name: "Open terminal" }).click();
      await page.locator(".freq:not([disabled])").first().waitFor({ timeout: 90_000 });
      await shot(`terminal-open-${head.replace(/\W+/g, "-")}`);
      const opts = page.locator(".freq:not([disabled])");
      await opts.nth(i % (await opts.count())).click();
      await shot("frequency-selected");
      await lockBtn.click(); await page.waitForTimeout(2500); await shot("locking"); continue;
    }
    if (await vis(".steps .step.doing")) await shot(`progress-${(await page.locator(".steps-title").first().textContent().catch(() => "x")).replace(/\W+/g, "-")}-${head.slice(-6).replace(/\W+/g, "")}`);
    if (head !== lastHead) { lastHead = head; }
    await page.waitForTimeout(2000);
  }
  const url = page.url();
  await page.getByRole("link", { name: /match receipt/ }).click();
  await page.locator(".check").waitFor({ timeout: 120_000 }); await page.waitForTimeout(1500); await shot("receipt");
  await page.getByRole("button", { name: /Re-run public decryption/ }).click();
  await page.waitForTimeout(20_000); await shot("receipt-rechecked");
  console.log("DONE in", Math.round((Date.now() - t0) / 1000), "s", url, page.url());
  console.log("console issues:", logs.slice(0, 15).join("\n"));
  await browser.close();
})().catch((e) => { console.error("FAILED", e); process.exit(1); });
