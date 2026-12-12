// Reproduces the drip send race locally and prints the raw node error. Usage: node e2e/drip-local.cjs
require("dotenv").config({ path: "../.env" });
const { createPublicClient, createWalletClient, http, parseEther } = require("viem");
const { privateKeyToAccount } = require("viem/accounts");
const { sepolia } = require("viem/chains");

const RPC = "https://ethereum-sepolia-rpc.publicnode.com";
const pk = process.env.DRIP_PRIVATE_KEY;
if (!pk) throw new Error("no DRIP_PRIVATE_KEY in ../.env");
const account = privateKeyToAccount(pk);
const pub = createPublicClient({ chain: sepolia, transport: http(RPC) });
const wallet = createWalletClient({ account, chain: sepolia, transport: http(RPC) });

const targets = [
  privateKeyToAccount(require("viem/accounts").generatePrivateKey()).address,
  privateKeyToAccount(require("viem/accounts").generatePrivateKey()).address,
];

(async () => {
  console.log("from", account.address, "gasPrice", await pub.getGasPrice());
  const results = await Promise.all(
    targets.map(async (to) => {
      try {
        const nonce = await pub.getTransactionCount({ address: account.address, blockTag: "pending" });
        const tx = await wallet.sendTransaction({ to, value: parseEther("0.01"), nonce });
        return { to, nonce, tx };
      } catch (e) {
        return { to, error: e.shortMessage ?? e.message, cause: String(e.cause ?? "") , details: e.details, meta: JSON.stringify(e.metaMessages ?? null) };
      }
    }),
  );
  console.log(JSON.stringify(results, null, 2));
})();
