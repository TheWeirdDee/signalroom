import { expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ send: vi.fn(), readContract: vi.fn(), publicDecrypt: vi.fn() }));
vi.mock("@/lib/chain", () => ({ abi: [], publicClient: { getBlockNumber: async () => 100n, readContract: mocks.readContract }, send: mocks.send }));
vi.mock("@/lib/fhe", () => ({ publicDecrypt: mocks.publicDecrypt, encryptChoice: vi.fn() }));
import { settle } from "@/lib/actions";
const wallet = { client: {}, kind: "demo" } as any;
function setup(advanced: boolean) {
  let roomReads = 0;
  mocks.readContract.mockImplementation(async ({ functionName }) => {
    if (functionName === "getRoom") { roomReads++; return ["", "", "", false, advanced && roomReads > 1 ? 3 : 4, 0]; }
    return { attempt: 0, success: ["0x11"], result: [advanced && roomReads > 1 ? 2 : 0, 0] };
  });
  mocks.publicDecrypt.mockResolvedValue({ abiEncodedClearValues: "0x00", decryptionProof: "0x11" });
  mocks.send.mockRejectedValue(new Error("WrongPhase"));
}
it("treats a partner winning the settlement race as completed progress", async () => {
  setup(true); const updates = vi.fn();
  await expect(settle("attempt", 1n, wallet, updates)).resolves.toBeUndefined();
  expect(updates.mock.calls.at(-1)![0].every((step: any) => step.state === "done")).toBe(true);
});
it("keeps genuine settlement failures visible when the phase has not advanced", async () => {
  setup(false);
  await expect(settle("attempt", 1n, wallet, vi.fn())).rejects.toThrow("WrongPhase");
});
