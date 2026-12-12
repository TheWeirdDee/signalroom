This project is not audited, endorsed or operated by Zama. Use at your own risk.

# Signal Room

A cooperative two-player puzzle on Sepolia. Each operator sees four secret frequencies; exactly one is active for both. One clue each, then both lock a frequency in secret. Three challenges, two attempts each, a synchronization rating out of 6.

- **Play:** https://signalroom-game.vercel.app
- **Contract:** `0x927639f34D95505678c3426E5D6c2dAfBEe156B3`
- **Chain:** Sepolia, chain ID 11155111
- **Sample completed round:** https://signalroom-game.vercel.app/receipt?room=2 (5/6)
- **Ghost round:** https://signalroom-game.vercel.app/receipt?room=5 (3/6)
- **Source and independent checker:** https://github.com/TheWeirdDee/signalroom

No token, stake, fee, prize or point of value. Players need Sepolia test ETH for gas only.

## Status (11 December 2026)

| Item | State |
| --- | --- |
| Contract on Sepolia, source verified | Done |
| Unit tests (20) | Pass |
| Live gates 2-6 on real Sepolia | Pass (see `evidence/gate-log-*.json`) |
| Completed pair round on Sepolia | Done (room 2, 5/6) |
| Completed Ghost round on Sepolia | Done (room 5, 3/6) |
| Independent checker on rooms 2 and 5 | Pass |
| Website deployed | Done |
| Demo-wallet drip | Funded and working: about 0.01 Sepolia ETH per new demo wallet |
| Live rounds from the website | Done (room 13: invite link, two players; room 14: pass-and-play on a phone) |
| Independent checker on the live round | Pass (room 14, `evidence/check-room14.txt`) |
| Every screen on phone and desktop | Screenshots in `screenshots/` |
| Five first-time pairs timed | Not done |
| 3-minute video | **Not recorded** |
| X thread | Drafted below, not posted |

The drip wallet holds Sepolia ETH, so pass-and-play and the invite-link demo path work. Two sends from the same key used to race for a nonce when both players asked at once; the route now queues them and waits until the node counts a send before the next one. Drip wallet: `0xd5946Da1ba90593E46ca28d76D3c689A85e5Db6a`.

Game traffic uses the publicnode Sepolia RPC. Event reads (the receipt page and the checker) go to the Tenderly gateway, because publicnode now answers `eth_getLogs` for the deployment block with "pruned history unavailable". If you fork this, do not use a pruning node to read the room's events.

## Two-wallet steps

1. Both people open https://signalroom-game.vercel.app.
2. Operator A: **Play with a friend**, choose **Use my own wallet** (Sepolia), create the room, copy the invite link.
3. Operator B: open the link, connect a different funded Sepolia wallet, and join as Operator B.
4. Exchange the two clues, open your private terminal, pick a frequency, and lock it. Repeat for three challenges.
5. Open the match receipt and **Check this round** to recompute the score from the public transcript.

Pass and play makes two labelled demo wallets in the browser. It needs the drip. The curtain protects against glances only; both keys live in the same tab.

## Who can read what

| Value | Who can read it | When it becomes public |
| --- | --- | --- |
| Operator A's four signals | Operator A's wallet only | When the challenge ends |
| Operator B's four signals | Operator B's wallet only (nobody for Ghost) | When the challenge ends |
| The shared column | Nobody (computed under encryption) | Implied by both sets when the challenge ends |
| Each locked choice | The player who made it | When the challenge ends |
| Connected or not | Everyone, with a KMS proof | Right after both lock |
| Clues, wallets, timing, phase | Everyone | Immediately |

During a challenge the only value published is the connection result. A failed first attempt does not say whose choice was wrong, and both choices stay sealed.

## Trust assumptions and limits

- Decryptions are authenticated by signatures from Zama's key management network and checked onchain with `FHE.checkSignatures`. They do not prove the quality of the randomness, and nothing proves what the players said aloud.
- No anti-collusion or Sybil claim. Wallets, timing, room membership and phase are public. The clue rule is a rule of the game, not something the contract can police.
- Completed gameplay values are permanently public on Sepolia.
- An unfinished room can be closed by anyone after the mover's 10 minutes (24 hours for an invite to be accepted). Closing opens no secret. Once disclosure starts, settlement can be retried by anyone, forever.
- The spec allowed a second shared frequency by chance. This build forces exactly one shared frequency in every deal so the clue mechanic always has one answer. `balance/` measures the effect.

## Install and test

Node 24 and npm 11 were used.

```bash
# contracts
cd contracts && npm install && npm test

# website
cd web && npm install && npm run build

# independent read-only checker (reads Sepolia directly; no website)
cd checker && npm install && npx tsx src/check.ts 2
```

Pinned versions: Solidity 0.8.27 (cancun, viaIR), `@fhevm/solidity` 0.11.1, Hardhat 2.28.6, `@zama-fhe/sdk` 3.9.2 (`web()` and `node()` transports), Next.js 16.5.1, React 19.3.1, viem 2.58.10. `@zama-fhe/sdk` 3.9.2 is the current npm `latest`; `@fhevm/solidity` 0.11.1 is the version the official Hardhat template pins.

### Test output (11 December 2026)

