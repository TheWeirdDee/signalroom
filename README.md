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

## Status (updated 14 December 2026)

| Item | State |
| --- | --- |
| Contract on Sepolia, source verified | Done |
| Unit tests (20) | Pass |
| Live gates 2-6 on real Sepolia | Pass (see `evidence/gate-log-*.json`) |
| Completed pair round on Sepolia | Done (room 2, 5/6) |
| Completed Ghost round on Sepolia | Done (room 5, 3/6) |
| Independent checker on rooms 2 and 5 | Pass |
| Website deployed | Done |
| Demo-wallet drip | Availability is checked before wallet creation. Requires a funded server key and shared Redis storage; see setup below. |
| Live rounds from the website | Done (room 13: invite link, two players; room 14: pass-and-play on a phone) |
| Independent checker on the live round | Pass (room 14, `evidence/check-room14.txt`) |
| Every screen on phone and desktop | Screenshots in `screenshots/` |
| Five first-time pairs timed | Not done |
| 3-minute video | **Not recorded** |
| X thread | Drafted below, not posted |

Demo funding is server-side only. Durable Redis quotas, recipient reservations, a global sender lease, and a daily budget protect the funding pool across serverless instances. Funding is disabled if configuration or storage is unavailable. The status endpoint is `/api/drip` (GET); it exposes no key material. The funding wallet is `0xd5946Da1ba90593E46ca28d76D3c689A85e5Db6a`.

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
| The shared column | Not directly disclosed; inference is possible | Implied by both sets when the challenge ends |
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

## X thread (ready to publish; not yet posted)

1. Signal Room: you see four secret signals. Your partner sees four others. Exactly one frequency works for both. Exchange one clue each, lock your choices, and see if you connect. https://signalroom-game.vercel.app
2. The dealer is an encrypted contract on Sepolia using Zama FHE. Hands are generated under encryption, and each wallet can privately read its own hand. Both picks are encrypted before submission.
3. Why confidentiality matters: public hands would give the players the answer. During a challenge the contract opens the connection result; hands and choices become public only when the challenge ends. Ghost also reveals its half-clue.
4. No stakes, token, prize, or claim against off-screen collusion. This is cooperative play. Ghost is a training bot; pass-and-play provides a screen curtain, while two devices separate the wallets.
5. You can inspect a completed 5/6 match and recompute its score. Receipts authenticate decryption under Zama's KMS trust model; they do not independently prove the quality of randomness. https://signalroom-game.vercel.app/receipt?room=2
6. Play with a friend, train against Ghost, or use the wallet-free worked example. Source, tests, and an independent Sepolia checker: https://github.com/TheWeirdDee/signalroom

## Development and deployment

Use Node 24 or newer. Install with `npm ci` inside `contracts`, `web`, `checker`, and `e2e`.

- Copy `.env.example` to `.env` for contract/checker tooling. Put the frontend's server settings in `web/.env.local` using `web/.env.example`. Keep both secret files untracked.
- Start the website: `cd web`, then `npm run dev`. Production: `npm run build`, then `npm start`.
- Run frontend regressions: `cd web && npm test`; typecheck: `npm run typecheck`.
- Run contract checks: `cd contracts && npm test && npm run lint`.
- Browser smoke tests: start the website, then `cd e2e && npm test`. Override `BASE_URL` to test a preview. These tests do not spend gas.
- On a new Vercel project, set the root directory to `web`. On this project the CLI is linked from `web` itself. Run `vercel --prod` from there after checks pass.
- `/api/health` reports a content-derived build release, chain and contract. Compare it after deployment to detect stale source. It never returns credentials.

### Demo funding

Production needs `DRIP_PRIVATE_KEY`, `UPSTASH_REDIS_REST_URL`, and `UPSTASH_REDIS_REST_TOKEN`. A Vercel Upstash Redis integration can supply these storage settings; aliases `KV_REST_API_URL` and `KV_REST_API_TOKEN` are also supported. Use a free plan with automatic upgrades and eviction disabled. Keep the drip key separate from the deployer, and fund it with Sepolia test ETH only.

Requests are reserved atomically before sending: ten per connection per hour, one reservation per recipient, and a default global daily budget of 0.12 test ETH. Failed reservations can consume quota deliberately. Configure `DRIP_DAILY_BUDGET_ETH` to adjust the budget. A confirmed funding receipt is required before the sender lease is released normally; ambiguous broadcasts are never blindly retried. Pending sender nonces block another send.

