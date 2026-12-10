const { chromium, devices } = require("playwright");
const [base, room, out] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ proxy: { server: process.env.HTTPS_PROXY, bypass: "localhost" } });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  page.on("console", (m) => { if (m.type() !== "log") console.log("console", m.type(), m.text().slice(0, 200)); });
  await page.goto(`${base}/receipt?room=${room}`);
  await page.locator(".check").waitFor({ timeout: 120000 });
  console.log("isolated:", await page.evaluate(() => crossOriginIsolated));
  await page.getByRole("button", { name: /Re-run public decryption/ }).click();
  await page.waitForFunction(() => !document.body.innerText.includes("Asking the Zama network"), null, { timeout: 180000 });
  const t = await page.locator(".check").innerText();
  console.log(t.split("\n").filter((l) => /Challenge \d: (Zama|re-)/.test(l)).join("\n"));
  await page.screenshot({ path: out, fullPage: true });
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
