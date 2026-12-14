import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocked = vi.hoisted(() => ({ getBalance: vi.fn(), getGasPrice: vi.fn(), getTransactionCount: vi.fn(), waitForTransactionReceipt: vi.fn() }));
vi.mock("@/lib/chain", () => ({ publicClient: mocked }));
import { demoWallet, rememberWallet, restoreWallet, fundDemoWallet } from "@/lib/wallet";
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
