// Opens one page, waits, screenshots and dumps visible text plus console errors. Usage: node e2e/look.cjs <url> <out.png>
const { chromium, devices } = require("playwright");
const [url, out = "look.png"] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 300)); });
  page.on("pageerror", (e) => errs.push("pageerror: " + String(e).slice(0, 300)));
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(20000);
  await page.screenshot({ path: out, fullPage: true });
  console.log("URL", page.url());
  console.log("TEXT", (await page.locator("body").innerText()).replace(/\n+/g, " | ").slice(0, 1200));
  console.log("ERRORS", errs.join("\n"));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
