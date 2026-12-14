import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
const chain = vi.hoisted(() => ({ getBlockNumber: vi.fn(), readRoom: vi.fn(), readChallenge: vi.fn(), explainError: (e: Error) => e.message }));
vi.mock("@/lib/chain", () => ({ ...chain, publicClient: { getBlockNumber: chain.getBlockNumber } }));
import { useRoom } from "@/lib/useRoom";
beforeEach(() => {
  chain.getBlockNumber.mockResolvedValue(100n);
  chain.readRoom.mockImplementation(async (id: bigint) => ({ id, phase: 3, challengeIndex: 1 }));
  chain.readChallenge.mockImplementation(async (id: bigint, i: number) => ({ marker: `${id}-${i}` }));
});
it("pins room and challenge reads to a single block and resets history on room changes", async () => {
  const { result, rerender } = renderHook(({ id }) => useRoom(id, 100_000), { initialProps: { id: 1n } });
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(chain.readRoom).toHaveBeenCalledWith(1n, 100n);
  expect(chain.readChallenge).toHaveBeenCalledWith(1n, 0, 100n);
  rerender({ id: 2n });
  await waitFor(() => expect(result.current.room?.id).toBe(2n));
  expect((result.current.past[0] as any).marker).toBe("2-0");
});
it("ignores a response from the previous room arriving after navigation", async () => {
  let old!: (value: any) => void;
  chain.readRoom.mockImplementationOnce(() => new Promise(resolve => { old = resolve; }));
  const { result, rerender } = renderHook(({ id }) => useRoom(id, 100_000), { initialProps: { id: 1n } });
  await waitFor(() => expect(chain.readRoom).toHaveBeenCalled());
  rerender({ id: 2n });
  await waitFor(() => expect(result.current.room?.id).toBe(2n));
  await act(async () => old({ id: 1n, phase: 3, challengeIndex: 1 }));
  expect(result.current.room?.id).toBe(2n);
});
