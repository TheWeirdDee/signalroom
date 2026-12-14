// Server-only durable coordination. Compatible with Redis REST services (for example Upstash).
export class DripError extends Error { constructor(message: string, public status = 503) { super(message); } }
export function dripConfigured() { return !!(process.env.DRIP_PRIVATE_KEY && (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL) && (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN)); }
export async function redis(...command: (string | number)[]): Promise<any> {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new DripError("Demo funding needs shared storage. Use a funded Sepolia wallet while funding is being configured.");
  const response = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(command), signal: AbortSignal.timeout(10_000), cache: "no-store" });
  if (!response.ok) throw new DripError("Demo funding is temporarily unavailable. Please retry later.");
  const result = await response.json();
  if (result.error) throw new DripError("Demo funding storage is unavailable. Please retry later.");
  return result.result;
}
export const reserveScript = `
if redis.call('EXISTS', KEYS[1]) == 1 then return 'recipient' end
if tonumber(redis.call('GET', KEYS[2]) or '0') >= tonumber(ARGV[1]) then return 'quota' end
if tonumber(redis.call('GET', KEYS[3]) or '0') + tonumber(ARGV[2]) > tonumber(ARGV[3]) then return 'budget' end
redis.call('SET', KEYS[1], 'reserved', 'EX', 86400)
redis.call('INCR', KEYS[2]); redis.call('EXPIRE', KEYS[2], 3600)
redis.call('INCRBY', KEYS[3], ARGV[2]); redis.call('EXPIRE', KEYS[3], 172800)
return 'ok'`;
export const releaseScript = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end`;
