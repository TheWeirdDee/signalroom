// Two isolated browser contexts (two players, two demo wallets) play a full match through an invite link.
// Also exercises: the denied read, a failed private read with recovery, and (optionally) Ghost mode.
// Usage: node e2e/remote-play.cjs <base> <outDir> [pair|ghost] [phone|desktop]
const { chromium, devices } = require("playwright");
const [base, out, mode = "pair", kind = "desktop"] = process.argv.slice(2);
(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost,127.0.0.1" } : undefined;
  const browser = await chromium.launch({ proxy });
  const mk = async () => browser.newContext(kind === "phone" ? { ...devices["Pixel 7"] } : { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  const A = await (await mk()).newPage();
  let n = 0; const seen = new Set();
  const shot = async (p, name) => { if (seen.has(name)) return; seen.add(name); n++; await p.screenshot({ path: `${out}/${kind}-${mode}-${String(n).padStart(2, "0")}-${name}.png`, fullPage: true }); console.log("shot", name, new Date().toISOString()); };
  const vis = async (p, sel) => (await p.locator(sel).count()) > 0 && (await p.locator(sel).first().isVisible());
  const t0 = Date.now();
  await A.goto(base + "/"); await shot(A, "landing");
  await A.goto(`${base}/new?mode=${mode === "ghost" ? "ghost" : "friend"}`); await shot(A, "new");
  await A.getByRole("button", { name: /with a demo wallet/ }).click();
  await A.locator(mode === "ghost" ? 'button:has-text("Start against Ghost")' : 'button:has-text("Create the room")').waitFor({ timeout: 120000 });
  await shot(A, "new-ready");
  await A.locator(mode === "ghost" ? 'button:has-text("Start against Ghost")' : 'button:has-text("Create the room")').click();
  await A.waitForURL(/\/play\?room=/, { timeout: 180000 }).catch(async (e) => { await shot(A, "create-failed"); console.log("PAGE:", (await A.locator("main").innerText()).slice(0, 800)); throw e; });
  const room = new URL(A.url()).searchParams.get("room");
  console.log("room", room);
  const pages = [A];
  let B;
  if (mode === "pair") {
    await A.locator(".invite input").waitFor({ timeout: 60000 }); await shot(A, "waiting-invite");
    const link = await A.locator(".invite input").inputValue();
    B = await (await mk()).newPage();
    await B.goto(link); await B.getByRole("button", { name: /Join with a demo wallet/ }).waitFor(); await shot(B, "invite-join");
    await B.getByRole("button", { name: /Join with a demo wallet/ }).click();
    await B.getByRole("button", { name: "Join as Operator B" }).waitFor({ timeout: 180000 }); await shot(B, "join-ready");
    await B.getByRole("button", { name: "Join as Operator B" }).click();
    pages.push(B);
  }
  let deniedDone = false, failedReadDone = false, finished = new Set();
  for (let i = 0; i < 2000 && finished.size < pages.length; i++) {
    if (Date.now() - t0 > 45 * 60000) throw new Error("timeout");
    for (const [k, p] of pages.entries()) {
      const who = k === 0 ? "A" : "B";
      if (finished.has(k)) continue;
      const head = ((await p.locator("h1").first().textContent().catch(() => "")) || "").replace(/\W+/g, "-");
      if (await vis(p, ".finished")) { await shot(p, `finished-${who}`); finished.add(k); continue; }
      if (await vis(p, 'button:has-text("Continue")')) { await shot(p, `result-${who}-${head}-${i}`); await p.getByRole("button", { name: "Continue" }).click(); continue; }
      if (await vis(p, ".notice.error")) { await shot(p, `error-${who}`); console.log("ERROR", who, (await p.locator(".notice.error").first().textContent()).slice(0, 200)); if ((globalThis.errs = (globalThis.errs || 0) + 1) > 5) throw new Error("UI stuck on an error"); }
      if (await vis(p, ".clue-buttons button:not([disabled])")) { await shot(p, `clue-${who}`); await p.locator(".clue-buttons button").nth(i % 2).click(); continue; }
      if (await vis(p, 'button:has-text("Open your terminal and pick a frequency")')) {
        // one-time: make the first private read fail (relayer unreachable), show the error, then recover
        if (!failedReadDone && who === "A") {
          failedReadDone = true;
          await p.route(/relayer\.testnet\.zama\.org/, (r) => r.abort("internetdisconnected"));
          await p.getByRole("button", { name: "Open terminal" }).click();
          await p.locator(".curtain .error").waitFor({ timeout: 120000 }); await shot(p, "private-read-failed");
          await p.unroute(/relayer\.testnet\.zama\.org/);
          await p.locator('.curtain button:has-text("Try again")').click();
        } else {
          await shot(p, `terminal-covered-${who}`);
          await p.getByRole("button", { name: "Open terminal" }).click();
        }
        await p.locator(".freq:not([disabled])").first().waitFor({ timeout: 120000 });
        await shot(p, `terminal-open-${who}`);
        if (!deniedDone && mode === "pair") {
          deniedDone = true;
          await p.locator("details.denied summary").click();
          await p.locator("details.denied button").click();
          await p.locator(".denied-out").filter({ hasText: /Denied|UNEXPECTED/ }).waitFor({ timeout: 120000 });
          console.log("DENIED READ:", (await p.locator(".denied-out").textContent()).slice(0, 220));
          await shot(p, `denied-read-${who}`);
          await p.locator("details.denied summary").click();
          if (!(await vis(p, ".freq:not([disabled])"))) { await p.getByRole("button", { name: "Open terminal" }).click(); await p.locator(".freq:not([disabled])").first().waitFor({ timeout: 120000 }); }
        }
        const opts = p.locator(".freq:not([disabled])");
        await opts.nth((i + k) % (await opts.count())).click();
        await p.getByRole("button", { name: "Lock transmission" }).click(); await p.waitForTimeout(2000); await shot(p, `locking-${who}`);
        if (!globalThis.reloaded && who === "A") {
          // refresh mid-round: the page must resume from the chain
          await p.locator(".steps .step.done").filter({ hasText: "Sealed onchain" }).waitFor({ timeout: 180000 });
          globalThis.reloaded = true; await p.reload(); await p.locator(".game").waitFor({ timeout: 120000 }); await p.waitForTimeout(3000);
          await shot(p, `after-refresh-${who}`); console.log("RELOADED A mid-round and resumed");
        }
        continue;
      }
      if (await vis(p, ".steps .step.doing")) await shot(p, `progress-${who}-${((await p.locator(".steps-title").first().textContent().catch(() => "x")) || "x").replace(/\W+/g, "-")}`);
      if (await vis(p, ".ready-dot.on")) await shot(p, `waiting-partner-${who}`);
    }
    await A.waitForTimeout(1500);
  }
  await A.getByRole("link", { name: /match receipt/ }).click();
  await A.locator(".check").waitFor({ timeout: 120000 }); await A.waitForTimeout(1000); await shot(A, "receipt");
  console.log("DONE room", room, "in", Math.round((Date.now() - t0) / 1000), "s");
  await browser.close();
})().catch((e) => { console.error("FAILED", e); process.exit(1); });
