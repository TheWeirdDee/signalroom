// Prints room state and the Sepolia balance of both players. Usage: node e2e/probe-room.cjs <roomId>
const { createPublicClient, http, formatEther } = require("viem");
const { sepolia } = require("viem/chains");
const abi = require("../web/lib/abi.json");

const room = BigInt(process.argv[2] ?? "12");
const address = "0x927639f34D95505678c3426E5D6c2dAfBEe156B3";
const pub = createPublicClient({ chain: sepolia, transport: http("https://ethereum-sepolia-rpc.publicnode.com") });

(async () => {
  const r = await pub.readContract({ address, abi, functionName: "getRoom", args: [room] });
  console.log("room", room.toString(), r);
  const accounts = [r.a, r.b, r.playerA, r.playerB, r.operatorA, r.operatorB].filter(
    (x) => typeof x === "string" && /^0x[0-9a-fA-F]{40}$/.test(x),
  );
  for (const a of new Set(accounts)) console.log(a, formatEther(await pub.getBalance({ address: a })), "ETH");
})().catch((e) => { console.error(e); process.exit(1); });
