import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ balance: vi.fn(), connect: vi.fn(), demo: vi.fn(), fund: vi.fn(), forget: vi.fn(), remember: vi.fn() }));
vi.mock("@/lib/wallet", () => ({ balanceOf: mocks.balance, connectInjected: mocks.connect, demoWallet: mocks.demo, fundDemoWallet: mocks.fund, forgetDemoWallet: mocks.forget, rememberWallet: mocks.remember, hasInjected: () => true, short: (a: string) => a }));
import { WalletPicker } from "@/components/WalletPicker";
const address = "0x0000000000000000000000000000000000000001";
afterEach(() => vi.unstubAllGlobals());
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ available: true }) }));
  mocks.demo.mockReturnValue(null);
  mocks.connect.mockResolvedValue({ address, kind: "injected", label: "your wallet" });
  mocks.balance.mockResolvedValue(0n);
});
it("gives an unfunded own-wallet player a faucet, full address and working balance retry without a demo reset", async () => {
  const ready = vi.fn();
  render(<WalletPicker slot="me" onReady={ready} />);
  fireEvent.click(await screen.findByRole("button", { name: /Use my own wallet/ }));
  expect(await screen.findByRole("link", { name: /Get free test ETH/ })).toHaveProperty("href", "https://cloud.google.com/application/web3/faucet/ethereum/sepolia");
  expect((screen.getByLabelText("Wallet address for faucet") as HTMLInputElement).value).toBe(address);
  expect(screen.queryByRole("button", { name: /fresh demo|Reset demo/ })).toBeNull();
  expect(ready).not.toHaveBeenCalled();
  mocks.balance.mockResolvedValue(1_000_000_000_000_000n);
  fireEvent.click(screen.getByRole("button", { name: "Reconnect / check balance" }));
  await waitFor(() => expect(ready).toHaveBeenCalledTimes(1));
});
it("does not offer to create or fund an unrelated demo wallet for an occupied room", async () => {
  render(<WalletPicker slot="me" onReady={vi.fn()} existingPlayers={[address]} />);
  await screen.findByRole("button", { name: /Reconnect player wallet/ });
  expect(screen.queryByRole("button", { name: /with a demo wallet/ })).toBeNull();
  expect(mocks.fund).not.toHaveBeenCalled();
  expect(mocks.demo.mock.calls.every(([, create]) => create === false)).toBe(true);
});
it("rejects a wallet that cannot occupy either player seat before requesting gas", async () => {
  const ready = vi.fn();
  render(<WalletPicker slot="me" onReady={ready} existingPlayers={["0xother"]} />);
  fireEvent.click(await screen.findByRole("button", { name: /Reconnect player wallet/ }));
  await screen.findByText(/This wallet is not a player/);
  expect(mocks.balance).not.toHaveBeenCalled();
  expect(ready).not.toHaveBeenCalled();
});
it("resumes an existing demo seat without depending on new-wallet funding", async () => {
  const ready = vi.fn();
  const wallet = { address, kind: "demo", label: "demo wallet" };
  mocks.demo.mockReturnValue(wallet);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ available: false }) }));
  render(<WalletPicker slot="me" onReady={ready} existingPlayers={[address]} />);
  fireEvent.click(await screen.findByRole("button", { name: /Resume with this tab/ }));
  await waitFor(() => expect(ready).toHaveBeenCalledWith(wallet));
  expect(mocks.fund).not.toHaveBeenCalled();
});
it("lets players stop waiting and ignores a wallet response arriving later", async () => {
  let finish!: (wallet: any) => void;
  mocks.connect.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  mocks.balance.mockResolvedValue(1n);
  const ready = vi.fn();
  render(<WalletPicker slot="me" onReady={ready} />);
  fireEvent.click(await screen.findByRole("button", { name: /Use my own wallet/ }));
  fireEvent.click(screen.getByRole("button", { name: "Stop waiting" }));
  expect((screen.getByRole("button", { name: /Use my own wallet/ }) as HTMLButtonElement).disabled).toBe(false);
  await act(async () => finish({ address, kind: "injected" }));
  expect(ready).not.toHaveBeenCalled();
  expect(mocks.remember).not.toHaveBeenCalled();
});
it("rechecks failed demo availability without reloading the page", async () => {
  const fetcher = vi.fn().mockRejectedValueOnce(new Error("Network unavailable")).mockResolvedValue({ ok: true, json: async () => ({ available: true }) });
  vi.stubGlobal("fetch", fetcher);
  render(<WalletPicker slot="me" onReady={vi.fn()} />);
  await screen.findByText(/Couldn’t reach demo funding/);
  fireEvent.click(screen.getByRole("button", { name: "Check again" }));
  await waitFor(() => expect((screen.getByRole("button", { name: /with a demo wallet/ }) as HTMLButtonElement).disabled).toBe(false));
  expect(fetcher).toHaveBeenCalledTimes(2);
});
