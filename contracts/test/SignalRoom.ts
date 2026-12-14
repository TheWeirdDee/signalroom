import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { SignalRoom, SignalRoom__factory } from "../types";

const Phase = {
  None: 0,
  Waiting: 1,
  Clues: 2,
  Choosing: 3,
  Resolving: 4,
  Revealing: 5,
  Finished: 6,
  Expired: 7,
};

// Plain reference model ----------------------------------------------------------------
const bit = (mask: number, col: number) => (mask >> col) & 1;
const freq = (col: number, row: number) => 2 * col + row;
const shared = (a: number, b: number) =>
  [0, 1, 2, 3].filter((i) => bit(a, i) === bit(b, i));
const ownFreq = (mask: number, col: number) => freq(col, bit(mask, col));
const ghostPick = (a: number, b: number) => {
  const c = shared(a, b)[0];
  return freq(c, bit(a, c));
};

describe("SignalRoom", function () {
  let A: HardhatEthersSigner,
    B: HardhatEthersSigner,
    C: HardhatEthersSigner,
    D: HardhatEthersSigner;
  let game: SignalRoom;
  let addr: string;

  before(async function () {
    [, A, B, C, D] = await ethers.getSigners();
  });

  beforeEach(async function () {
    if (!fhevm.isMock) this.skip();
    const f = (await ethers.getContractFactory(
      "SignalRoom",
    )) as SignalRoom__factory;
    game = await f.deploy();
    addr = await game.getAddress();
  });

  // helpers -----------------------------------------------------------------------------
  async function masks(roomId: bigint, idx: number) {
    const c = await game.getChallenge(roomId, idx);
    const a = Number(
      await fhevm.debugger.decryptEuint(FhevmType.euint8, c.maskA),
    );
    const b = Number(
      await fhevm.debugger.decryptEuint(FhevmType.euint8, c.maskB),
    );
    return { a, b, c };
  }

  async function lock(who: HardhatEthersSigner, roomId: bigint, value: number) {
    const enc = await fhevm
      .createEncryptedInput(addr, who.address)
      .add8(value)
      .encrypt();
    return game.connect(who).lockChoice(roomId, enc.handles[0], enc.inputProof);
  }

  async function decryptPublic(handles: string[]) {
    return fhevm.publicDecrypt(handles);
  }

  async function settleAttempt(roomId: bigint, idx: number) {
    const c = await game.getChallenge(roomId, idx);
    const r = await decryptPublic([c.success[Number(c.attempt)]]);
    await (
      await game.settleAttempt(
        roomId,
        r.abiEncodedClearValues,
        r.decryptionProof,
      )
    ).wait();
  }

  async function settleChallenge(roomId: bigint) {
    const handles = await game.revealHandles(roomId);
    const r = await decryptPublic([...handles]);
    await (
      await game.settleChallenge(
        roomId,
        r.abiEncodedClearValues,
        r.decryptionProof,
      )
    ).wait();
  }

  async function newPairRoom(invited: string = B.address) {
    await (await game.connect(A).createRoom(invited)).wait();
    const id = await game.roomCount();
    await (await game.connect(B).joinRoom(id)).wait();
    return id;
  }

  async function clues(id: bigint, a = 1, b = 1) {
    await (await game.connect(A).sendClue(id, a)).wait();
    await (await game.connect(B).sendClue(id, b)).wait();
  }

  /** plays one challenge with an intended outcome: 2 = first attempt, 1 = second, 0 = never */
  async function playChallenge(id: bigint, idx: number, outcome: 2 | 1 | 0) {
    const { a, b } = await masks(id, idx);
    const s = shared(a, b);
    const notShared = [0, 1, 2, 3].filter((i) => !s.includes(i));
    const hit = ownFreq(a, s[0]);
    // a miss: different columns
    const missA = ownFreq(a, s[0]);
    const missB = ownFreq(b, (s[0] + 1) % 4);
    await clues(id);
    const attempt = async (good: boolean) => {
      await (await lock(A, id, good ? hit : missA)).wait();
      await (await lock(B, id, good ? hit : missB)).wait();
    };
    if (outcome === 2) {
      await attempt(true);
      await settleAttempt(id, idx);
    } else {
      await attempt(false);
      await settleAttempt(id, idx);
      expect((await game.getRoom(id)).phase).to.eq(Phase.Choosing);
      await attempt(outcome === 1);
    }
    expect((await game.getRoom(id)).phase).to.eq(Phase.Revealing);
    await settleChallenge(id);
    const c = await game.getChallenge(id, idx);
    expect(c.revealed).to.eq(true);
    expect(c.points).to.eq(outcome);
    expect(c.clearMaskA).to.eq(a);
    expect(c.clearMaskB).to.eq(b);
    void notShared;
    return { a, b };
  }

  // draw ---------------------------------------------------------------------------------
  it("every drawn challenge shares exactly one frequency (40 draws, uniform column)", async function () {
    const counts = [0, 0, 0, 0, 0];
    for (let i = 0; i < 40; i++) {
      await (await game.connect(A).createGhostRoom()).wait();
      const { a, b } = await masks(await game.roomCount(), 0);
      expect(a).to.be.lessThan(16);
      expect(b).to.be.lessThan(16);
      const n = shared(a, b).length;
      expect(n).to.eq(1);
      counts[shared(a, b)[0] + 1]++;
    }
    console.log(
      "      shared column histogram over 40 draws [-,1,2,3,4]:",
      counts.join(" "),
    );
  });

  it("each operator can read only their own mask", async function () {
    const id = await newPairRoom();
    const c = await game.getChallenge(id, 0);
    const a = await fhevm.userDecryptEuint(FhevmType.euint8, c.maskA, addr, A);
    const b = await fhevm.userDecryptEuint(FhevmType.euint8, c.maskB, addr, B);
    expect(Number(a)).to.be.lessThan(16);
    expect(Number(b)).to.be.lessThan(16);
    await expect(fhevm.userDecryptEuint(FhevmType.euint8, c.maskA, addr, B)).to
      .be.rejected;
    await expect(fhevm.userDecryptEuint(FhevmType.euint8, c.maskB, addr, A)).to
      .be.rejected;
    await expect(fhevm.userDecryptEuint(FhevmType.euint8, c.maskA, addr, C)).to
      .be.rejected;
    // nothing is publicly decryptable during a challenge
    await expect(fhevm.publicDecrypt([c.maskA])).to.be.rejected;
    await expect(fhevm.publicDecrypt([c.maskB])).to.be.rejected;
  });

  // full matches ---------------------------------------------------------------------------
  it("plays a full pair match: 2 + 1 + 0 = 3 / 6", async function () {
    const id = await newPairRoom();
    await playChallenge(id, 0, 2);
    expect((await game.getRoom(id)).phase).to.eq(Phase.Clues);
    expect((await game.getRoom(id)).challengeIndex).to.eq(1);
    await playChallenge(id, 1, 1);
    await playChallenge(id, 2, 0);
    const r = await game.getRoom(id);
    expect(r.phase).to.eq(Phase.Finished);
    expect(r.rating).to.eq(3);
    expect(await game.finishedRooms()).to.eq(1n);
  });

  it("a perfect match rates 6 / 6", async function () {
    const id = await newPairRoom();
    for (let i = 0; i < 3; i++) await playChallenge(id, i, 2);
    expect((await game.getRoom(id)).rating).to.eq(6);
  });

  it("failed first attempt keeps both choices sealed until the challenge ends", async function () {
    const id = await newPairRoom();
    const { a, b } = await masks(id, 0);
    const s = shared(a, b);
    await clues(id);
    await (await lock(A, id, ownFreq(a, s[0]))).wait();
    await (await lock(B, id, ownFreq(b, (s[0] + 1) % 4))).wait();
    await settleAttempt(id, 0);
    const c = await game.getChallenge(id, 0);
    expect(c.result[0]).to.eq(2);
    await expect(fhevm.publicDecrypt([c.selA[0]])).to.be.rejected;
    await expect(fhevm.publicDecrypt([c.selB[0]])).to.be.rejected;
    await expect(fhevm.publicDecrypt([c.maskA])).to.be.rejected;
    // players can read back only their own sealed choice
    expect(
      Number(
        await fhevm.userDecryptEuint(FhevmType.euint8, c.selA[0], addr, A),
      ),
    ).to.eq(ownFreq(a, s[0]));
    await expect(fhevm.userDecryptEuint(FhevmType.euint8, c.selA[0], addr, B))
      .to.be.rejected;
  });

  it("a frequency the player does not hold is rejected as a failed attempt, even if both pick it", async function () {
    const id = await newPairRoom();
    const { a, b } = await masks(id, 0);
    await clues(id);
    // pick a column where A and B disagree if any, else pick A's inactive frequency in column 0
    const dis = [0, 1, 2, 3].find((i) => bit(a, i) !== bit(b, i));
    const col = dis ?? 0;
    const inactiveForA = freq(col, 1 - bit(a, col));
    await (await lock(A, id, inactiveForA)).wait();
    await (await lock(B, id, inactiveForA)).wait();
    await settleAttempt(id, 0);
    expect((await game.getChallenge(id, 0)).result[0]).to.eq(2);
  });

  it("inputs are masked to three bits (value 8 + f behaves as f)", async function () {
    const id = await newPairRoom();
    const { a, b } = await masks(id, 0);
    const f = ownFreq(a, shared(a, b)[0]);
    await clues(id);
    await (await lock(A, id, f + 8)).wait();
    await (await lock(B, id, f + 248)).wait();
    await settleAttempt(id, 0);
    expect((await game.getChallenge(id, 0)).result[0]).to.eq(1);
  });

  // Ghost ----------------------------------------------------------------------------------
  it("Ghost picks the lowest shared frequency and its clue tells the truthful half", async function () {
    for (let n = 0; n < 6; n++) {
      await (await game.connect(A).createGhostRoom()).wait();
      const id = await game.roomCount();
      const { a, b, c } = await masks(id, 0);
      const g = Number(
        await fhevm.debugger.decryptEuint(FhevmType.euint8, c.selB[0]),
      );
      expect(g).to.eq(ghostPick(a, b));
      // Ghost's mask and choice are readable by nobody
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, c.maskB, addr, A))
        .to.be.rejected;
      await expect(fhevm.publicDecrypt([c.ghostHalf])).to.be.rejected; // not before A's clue
      await expect(
        game.settleGhostClue(id, "0x", "0x"),
      ).to.be.revertedWithCustomError(game, "NotYourTurn");
      await (await game.connect(A).sendClue(id, 2)).wait();
      const r = await decryptPublic([c.ghostHalf]);
      await (
        await game.settleGhostClue(
          id,
          r.abiEncodedClearValues,
          r.decryptionProof,
        )
      ).wait();
      const after = await game.getChallenge(id, 0);
      expect(after.clueB).to.eq((g >> 2) + 1);
      expect((await game.getRoom(id)).phase).to.eq(Phase.Choosing);
    }
  });

  it("plays a full Ghost match with a deducing human", async function () {
    await (await game.connect(A).createGhostRoom()).wait();
    const id = await game.roomCount();
    for (let idx = 0; idx < 3; idx++) {
      const { a, c } = await masks(id, idx);
      await (await game.connect(A).sendClue(id, 1)).wait();
      const r = await decryptPublic([c.ghostHalf]);
      await (
        await game.settleGhostClue(
          id,
          r.abiEncodedClearValues,
          r.decryptionProof,
        )
      ).wait();
      const half = Number((await game.getChallenge(id, idx)).clueB) - 1;
      // human strategy: lower column of the half first, then the other
      const cols = [2 * half, 2 * half + 1];
      await (await lock(A, id, ownFreq(a, cols[0]))).wait();
      expect((await game.getRoom(id)).phase).to.eq(Phase.Resolving);
      await settleAttempt(id, idx);
      if ((await game.getRoom(id)).phase === BigInt(Phase.Choosing)) {
        await (await lock(A, id, ownFreq(a, cols[1]))).wait();
      }
      await settleChallenge(id);
      const done = await game.getChallenge(id, idx);
      expect(done.points).to.be.greaterThanOrEqual(1); // within a half, two tries always connect
      expect(Number(done.clearSelB[0])).to.eq(
        ghostPick(Number(done.clearMaskA), Number(done.clearMaskB)),
      );
    }
    const room = await game.getRoom(id);
    expect(room.phase).to.eq(Phase.Finished);
    expect(room.rating).to.be.greaterThanOrEqual(3);
  });

  // settlement security ------------------------------------------------------------------
  it("settle rejects an invalid proof, a swapped handle, wrong cleartexts and a double settlement", async function () {
    const id = await newPairRoom();
    const { a, b } = await masks(id, 0);
    const f = ownFreq(a, shared(a, b)[0]);
    await clues(id);
    await (await lock(A, id, f)).wait();
    await (await lock(B, id, f)).wait();
    const c = await game.getChallenge(id, 0);
    const good = await decryptPublic([c.success[0]]);

    // invalid proof: flip a byte in the signature area
    const p = ethers.getBytes(good.decryptionProof);
    p[p.length - 5] ^= 0xff;
    await expect(
      game.settleAttempt(id, good.abiEncodedClearValues, ethers.hexlify(p)),
    ).to.be.reverted;

    // wrong cleartext (claims the opposite result) with the real proof
    const real = BigInt(good.abiEncodedClearValues);
    const wrong = ethers.AbiCoder.defaultAbiCoder().encode(
      ["uint256"],
      [1n - real],
    );
    await expect(game.settleAttempt(id, wrong, good.decryptionProof)).to.be
      .reverted;

    // swapped handle: a valid proof for a different public handle (another room's success flag)
    const id2 = await newPairRoom(
      C.address === B.address ? D.address : B.address,
    );
    const m2 = await masks(id2, 0);
    const f2 = ownFreq(m2.a, shared(m2.a, m2.b)[0]);
    await clues(id2);
    await (await lock(A, id2, f2)).wait();
    await (await lock(B, id2, (f2 + 2) % 8)).wait();
    const c2 = await game.getChallenge(id2, 0);
    const other = await decryptPublic([c2.success[0]]);
    await expect(
      game.settleAttempt(
        id,
        other.abiEncodedClearValues,
        other.decryptionProof,
      ),
    ).to.be.reverted;

    // good settlement, then a replay of the same proof is rejected
    await (
      await game.settleAttempt(
        id,
        good.abiEncodedClearValues,
        good.decryptionProof,
      )
    ).wait();
    await expect(
      game.settleAttempt(id, good.abiEncodedClearValues, good.decryptionProof),
    ).to.be.revertedWithCustomError(game, "WrongPhase");
  });

  it("settleChallenge rejects a reordered transcript, a replay across rooms and a double settlement", async function () {
    const id = await newPairRoom();
    const { a, b } = await masks(id, 0);
    const f = ownFreq(a, shared(a, b)[0]);
    await clues(id);
    await (await lock(A, id, f)).wait();
    await (await lock(B, id, f)).wait();
    await settleAttempt(id, 0);
    const handles = [...(await game.revealHandles(id))];
    expect(handles.length).to.eq(4);

    // reordered transcript: proof computed for a different order
    const swapped = [handles[1], handles[0], handles[2], handles[3]];
    const bad = await decryptPublic(swapped);
    await expect(
      game.settleChallenge(id, bad.abiEncodedClearValues, bad.decryptionProof),
    ).to.be.reverted;

    // wrong length
    const short = await decryptPublic(handles.slice(0, 3));
    await expect(
      game.settleChallenge(
        id,
        short.abiEncodedClearValues,
        short.decryptionProof,
      ),
    ).to.be.revertedWithCustomError(game, "BadCleartexts");

    const good = await decryptPublic(handles);

    // replay across rooms: settle a second room in Revealing with the first room's transcript
    const id2 = await newPairRoom();
    const m2 = await masks(id2, 0);
    const f2 = ownFreq(m2.a, shared(m2.a, m2.b)[0]);
    await clues(id2);
    await (await lock(A, id2, f2)).wait();
    await (await lock(B, id2, f2)).wait();
    await settleAttempt(id2, 0);
    await expect(
      game.settleChallenge(
        id2,
        good.abiEncodedClearValues,
        good.decryptionProof,
      ),
    ).to.be.reverted;

    await (
      await game.settleChallenge(
        id,
        good.abiEncodedClearValues,
        good.decryptionProof,
      )
    ).wait();
    // the room moved on to challenge 2; the old transcript no longer matches the expected handles
    await expect(
      game.settleChallenge(
        id,
        good.abiEncodedClearValues,
        good.decryptionProof,
      ),
    ).to.be.revertedWithCustomError(game, "WrongPhase");
  });

  // state machine --------------------------------------------------------------------------
  it("rejects identical addresses, uninvited wallets, double joins and cancelled rooms", async function () {
    await expect(
      game.connect(A).createRoom(A.address),
    ).to.be.revertedWithCustomError(game, "SameAddress");
    await (await game.connect(A).createRoom(B.address)).wait();
    const id = await game.roomCount();
    await expect(game.connect(A).joinRoom(id)).to.be.revertedWithCustomError(
      game,
      "SameAddress",
    );
    await expect(game.connect(C).joinRoom(id)).to.be.revertedWithCustomError(
      game,
      "NotInvited",
    );
    await (await game.connect(B).joinRoom(id)).wait();
    await expect(game.connect(B).joinRoom(id)).to.be.revertedWithCustomError(
      game,
      "WrongPhase",
    );
    await expect(game.joinRoom(999)).to.be.revertedWithCustomError(
      game,
      "NoSuchRoom",
    );

    // open seat: first other wallet takes it
    await (await game.connect(A).createRoom(ethers.ZeroAddress)).wait();
    const open = await game.roomCount();
    await (await game.connect(D).joinRoom(open)).wait();
    expect((await game.getRoom(open)).playerB).to.eq(D.address);

    // cancel
    await (await game.connect(A).createRoom(ethers.ZeroAddress)).wait();
    const cx = await game.roomCount();
    await expect(game.connect(B).cancelRoom(cx)).to.be.revertedWithCustomError(
      game,
      "NotYourRoom",
    );
    await (await game.connect(A).cancelRoom(cx)).wait();
    await expect(game.connect(B).joinRoom(cx)).to.be.revertedWithCustomError(
      game,
      "WrongPhase",
    );
  });

  it("rejects wrong wallet, repeated actions, wrong order and the wrong phase", async function () {
    const id = await newPairRoom();
    await expect(game.connect(B).sendClue(id, 1)).to.be.revertedWithCustomError(
      game,
      "NotYourTurn",
    );
    await expect(game.connect(C).sendClue(id, 1)).to.be.revertedWithCustomError(
      game,
      "NotYourRoom",
    );
    await expect(game.connect(A).sendClue(id, 3)).to.be.revertedWithCustomError(
      game,
      "BadClue",
    );
    await expect(game.connect(A).sendClue(id, 0)).to.be.revertedWithCustomError(
      game,
      "BadClue",
    );
    await expect(lock(A, id, 1)).to.be.revertedWithCustomError(
      game,
      "WrongPhase",
    );
    await (await game.connect(A).sendClue(id, 1)).wait();
    await expect(game.connect(A).sendClue(id, 2)).to.be.revertedWithCustomError(
      game,
      "AlreadyDone",
    );
    await (await game.connect(B).sendClue(id, 2)).wait();
    await expect(game.connect(B).sendClue(id, 2)).to.be.revertedWithCustomError(
      game,
      "WrongPhase",
    );
    await expect(lock(C, id, 1)).to.be.revertedWithCustomError(
      game,
      "NotYourRoom",
    );
    await (await lock(A, id, 1)).wait();
    await expect(lock(A, id, 2)).to.be.revertedWithCustomError(
      game,
      "AlreadyDone",
    );
    await expect(
      game.settleAttempt(id, "0x", "0x"),
    ).to.be.revertedWithCustomError(game, "WrongPhase");
    await expect(
      game.settleChallenge(id, "0x", "0x"),
    ).to.be.revertedWithCustomError(game, "WrongPhase");
  });

  it("rejects a reused encrypted input", async function () {
    const id = await newPairRoom();
    await clues(id);
    const enc = await fhevm
      .createEncryptedInput(addr, A.address)
      .add8(3)
      .encrypt();
    await (
      await game.connect(A).lockChoice(id, enc.handles[0], enc.inputProof)
    ).wait();
    await (await lock(B, id, 3)).wait();
    await settleAttempt(id, 0).catch(() => undefined);
    if ((await game.getRoom(id)).phase === BigInt(Phase.Choosing)) {
      await expect(
        game.connect(A).lockChoice(id, enc.handles[0], enc.inputProof),
      ).to.be.revertedWithCustomError(game, "InputReused");
    } else {
      // first attempt connected; check reuse in another room instead
      const id2 = await newPairRoom();
      await clues(id2);
      await expect(
        game.connect(A).lockChoice(id2, enc.handles[0], enc.inputProof),
      ).to.be.revertedWithCustomError(game, "InputReused");
    }
  });

  it("an input encrypted for another wallet is rejected", async function () {
    const id = await newPairRoom();
    await clues(id);
    const enc = await fhevm
      .createEncryptedInput(addr, B.address)
      .add8(3)
      .encrypt();
    await expect(game.connect(A).lockChoice(id, enc.handles[0], enc.inputProof))
      .to.be.reverted;
  });

  // expiry ---------------------------------------------------------------------------------
  it("rejects late moves; anyone may expire after the deadline without disclosing anything", async function () {
    const id = await newPairRoom();
    await expect(game.connect(C).expireRoom(id)).to.be.revertedWithCustomError(
      game,
      "NotExpired",
    );
    await (await game.connect(A).sendClue(id, 1)).wait();
    await time.increase(10 * 60 + 1);
    await expect(game.connect(B).sendClue(id, 1)).to.be.revertedWithCustomError(
      game,
      "TooLate",
    );
    await (await game.connect(C).expireRoom(id)).wait();
    const r = await game.getRoom(id);
    expect(r.phase).to.eq(Phase.Expired);
    expect(r.forfeitMask).to.eq(2); // B was due
    expect(await game.abandonedRooms()).to.eq(1n);
    const c = await game.getChallenge(id, 0);
    await expect(fhevm.publicDecrypt([c.maskA])).to.be.rejected;
    await expect(game.connect(C).expireRoom(id)).to.be.revertedWithCustomError(
      game,
      "WrongPhase",
    );
  });

  it("choosing-phase expiry records who was late; Resolving and Revealing never expire", async function () {
    const id = await newPairRoom();
    await clues(id);
    await (await lock(B, id, 0)).wait();
    await time.increase(601);
    await expect(lock(A, id, 0)).to.be.revertedWithCustomError(game, "TooLate");
    await (await game.expireRoom(id)).wait();
    expect((await game.getRoom(id)).forfeitMask).to.eq(1);

    const id2 = await newPairRoom();
    await clues(id2);
    await (await lock(A, id2, 0)).wait();
    await (await lock(B, id2, 0)).wait();
    await time.increase(3600);
    await expect(game.expireRoom(id2)).to.be.revertedWithCustomError(
      game,
      "WrongPhase",
    );
    await settleAttempt(id2, 0); // still settles long after
  });

  it("an unjoined room expires after the join window and is not counted as abandoned", async function () {
    await (await game.connect(A).createRoom(B.address)).wait();
    const id = await game.roomCount();
    await time.increase(24 * 3600 + 1);
    await expect(game.connect(B).joinRoom(id)).to.be.revertedWithCustomError(
      game,
      "TooLate",
    );
    await (await game.expireRoom(id)).wait();
    expect(await game.abandonedRooms()).to.eq(0n);
  });

  it("the Ghost clue disclosure step cannot be expired", async function () {
    await (await game.connect(A).createGhostRoom()).wait();
    const id = await game.roomCount();
    await (await game.connect(A).sendClue(id, 1)).wait();
    await time.increase(3600);
    await expect(game.expireRoom(id)).to.be.revertedWithCustomError(
      game,
      "WrongPhase",
    );
  });

  it("gas report for the main paths", async function () {
    const g = async (
      p: Promise<{ wait: () => Promise<{ gasUsed: bigint } | null> }>,
    ) => (await (await p).wait())!.gasUsed;
    await (await game.connect(A).createRoom(B.address)).wait();
    const id = await game.roomCount();
    const join = await g(game.connect(B).joinRoom(id));
    const ghost = await g(game.connect(A).createGhostRoom());
    const clue = await g(game.connect(A).sendClue(id, 1));
    await (await game.connect(B).sendClue(id, 1)).wait();
    const l1 = await g(lock(A, id, 1));
    const l2 = await g(lock(B, id, 1));
    console.log(
      `      gas: join+draw ${join}, ghost room+draw ${ghost}, clue ${clue}, lock ${l1}, lock+seal ${l2}`,
    );
  });
});
