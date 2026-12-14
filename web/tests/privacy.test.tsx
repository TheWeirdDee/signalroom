import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/lib/fhe", () => ({ readPrivate: mocks.read }));
import { PrivateTerminal } from "@/components/PrivateTerminal";
it("discards a private read that completes after a device handoff", async () => {
  let finish!: (v: any) => void;
  mocks.read.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const onMask = vi.fn();
  const props = { wallet: { address: "0x01", label: "A" } as any, maskHandle: "0x11" as const, operator: "A" as const, selectable: true, selected: null, onSelect: vi.fn(), closeSignal: 0, onMask };
  const view = render(<PrivateTerminal {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Open terminal" }));
  view.rerender(<PrivateTerminal {...props} wallet={{ address: "0x02", label: "B" } as any} maskHandle="0x22" closeSignal={1} />);
  await act(async () => finish({ "0x11": 10 }));
  expect(onMask.mock.calls.some(([value]) => value === 10)).toBe(false);
  expect(view.container.querySelector(".is-closed")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /active for Player A/ })).toBeNull();
});
