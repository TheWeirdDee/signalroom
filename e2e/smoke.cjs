// Read-only browser smoke suite: no faucet sends and no gameplay transactions.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const base = process.env.BASE_URL ?? "http://localhost:3000";
(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [390, 1280]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.route("**/api/drip", route => route.fulfill({ json: { available: false, message: "Demo funding is unavailable. Use a funded Sepolia wallet." } }));
      await page.goto(base + "/");
      await page.getByRole("heading", { level: 1 }).waitFor();
      await page.goto(base + "/new?mode=ghost");
      await page.getByText("Demo funding is currently unavailable.").waitFor();
      assert(await page.getByRole("button", { name: /with a demo wallet/ }).isDisabled(), "unavailable funding must disable demo creation");
      await page.goto(base + "/how");
      await page.getByRole("button", { name: "Send “lower row”" }).click();
      await page.getByRole("button", { name: "Send “left half”" }).click();
      await page.getByRole("button", { name: /Column 2, lower: active for Player A/ }).click();
      await page.getByText("Connected: 2 points.", { exact: true }).waitFor();
      const overflow = await page.evaluate(() => [...document.querySelectorAll("body *")].filter(e => e.getBoundingClientRect().right > innerWidth + 1).map(e => ({ tag: e.tagName, class: e.className, right: e.getBoundingClientRect().right })).slice(0, 12));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `mobile content must not overflow horizontally: ${JSON.stringify(overflow)}`);
      fs.mkdirSync("../screenshots/regression", { recursive: true });
      await page.screenshot({ path: `../screenshots/regression/practice-${width}.png`, fullPage: true });
      // Simulate only the wallet connection and zero balance; never request a transaction.
      await page.addInitScript(() => {
        window.ethereum = { request: async ({ method }) => {
          if (method === "eth_requestAccounts") return ["0x00000000000000000000000000000000000000ab"];
          if (method === "eth_chainId") return "0xaa36a7";
          throw new Error(`Unexpected wallet request: ${method}`);
        } };
      });
      await page.route("**/*", async route => {
        if (route.request().method() === "POST") {
          try {
            const body = route.request().postDataJSON();
            if (body.method === "eth_getBalance") return route.fulfill({ json: { jsonrpc: "2.0", id: body.id, result: "0x0" } });
            if (Array.isArray(body) && body.every(item => item.method === "eth_getBalance")) return route.fulfill({ json: body.map(item => ({ jsonrpc: "2.0", id: item.id, result: "0x0" })) });
          } catch { /* other requests are unchanged */ }
        }
        return route.continue();
      });
      await page.goto(base + "/new?mode=friend");
      await page.getByRole("button", { name: /Use my own wallet/ }).click();
      await page.getByText(/needs Sepolia test ETH to play/).waitFor();
      await page.getByRole("link", { name: /Get free test ETH/ }).last().waitFor();
      assert.equal(await page.getByLabel("Wallet address for faucet").inputValue(), "0x00000000000000000000000000000000000000ab");
      assert.equal(await page.getByRole("button", { name: /Reset demo|fresh demo/ }).count(), 0);
      assert(await page.getByRole("button", { name: "Reconnect / check balance" }).isEnabled());
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "funding recovery must fit the screen");
      await page.screenshot({ path: `../screenshots/regression/funding-${width}.png`, fullPage: true });
      await page.evaluate(() => { window.ethereum.request = () => new Promise(() => {}); });
      await page.getByRole("button", { name: "Reconnect / check balance" }).click();
      await page.getByRole("button", { name: "Stop waiting" }).click();
      await page.getByText(/Stopped waiting/).waitFor();
      assert(await page.getByRole("button", { name: /Use my own wallet/ }).isEnabled(), "an unanswered wallet must not trap the player");
      assert.deepEqual(errors, [], "pages must not throw browser errors");
      await context.close();
      console.log(`PASS: ${width}px onboarding, funding fallback, zero-balance recovery, wallet cancellation, practice interaction, and browser errors`);
    }
    const navigation = await browser.newPage({ reducedMotion: "no-preference" });
    await navigation.goto(base + "/how");
    await navigation.getByRole("link", { name: "Signal Room home", exact: true }).click();
    await navigation.locator("#how-h").scrollIntoViewIfNeeded();
    await navigation.waitForFunction(() => Number(getComputedStyle(document.querySelector("#how-h")).opacity) > 0.9, null, { timeout: 5000 });
    await navigation.close();
    console.log("PASS: animated content remains visible after client navigation");
    const response = await fetch(base + "/api/health");
    const health = await response.json();
    assert.equal(health.chainId, 11155111); assert.match(health.release, /^[a-f0-9]{16}$/);
    console.log("PASS: build identity", health.release);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
