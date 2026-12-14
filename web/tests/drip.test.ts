// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/drip/route";
afterEach(() => vi.unstubAllEnvs());
it("reports unavailable funding before a player creates a demo wallet", async () => {
  vi.stubEnv("DRIP_PRIVATE_KEY", "");
  const response = await GET();
  expect(await response.json()).toMatchObject({ available: false });
});
it("fails closed without shared storage rather than sending uncoordinated payments", async () => {
  vi.stubEnv("DRIP_PRIVATE_KEY", "0x" + "11".repeat(32));
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  const response = await POST(new Request("https://game.example/api/drip", { method: "POST", body: JSON.stringify({ address: "0x0000000000000000000000000000000000000001" }) }));
  expect(response.status).toBe(503);
  expect((await response.json()).error).toMatch(/not configured/);
});
it("rejects cross-origin faucet requests before any storage or RPC operation", async () => {
  vi.stubEnv("DRIP_PRIVATE_KEY", "configured"); vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.invalid"); vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "configured");
  const response = await POST(new Request("https://game.example/api/drip", { method: "POST", headers: { origin: "https://other.example" }, body: "{}" }));
  expect(response.status).toBe(403);
});