Do not expose the server directly behind an untrusted IP-forwarding proxy. On Vercel, use its ingress identity headers. The daily budget limits damage even when address or IP identities change. This is not Sybil resistance.

If funding is disabled or exhausted, players can use their own funded Sepolia wallets. An existing demo wallet with insufficient gas must be topped up directly or reset; the faucet does not repeatedly refill it. Closing a tab loses its demo keys, so use an injected wallet for resumable play across sessions.

### Contract release

The default deploy target is `SignalRoom`; `Probe` must be selected explicitly if needed.

1. Set `DEPLOYER_PRIVATE_KEY` and `SEPOLIA_RPC_URL` in the root `.env`.
2. Run `cd contracts && npm run deploy:sepolia`.
3. Record the emitted address, deployment transaction and block.
4. Run `npm run verify:sepolia -- <address>` with `ETHERSCAN_API_KEY` configured.
5. Set `NEXT_PUBLIC_CONTRACT` and `NEXT_PUBLIC_DEPLOY_BLOCK` before rebuilding the website. Set the checker contract argument and `DEPLOY_BLOCK` for a different deployment.
6. Run `npm run check:deployment` with `GAME_ADDRESS` set to the new address to compare runtime bytecode exactly.
7. Play a full test round, then `cd checker && npm run check -- <roomId> <address>`. The default is strict: all three challenges must be revealed and the match finished. `--partial` checks only available settled challenges and explicitly does not certify a full round.

The lint policy enforces recommended security rules and formatting. Gas-indexing suggestions are disabled to preserve the deployed event ABI; exhaustive NatSpec tagging is not required by the lint policy. Contract functions retain their narrative rule and trust documentation.

## Three-minute demo recording script

This is a recording plan, not evidence of a completed video. Use the actual deployed release, authentic screen capture, and the presenter's own voice. Do not fabricate player footage or transaction confirmations.

| Time | Show | Presenter script / purpose |
| --- | --- | --- |
| 0:00?0:20 | Presenter and two private terminals | ?You each hold four signals. Only one works for both. Can you find it with one clue each?? |
| 0:20?0:40 | Worked example, then real room creation | Explain rows, halves, two attempts, and 2/1/0 scoring. Clearly label the practice example. |
| 0:40?1:15 | Two separate browsers/devices in a real Sepolia room | Reveal each player's own hand privately; show the denied cross-player read. Explain that the contract deals under encryption. |
| 1:15?1:50 | Public clues, encrypted locks, successful connection | Show the encryption/signing/confirmation steps. If cutting waits, label the edit; do not imply instant settlement. |
| 1:50?2:20 | Finished receipt and independent checker | Show the transaction links and score recomputation. Explain that KMS proofs authenticate decryption, not an independent randomness audit. |
| 2:20?2:40 | Ghost training, pass-and-play, reconnect controls | Explain training and device privacy limits. Mention no stake, token, or prize. |
| 2:40?3:00 | Presenter, live URL and repository | ?On a public chain the answer would be visible. Here the chain can act as the dealer without showing either hand. Play Signal Room.? |

Upload the finished video, replace this status with its URL, then publish the thread above and add its URL. Neither publication is complete until a real public link exists.

## First-time playtest protocol

Invite five independent pairs. Record consented anonymous observations: time to understand clues, time to first connection, full-match completion, errors requiring help, whether they request a rematch, and one confusing moment. Distinguish chain waiting time from decision time. Do not count automated browser runs as human playtests. The current stronger strategy guarantees connection within two attempts; Ghost is explicitly training, not a claim of deep competitive difficulty. Future difficulty variants need new contract design, balance review and deployment.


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

## Dependency audit scope

The December 14 remediation updates vulnerable WebSocket, temporary-file, serialization, and integer-library dependencies through compatible overrides. No high/critical advisories remained in the contracts tooling audit after those patches. Low/moderate transitive advisories remain in the Hardhat 2 / ethers 5 / coverage/type-generation ecosystem; some have no compatible upstream fix. Do not use `npm audit fix --force`: its proposed major migrations/downgrades break this Zama toolchain. Treat these as tracked developer-tool limitations, not evidence of an exploitable deployed Solidity contract. The frontend dependency installation audit reported zero vulnerabilities. Re-run audits before release because advisory databases change.
