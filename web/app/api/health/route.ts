import { CHAIN_ID, CONTRACT } from "@/lib/config";
export const dynamic = "force-dynamic";
export function GET() {
  return Response.json({ app: "Signal Room", release: process.env.NEXT_PUBLIC_RELEASE, chainId: CHAIN_ID, contract: CONTRACT });
}
