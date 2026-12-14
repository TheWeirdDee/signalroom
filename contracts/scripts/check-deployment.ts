import { artifacts, ethers } from "hardhat";
async function main() {
  const address =
    process.env.GAME_ADDRESS ?? "0x927639f34D95505678c3426E5D6c2dAfBEe156B3";
  const artifact = await artifacts.readArtifact("SignalRoom");
  const chain = await ethers.provider.getNetwork();
  if (chain.chainId !== 11155111n) throw new Error("Expected Sepolia");
  const deployed = await ethers.provider.getCode(address);
  if (deployed.toLowerCase() !== artifact.deployedBytecode.toLowerCase())
    throw new Error(
      "Deployed runtime differs from the local SignalRoom compilation",
    );
  console.log(
    `PASS: Sepolia runtime at ${address} matches the local SignalRoom artifact exactly`,
  );
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
