// Live acceptance: real funded demo wallets, honest public-clue strategy, real Sepolia transactions.
// Usage: node live-acceptance.cjs <base> <friend|ghost|pass>
// Costs test ETH from the configured site faucet. Never runs in CI.
const { chromium } = require("../../e2e/node_modules/playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const [base = "https://signalroom-game.vercel.app", mode = "ghost"] = process.argv.slice(2);
const out = require("node:path").resolve(__dirname, "../public/capture");
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch();
  const contexts = [];
  try {
    const make = async () => { const c = await browser.newContext({ viewport: { width: mode === "pass" ? 390 : 1280, height: 900 }, recordVideo: { dir: `${out}/video` } }); contexts.push(c); return c.newPage(); };
    const A = await make();
    const pages = [A];
    const visible = async (p, sel) => await p.locator(sel).first().isVisible().catch(() => false);
    let room;
    console.log("START", mode);
    if (process.env.RESUME_CAPTURE === "1") {
      const recovery = JSON.parse(fs.readFileSync(require("node:path").resolve(__dirname,"../out/recovery-private.json"),"utf8"));
      for (let i=0;i<recovery.length;i++) {
        const page = i===0 ? A : await make(); if(i>0) pages.push(page);
        await page.addInitScript(storage => { for(const [key,value] of Object.entries(storage)) sessionStorage.setItem(key,value); },recovery[i].storage);
        await page.goto(recovery[i].url);
      }
      room = new URL(A.url()).searchParams.get("room");
    } else if (mode === "pass") {
      await A.goto(base + "/pass");
      await A.getByRole("button", { name: /Start a pass-and-play match/ }).click({ timeout: 60_000 });
    } else {
      await A.goto(base + `/new?mode=${mode === "ghost" ? "ghost" : "friend"}`);
      await A.getByRole("button", { name: /with a demo wallet/ }).click({ timeout: 60_000 });
      await A.getByRole("button", { name: mode === "ghost" ? "Start against Ghost" : "Create the room" }).click({ timeout: 180_000 });
      await A.waitForURL(/\/play\?room=/, { timeout: 180_000 });
      room = new URL(A.url()).searchParams.get("room"); console.log("ROOM", room, mode);
      if (mode === "friend") {
        const B = await make();
        await B.goto(base + "/play?room=" + room);
        await B.getByRole("button", { name: /with a demo wallet/ }).click({ timeout: 60_000 });
        await B.getByRole("button", { name: "Join as Operator B" }).click({ timeout: 180_000 }); pages.push(B);
      }
    }
    fs.writeFileSync(require("node:path").resolve(__dirname,"../out/recovery-private.json"), JSON.stringify(await Promise.all(pages.map(p => p.evaluate(() => ({url:location.href, storage:Object.fromEntries(Object.entries(sessionStorage))}))))));
    const started = Date.now(); fs.writeFileSync(out + "/room.json", JSON.stringify({room, mode, base, started, automated: true}, null, 2)); let shot = 0;
    const attempted = new Map();
    let denied = mode !== "friend";
    let lastLog = 0;
    for (;;) {
      if (Date.now() - started > 20 * 60_000) throw new Error("Live match exceeded 20 minutes");
      if (Date.now() - lastLog > 30_000) { lastLog = Date.now(); console.log("STATE", (await A.locator(".game-head").innerText().catch(() => "setting up")).replace(/\n/g, " | ")); await A.screenshot({ path: out + "/current.png", fullPage: true }); }
      let finished = 0;
      for (const p of pages) {
        if (await visible(p, ".finished")) { finished++; continue; }
        if (await visible(p, ".handoff button")) { await p.locator(".handoff button").click(); continue; }
        if (await visible(p, '.result button')) { await p.locator('.result button').click(); continue; }
        const notice = p.locator(".notice.error");
        if (await notice.count() && await notice.first().isVisible()) {
          const text = await notice.first().innerText();
          await p.screenshot({ path: out + "/error.png", fullPage: true });
          throw new Error("Gameplay error: " + text.slice(0, 400));
        }
        if (await visible(p, ".steps .step.doing")) continue;
        const clue = await visible(p, ".clue-buttons button:not([disabled])");
        const choosing = await visible(p, 'button:has-text("Pick a lit frequency above")');
        if (clue || choosing) { await p.bringToFront();
          if (!await visible(p, ".curtain-wrap.is-open")) {
            if (await visible(p, 'button:has-text("Cover")')) await p.getByRole("button",{name:"Cover",exact:true}).click();
            await p.getByRole("button", { name: "Open terminal" }).click();
            await p.locator(".curtain-wrap.is-open").waitFor({ timeout: 30_000 }).catch(()=>{});
            if (!await visible(p, ".curtain-wrap.is-open")) continue;
          }
          const mine = await p.locator(".terminal .freq.active").evaluateAll(elements => elements.map(e => ({ column: Number(e.getAttribute("aria-label").match(/Column (\d)/)[1]) - 1, row: e.getAttribute("aria-label").includes("lower") ? 1 : 0 })));
          assert.equal(mine.length, 4);
          await p.screenshot({path: out + "/shot-" + (++shot) + ".png"}); await p.locator(".terminal").screenshot({path: out + "/terminal-" + shot + ".png"}); if (clue) {
            const operator = (await p.locator(".terminal h2").innerText()).includes("Operator A") ? "A" : "B";
            const parity = mine[0].row ^ mine[1].row;
            let index = parity;
            if (operator === "B") {
              const clueA = await p.locator(".clue").first().innerText();
              const aParity = clueA.includes("Lower row") ? 1 : 0;
              // Three opposite columns flip the two-bit parity exactly when the shared column is in the left half.
              index = parity === aParity ? 1 : 0;
            }
            await p.locator(".clue-buttons button").nth(index).click();
            console.log("CLUE", operator, index + 1);
          } else {
            if (!denied && await visible(p, "details.denied summary")) {
              await p.locator("details.denied summary").click(); await p.locator("details.denied button").click();
              await p.locator(".denied-out").filter({ hasText: /Denied|UNEXPECTED/ }).waitFor({ timeout: 90_000 });
              assert.match(await p.locator(".denied-out").innerText(), /^Denied/);
              await p.screenshot({ path: out + "/denied-read.png", fullPage: true });
              denied = true;
            }
            const clueB = await p.locator(".clue").nth(1).innerText();
            const half = clueB.includes("Right half") ? 2 : 0;
            const key = (await p.locator("h1").first().innerText()) + "-" + (await p.locator(".terminal h2").innerText());
            const attempt = attempted.get(key) ?? 0;
            const column = half + Math.min(attempt, 1);
            await p.locator(`.terminal .freq:not([disabled])[aria-label^="Column ${column + 1},"]`).click();
            await p.getByRole("button", { name: "Lock frequency" }).click();
            attempted.set(key, attempt + 1);
            console.log("LOCK", key, "column", column + 1);
          }
          await p.waitForTimeout(1500);
        }
      }
      if (finished === pages.length) break;
      await A.waitForTimeout(1500);
    }
    await A.getByRole("link", { name: /match receipt/ }).click();
    await A.locator(".check").waitFor({ timeout: 120_000 });
    room = new URL(A.url()).searchParams.get("room");
    const heading = await A.locator("h1").innerText();
    const score=Number(heading.match(/(\d)\/6/)[1]);
    assert(Number.isInteger(score) && score>=0 && score<=6, "completed receipt must show the actual score out of six");
    await A.screenshot({ path: out + "/receipt.png", fullPage: true });
    fs.writeFileSync(out + "/complete.json", JSON.stringify({mode, room, heading, seconds: Math.round((Date.now() - started) / 1000)}, null, 2)); console.log("PASS", JSON.stringify({ mode, room, heading, seconds: Math.round((Date.now() - started) / 1000) }));
  } finally { for (const c of contexts) await c.close(); await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
