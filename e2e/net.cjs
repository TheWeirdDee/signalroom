// Opens a page and prints failed network requests, console errors and visible text. Usage: node e2e/net.cjs <url>
const { chromium } = require("playwright");
const url = process.argv[2];
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  page.on("requestfailed", (r) => console.log("FAILED", r.method(), r.url().slice(0, 120), r.failure()?.errorText));
  page.on("response", async (r) => {
    if (r.status() >= 400) console.log("HTTP", r.status(), r.url().slice(0, 120), (await r.text().catch(() => "")).slice(0, 160));
  });
  page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE", m.text().slice(0, 300)); });
  page.on("pageerror", (e) => console.log("PAGEERROR", String(e).slice(0, 300)));
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(25000);
  console.log("TEXT", (await page.locator("body").innerText()).replace(/\n+/g, " | ").slice(0, 600));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
