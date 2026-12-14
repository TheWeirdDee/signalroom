import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocked = vi.hoisted(() => ({ settle: vi.fn(), state: {} as any }));
vi.mock("@/lib/actions", () => ({ settle: mocked.settle, simpleTx: vi.fn(), lockChoice: vi.fn() }));
vi.mock("@/lib/fhe", () => ({ attemptRead: vi.fn(), readPrivate: vi.fn() }));
vi.mock("@/lib/useRoom", () => ({ useNow: () => 100, useRoom: () => ({ ...mocked.state, room: { ...mocked.state.room }, current: { ...mocked.state.current } }) }));
import { GameView } from "@/components/GameView";
const A = "0x0000000000000000000000000000000000000001";
const B = "0x0000000000000000000000000000000000000002";
const wallet = (address: string) => ({ address, kind: "demo", label: "test wallet", client: {} } as any);
const challenge = () => ({ maskA: "0x01", maskB: "0x02", selA: [], selB: [], success: [], ghostHalf: "0x03", clueA: 1, clueB: 1, attempt: 0, lockedA: [true, false], lockedB: [true, false], result: [0, 0], revealed: false, points: 0 });
beforeEach(() => {
  vi.useFakeTimers(); localStorage.clear();
  mocked.state = { loading: false, past: [], refresh: vi.fn().mockResolvedValue(undefined), room: { playerA: A, playerB: B, ghost: false, phase: 4, challengeIndex: 0, rating: 0, deadline: 1000 }, current: challenge() };
  mocked.settle.mockRejectedValue(new Error("Temporary network failure"));
});
afterEach(() => vi.useRealTimers());
it("B takes over after 20 seconds even while chain snapshots keep changing", async () => {
  const props = { roomId: 1n, seats: { B: wallet(B) }, mode: "remote" as const };
  const view = render(<GameView {...props} />);
  for (let i = 0; i < 6; i++) {
    await act(async () => { await vi.advanceTimersByTimeAsync(3500); });
    view.rerender(<GameView {...props} />);
  }
  expect(mocked.settle).toHaveBeenCalledTimes(1);
  expect(mocked.settle.mock.calls[0][0]).toBe("attempt");
});
it("a failed Ghost clue can be retried without reloading", async () => {
  mocked.state.room = { ...mocked.state.room, ghost: true, phase: 2 };
  mocked.state.current.clueB = 0;
  render(<GameView roomId={2n} seats={{ A: wallet(A) }} mode="ghost" />);
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(mocked.settle).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: /Retry opening Ghost/ }));
  await act(async () => {});
  expect(mocked.settle).toHaveBeenCalledTimes(2);
});
it("warns about stale state after an already-loaded room loses its connection", () => {
  mocked.state.error = "RPC unavailable";
  render(<GameView roomId={1n} seats={{ B: wallet(B) }} mode="remote" />);
  expect(screen.getByText(/Connection interrupted/)).toBeTruthy();
});
