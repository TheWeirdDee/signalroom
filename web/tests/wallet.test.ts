import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocked = vi.hoisted(() => ({ getBalance: vi.fn(), getGasPrice: vi.fn(), getTransactionCount: vi.fn(), waitForTransactionReceipt: vi.fn() }));
vi.mock("@/lib/chain", () => ({ publicClient: mocked }));
import { demoWallet, rememberWallet, restoreWallet, fundDemoWallet, connectInjected, balanceOf } from "@/lib/wallet";
beforeEach(() => { sessionStorage.clear(); mocked.getGasPrice.mockResolvedValue(1_000_000_000n); });
it("restores an explicitly selected injected wallet even if an old demo key exists", async () => {
  demoWallet("me");
  const address = "0x0000000000000000000000000000000000000001";
  const request = vi.fn(async ({ method }) => method === "eth_accounts" ? [address] : "0xaa36a7");
  window.ethereum = { request };
  rememberWallet({ kind: "injected", address, client: {} as any, label: "own wallet" });
  expect((await restoreWallet())?.address).toBe(address);
  expect(request.mock.calls.some(([arg]) => arg.method === "eth_requestAccounts")).toBe(false);
});
it("does not treat a dust balance as enough gas for a match", async () => {
  mocked.getBalance.mockResolvedValue(1n);
  await expect(fundDemoWallet(demoWallet("me")!)).rejects.toThrow(/needs more Sepolia/);
});

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
it("ends an unanswered wallet request with recovery instructions", async () => {
  vi.useFakeTimers();
  window.ethereum = { request: vi.fn(() => new Promise(() => {})) };
  const result = expect(connectInjected()).rejects.toThrow(/wallet has not responded/);
  await vi.advanceTimersByTimeAsync(30_000);
  await result;
});
it("explains an already-pending wallet popup", async () => {
  window.ethereum = { request: vi.fn().mockRejectedValue({ code: -32002 }) };
  await expect(connectInjected()).rejects.toThrow(/already waiting in your wallet/);
});
it("does not request a network switch after a stopped connection responds late", async () => {
  let finish!: (accounts: string[]) => void;
  const request = vi.fn(() => new Promise(resolve => { finish = resolve; }));
  window.ethereum = { request };
  const controller = new AbortController();
  const result = expect(connectInjected(true, undefined, controller.signal)).rejects.toThrow();
  controller.abort();
  finish(["0x0000000000000000000000000000000000000001"]);
  await result;
  expect(request).toHaveBeenCalledTimes(1);
});
it("ends an unanswered balance check instead of leaving connection busy", async () => {
  vi.useFakeTimers();
  mocked.getBalance.mockImplementationOnce(() => new Promise(() => {}));
  const result = expect(balanceOf("0x0000000000000000000000000000000000000001")).rejects.toThrow(/Could not check your Sepolia balance/);
  await vi.advanceTimersByTimeAsync(15_000);
  await result;
});
it("does not report a reverted faucet transfer as funded", async () => {
  mocked.getBalance.mockResolvedValue(0n);
  mocked.getTransactionCount.mockResolvedValue(0);
  mocked.waitForTransactionReceipt.mockResolvedValue({ status: "reverted" });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ tx: "0x1234" }), { status: 200 })));
  await expect(fundDemoWallet(demoWallet("me")!)).rejects.toThrow(/transfer failed/);
});
it("keeps the same funding recipient when a pending transfer is retried", async () => {
  mocked.getBalance.mockResolvedValueOnce(0n).mockResolvedValueOnce(0n).mockResolvedValue(100n);
  mocked.getTransactionCount.mockResolvedValue(0);
  mocked.waitForTransactionReceipt.mockRejectedValueOnce(new Error("Receipt timeout")).mockResolvedValue({ status: "success" });
  const fetcher = vi.fn(async () => new Response(JSON.stringify({ tx: "0x1234" }), { status: 200 }));
  vi.stubGlobal("fetch", fetcher);
  const w = demoWallet("me")!;
  await expect(fundDemoWallet(w)).rejects.toThrow(/Retry this same demo wallet/);
  await fundDemoWallet(w);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls.map(call => JSON.parse((call as any)[1].body).address)).toEqual([w.address, w.address]);
});
it("retries a busy funding sender but does not create a second wallet", async () => {
  vi.useFakeTimers();
  mocked.getBalance.mockResolvedValueOnce(0n).mockResolvedValue(100n);
  mocked.getTransactionCount.mockResolvedValue(0);
  mocked.waitForTransactionReceipt.mockResolvedValue({ status: "success" });
  const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ error: "Another demo wallet is being funded", retryAfter: 3 }), { status: 429 })).mockResolvedValueOnce(new Response(JSON.stringify({ tx: "0x1234" }), { status: 200 }));
  vi.stubGlobal("fetch", fetcher);
  const pending = fundDemoWallet(demoWallet("me")!);
  await vi.advanceTimersByTimeAsync(3000);
  await pending;
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(JSON.parse(fetcher.mock.calls[0][1].body).address).toBe(JSON.parse(fetcher.mock.calls[1][1].body).address);
});