```
20 passing (12s)

shared column histogram over 40 draws [-,1,2,3,4]: 0 12 10 10 8
every drawn challenge shares exactly one frequency (40 draws, uniform column)
each operator can read only their own mask
plays a full pair match: 2 + 1 + 0 = 3 / 6
a perfect match rates 6 / 6
failed first attempt keeps both choices sealed until the challenge ends
a frequency the player does not hold is rejected as a failed attempt, even if both pick it
inputs are masked to three bits (value 8 + f behaves as f)
Ghost picks the lowest shared frequency and its clue tells the truthful half
plays a full Ghost match with a deducing human
settle rejects an invalid proof, a swapped handle, wrong cleartexts and a double settlement
settleChallenge rejects a reordered transcript, a replay across rooms and a double settlement
rejects identical addresses, uninvited wallets, double joins and cancelled rooms
rejects wrong wallet, repeated actions, wrong order and the wrong phase
rejects a reused encrypted input
an input encrypted for another wallet is rejected
rejects late moves; anyone may expire after the deadline without disclosing anything
choosing-phase expiry records who was late; Resolving and Revealing never expire
an unjoined room expires after the join window and is not counted as abandoned
the Ghost clue disclosure step cannot be expired
```

Balance check (`balance/`): with exactly one shared frequency, a careless pair connects within two attempts 12.5% of the time and averages 0.56/6; a pair using the clues well connects 75-100% of the time and averages 3.75-4.5/6.

### Measured Sepolia latency

From a completed live round (`evidence/live-pair-room2.json`, `evidence/gate-log-*.json`):

| Step | Time |
| --- | --- |
| Draw two masks (transaction) | ~12-13 s |
| User decryption (private read) | 2.6-3.4 s |
| Encrypt a choice on device | 5-8 s |
| Lock choice (transaction) | 4.6-30 s (one outlier) |
| Public decryption with proof | 2.8-5.1 s |
| Settle attempt (transaction) | 8.6-9.2 s |
| Settle challenge and draw next | 8.7-8.9 s |
| Denied read (other wallet) | fails in ~0.1 s |

Settlement of a challenge costs about 0.85-2.0M gas; a draw plus join costs about 1.3M.

## Independent checker

`checker/src/check.ts` reads Sepolia directly, asks the Zama network to re-decrypt every handle the contract opened, compares the values with what the contract stored, and recomputes shared frequencies, attempts, points and the rating from the rules. It also checks that the opened handles are the ones emitted at the draw, in the contract's fixed order.

```
cd checker && npx tsx src/check.ts 2    # ALL CHECKS PASSED
cd checker && npx tsx src/check.ts 5    # ALL CHECKS PASSED (Ghost)
cd checker && npx tsx src/check.ts 14   # ALL CHECKS PASSED (live pass-and-play round)
```

The checker reads events from the Tenderly gateway, because publicnode has pruned old logs.

## Screenshots

- `screenshots/phone/` and `screenshots/desktop/`: every read-only screen at iPhone and desktop size (landing, how, new friend, new Ghost, pass, finished room, both receipts, error).
- `screenshots/live-phone/`: one full pass-and-play match on a phone, step by step (funding, handoff, curtain, terminal, clue, lock, result, receipt, re-check).
- `screenshots/live-desktop/`: a full two-player round through an invite link on desktop (both terminals, denied read, failed private read and recovery, refresh mid-round, receipt).

## Section 12 access checks

| Gate | Result |
| --- | --- |
| 1. Funded deployer and separate drip wallet | Deployer `0xbC603F950eE72CF6C507b80f5083255eab388497` holds ~0.0499 Sepolia ETH. The drip wallet `0xd5946Da1ba90593E46ca28d76D3c689A85e5Db6a` is funded and sent gas to both demo wallets of a live round. |
| 2. `FHE.randEuint8(16)` + user decryption from a browser origin | Pass. Draw 13.5 s; read 3.4 s. |
| 3. Public decryption + `checkSignatures` | Pass. Open tx 8.6 s, public decrypt 3.0 s, verify tx 8.7 s. Invalid proof rejected. |
| 4. Denied read | Pass. Second wallet refused with `NotEntitledError`; transcript kept. |
| 5. SDK, headers and wallet signing from deployed origin and phone | Pass. COOP/COEP headers present; a private read, an encrypted lock, a public decryption and a settle all ran from the deployed origin. Phone layout checked. |
| 6. Column-forcing draw | Pass. Three real draws, each operator read only its own mask, cross reads denied 2/2, always at least one shared column. |

## Names and conflicts (nothing bought or registered)

- The name contains no "Zama".
- `signalroom.vercel.app` is a different, unrelated product (a browser-only strategy research lab).
- `signal-room.vercel.app` is a different "SignalRoom" app.
- GitHub has unrelated `SignalRoom` repositories, for example `tejasgoel140508/SignalRoom` and `console-x1/SignalRoom`.
- npm has an unrelated `signal-room-distant3` package.
- The live site uses `signalroom-game.vercel.app` because the two shorter names are taken.

## Known failures and not done

- The 3-minute video is not recorded. It must be a real person on camera with their own voice. Divine presents. No AI voice or avatar.
- Five first-time pairs have not been timed.
- The X thread below is a draft, not posted.
- The independent checker covers the rules and the transcript; it does not verify randomness quality or anything said aloud.

## X thread (draft, measured numbers only)

1. "You see four signals. Your partner sees four different ones. Exactly one thing works for both. You get one clue each."
2. "Neither screen can compute the answer. The contract dealt the signals on Sepolia and nobody, including us, could read them."
3. "Here is what it allowed, and how to check the result yourself." Link the receipt and the source.
4. "Play it with a friend." Link the game and the repository.

## Repository layout

```
contracts/  SignalRoom.sol, Hardhat tests, deploy script
web/        Next.js app (app router), Zama browser SDK, drip API
checker/    independent read-only checker and gate scripts
balance/    full enumeration and strategy balance tests
e2e/        Playwright drivers and screen capture
evidence/   real Sepolia gate log, live round transcript, checker output
internal/   source brief (gitignored)
screenshots/ phone and desktop screens (gitignored)
```
