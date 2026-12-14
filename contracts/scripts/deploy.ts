import { ethers } from "hardhat";
async function main() {
  const name = process.env.CONTRACT ?? "SignalRoom";
  const f = await ethers.getContractFactory(name);
  const t0 = Date.now();
  const c = await f.deploy();
  const r = await c.deploymentTransaction()!.wait();
  console.log(
    JSON.stringify({
      name,
      address: await c.getAddress(),
      tx: r!.hash,
      block: r!.blockNumber,
      gas: r!.gasUsed.toString(),
      ms: Date.now() - t0,
    }),
  );
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
