const { config } = require("dotenv");
const { createPublicClient, http, formatEther } = require("viem");
const { privateKeyToAccount } = require("viem/accounts");
const { sepolia } = require("viem/chains");
config({ path: "../.env", quiet: true });
(async () => {
  const account = privateKeyToAccount(process.env.DRIP_PRIVATE_KEY);
  const pub = createPublicClient({ chain: sepolia, transport: http(process.env.SEPOLIA_RPC_URL) });
  console.log(JSON.stringify({ address: account.address, balanceSepoliaETH: formatEther(await pub.getBalance({ address: account.address })) }));
})().catch(error => { console.error(error.shortMessage ?? error.message); process.exitCode = 1; });
