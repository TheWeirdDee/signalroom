# Signal Room

**This project is not audited, endorsed or operated by Zama. Use at your own risk.**

A cooperative two-player puzzle that only exists because the chain keeps its state encrypted. Each operator is dealt four secret frequencies; exactly one is live for both. One clue each, then both lock a frequency in secret. Three challenges, two attempts each, a synchronization rating out of 6.

## Quick links

| | |
| --- | --- |
| Play | https://signalroom-game.vercel.app |
| Contract | `0x927639f34D95505678c3426E5D6c2dAfBEe156B3` (Sepolia, chain ID 11155111) |
| Source + independent checker | https://github.com/TheWeirdDee/signalroom |
| Sample completed round | https://signalroom-game.vercel.app/receipt?room=2 (5/6) |
| Sample Ghost round | https://signalroom-game.vercel.app/receipt?room=5 (3/6) |

No token, stake, fee, prize or point of value. Players need Sepolia test ETH for gas only.

## Quickstart

- **Play with a friend** — two devices, a shared invite link. Operator A creates the room and sends the link; Operator B joins and the first challenge is drawn.
- **Pass and play** — two people, one phone. The page makes two labelled demo wallets and hands the device over after every move. The curtain protects against glances only; both keys live in the same tab.
- **Play the Ghost** — solo, against an onchain bot that plays Operator B with a public rule.

No wallet is needed for the demo paths: the site creates throwaway Sepolia wallets and covers their gas from a server-side drip. For a two-device game you can also use your own funded Sepolia wallet.

## The game

Eight frequencies sit in four columns, an upper and a lower in each. Each operator holds exactly one lit frequency per column.

1. A match is three challenges, each with freshly drawn signals.
2. Exactly one frequency is lit for both operators. In the other three columns they hold opposite rows.
3. Operator A may say only "upper row" or "lower row". Operator B may say only "left half" (columns 1–2) or "right half" (columns 3–4). Talking outside the game is allowed; the contract cannot see it.
4. Both secretly lock one of their own lit frequencies. The same one connects. A miss says nothing about whose pick was wrong, and both choices stay sealed for a second attempt with the same signals.
5. Scoring: 2 points for a first-try connection, 1 for a second, 0 otherwise. Rating out of 6.
6. When a challenge ends, its signals and choices are opened with a KMS proof so anyone can recheck the score.

**Ghost** is an onchain bot for solo play, always labelled as a bot. Its signals are dealt like anyone's and nobody can read them. Its public rule: pick the lowest-numbered frequency active for both, and truthfully name which half it is in.

## Why it must be encrypted

On a transparent chain this game cannot exist: if either set of signals were public, either player could compute the shared frequency and there would be no puzzle. There is no trusted human dealer — the contract deals the signals itself with encrypted randomness, and nobody, including the deployer, sees them.

### Who can read what

| Value | Who can read it | When it becomes public |
| --- | --- | --- |
| Operator A's four signals | Operator A's wallet only | When the challenge ends |
| Operator B's four signals | Operator B's wallet only (nobody for Ghost) | When the challenge ends |
| The shared column | Nobody (computed under encryption) | Implied by both sets when the challenge ends |
| Each locked choice | The player who made it | When the challenge ends |
| Connected or not | Everyone, with a KMS proof | Right after both lock |
| Clues, wallets, timing, phase | Everyone | Immediately |

During a challenge the only value published is the connection result. A failed first attempt does not say whose choice was wrong, and both choices stay sealed.

## Fairness and verifiability

- Signals are drawn onchain with `FHE.randEuint8`. Outcomes are recomputable from the public transcript.
- Decryptions are authenticated by signatures from Zama's key management network and checked onchain with `FHE.checkSignatures`.
- An independent, read-only checker re-reads the chain, re-decrypts every handle through the Zama network, and recomputes the score from the rules (see [Independent checker](#independent-checker)).

The KMS signatures authenticate decryptions under Zama's trust model. They do **not** prove the quality of the onchain randomness, and nothing proves what anyone said out loud.

## Architecture

| Path | Role |
| --- | --- |
| `contracts/` | `SignalRoom.sol` (one contract, many rooms, no admin/owner/fee). Hardhat + `@fhevm/solidity`. |
| `web/` | Next.js app (app router) with the Zama browser SDK. Encrypts choices on-device, reads private values with signed user decryption, relays public decryptions and proofs. `api/drip` funds demo wallets; `api/health` reports the build release. |
| `checker/` | Independent read-only TypeScript checker and the live Sepolia gate scripts. |
| `balance/` | Exhaustive deal enumeration and strategy balance tests (no dependencies). |
| `e2e/` | Playwright drivers, screen capture and a no-gas browser smoke suite. |

The contract has no admin, no owner, no upgrade path and no fee. Nobody can replace a drawn challenge or override a result.

## Install and run

Node 24 and npm 11 were used.

```bash
# contracts
cd contracts && npm install && npm test

# website
cd web && npm install && npm run build

# frontend regressions + typecheck
cd web && npm test && npm run typecheck

# independent checker (reads Sepolia directly; no website)
cd checker && npm install && npx tsx src/check.ts 2
```

Pinned versions: Solidity 0.8.27 (cancun, viaIR), `@fhevm/solidity` 0.11.1, Hardhat 2.28.6, `@zama-fhe/sdk` 3.9.2 (`web()` and `node()` transports), Next.js 16.5.1, React 19.3.1, viem 2.58.10.

## Testing

### Contract tests (20 passing)

```
20 passing (12s)

shared column histogram over 40 draws [-,1,2,3,4]: 0 12 10 10 8
every drawn challenge shares exactly one frequency (40 draws)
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

### Balance

`balance/balance.mjs` enumerates every deal of the shipped draw. With exactly one shared frequency, a careless pair connects within two attempts 12.5% of the time and averages 0.56/6; a pair using the clues well connects 75–100% of the time and averages 3.75–4.5/6. No strategy connects on the first attempt more than 50% (Operator A learns at most one bit), so a perfect 6/6 stays rare.

### Frontend and smoke tests

- `web/tests/` — Vitest unit tests for the settlement race, the funding faucet, wallet helpers and privacy guards.
- `e2e/smoke.cjs` — a read-only browser suite that spends no gas and asserts onboarding, funding fallback, and no console errors.

## Measured Sepolia latency

From a completed live round (`evidence/live-pair-room2.json`, `evidence/gate-log-*.json`):

| Step | Time |
| --- | --- |
| Draw two masks (transaction) | ~12–13 s |
| User decryption (private read) | 2.6–3.4 s |
| Encrypt a choice on device | 5–8 s |
| Lock choice (transaction) | 4.6–30 s (one outlier) |
| Public decryption with proof | 2.8–5.1 s |
| Settle attempt (transaction) | 8.6–9.2 s |
| Settle challenge and draw next | 8.7–8.9 s |
| Denied read (other wallet) | fails in ~0.1 s |

Settlement of a challenge costs about 0.85–2.0M gas; a draw plus join costs about 1.3M.

## Independent checker

`checker/src/check.ts` reads Sepolia directly, asks the Zama network to re-decrypt every handle the contract opened, compares the values with what the contract stored, and recomputes shared frequencies, attempts, points and the rating from the rules. It also checks that the opened handles are the ones emitted at the draw, in the contract's fixed order.

```
cd checker && npx tsx src/check.ts 2    # ALL CHECKS PASSED
cd checker && npx tsx src/check.ts 5    # ALL CHECKS PASSED (Ghost)
cd checker && npx tsx src/check.ts 14   # ALL CHECKS PASSED (live pass-and-play round)
```

The checker reads events from the Tenderly gateway because publicnode has pruned old logs (game traffic still uses publicnode).

## Deployment

### Contract release

1. Set `DEPLOYER_PRIVATE_KEY` and `SEPOLIA_RPC_URL` in the root `.env`.
2. `cd contracts && npm run deploy:sepolia`.
3. Record the emitted address, deployment transaction and block.
4. `npm run verify:sepolia -- <address>` with `ETHERSCAN_API_KEY` configured.
5. Set `NEXT_PUBLIC_CONTRACT` and `NEXT_PUBLIC_DEPLOY_BLOCK` before rebuilding the website.
6. `npm run check:deployment` with `GAME_ADDRESS` set to compare runtime bytecode exactly.
7. Play a full test round, then `cd checker && npm run check -- <roomId> <address>`.

The deploy script defaults to `SignalRoom`.

### Frontend

- Copy `.env.example` to `.env` for contract/checker tooling. Put server settings in `web/.env.local` from `web/.env.example`. **Both secret files are gitignored.**
- `cd web && npm run dev` for development; `npm run build && npm start` for production.
- On a new Vercel project set the root directory to `web`. `/api/health` reports a content-derived release, chain and contract; it never returns credentials.

### Demo funding

Production needs `DRIP_PRIVATE_KEY`, `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (aliases `KV_REST_API_URL` / `KV_REST_API_TOKEN` are supported). A Vercel Upstash Redis integration can supply the storage settings. Keep the drip key separate from the deployer, and fund it with Sepolia test ETH only.

Requests are reserved atomically before sending: ten per connection per hour, one reservation per recipient, and a default global daily budget of 0.12 test ETH (`DRIP_DAILY_BUDGET_ETH` to adjust). A confirmed funding receipt is required before the sender lease is released; ambiguous broadcasts are never blindly retried. The `/api/drip` GET status endpoint exposes no key material. This is not Sybil resistance. If funding is disabled or exhausted, players can use their own funded Sepolia wallets.

## Verification and acceptance

### Access checks (section 12)

| Gate | Result |
| --- | --- |
| 1. Funded deployer and separate drip wallet | Deployer `0xbC603F950eE72CF6C507b80f5083255eab388497` holds ~0.0499 Sepolia ETH. Drip wallet `0xd5946Da1ba90593E46ca28d76D3c689A85e5Db6a` funded and used by live rounds. |
| 2. `FHE.randEuint8(16)` + user decryption from a browser origin | Pass. Draw 13.5 s; read 3.4 s. |
| 3. Public decryption + `checkSignatures` | Pass. Open tx 8.6 s, public decrypt 3.0 s, verify tx 8.7 s. Invalid proof rejected. |
| 4. Denied read | Pass. Second wallet refused with `NotEntitledError`. |
| 5. SDK, headers and wallet signing from deployed origin and phone | Pass. COOP/COEP headers present; all steps ran from the deployed origin and on a phone. |
| 6. Column-forcing draw | Pass. Three real draws; cross reads denied 2/2; always at least one shared column. |

### Live rounds

| Room | Mode | Result |
| --- | --- | --- |
| 2 | Two players | 5/6 |
| 5 | Ghost | 3/6 |
| 13 | Two players (invite link) | Completed |
| 14 | Pass-and-play (phone) | 0/6, checked |
| 17 | Ghost (automated) | 5/6 |
| 18 | Two players (automated) | Unfinished; stopped during challenge one |
| 19 | Pass-and-play (automated) | 4/6 |
| 21 | Ghost (fresh, clean browser) | 3/6 |

Automated acceptance transcripts are in `evidence/acceptance-*.txt`; checker output in `evidence/check-room*.txt`.

### Screenshots

Screenshots are captured during local runs and are not committed (the `screenshots/` folder is gitignored). The checked-in evidence is the text transcripts under `evidence/`:</p>

- `evidence/acceptance-*.txt`: live acceptance runs (friend, Ghost, pass-and-play).
- `evidence/check-room*.txt`: independent checker output for verified rooms.
- `evidence/live-pair-room2.json`: measured per-step latency for a full two-player match.

## Security and trust

### Trust assumptions

- Decryptions are authenticated by Zama's key management network and checked onchain with `FHE.checkSignatures`. They do not prove randomness quality, and nothing proves what players said aloud.
- No anti-collusion or Sybil claim. Wallets, timing, room membership and phase are public. The clue rule is a rule of the game, not something the contract can police.
- Completed gameplay values are permanently public on Sepolia.
- An unfinished room can be closed by anyone after the mover's 10 minutes (24 hours for an invite to be accepted). Closing opens no secret. Once disclosure starts, settlement can be retried by anyone, forever.

### Secrets

All keys are gitignored (`.env`, `web/.env.local`) and are not tracked or committed. The repo contains no private keys. The drip key is used only from the server environment.

### Dependency audit

The December 14 remediation updates vulnerable WebSocket, temporary-file, serialization and integer-library dependencies through compatible overrides. No high/critical advisories remained in the contracts tooling audit. Low/moderate transitive advisories remain in the Hardhat 2 / ethers 5 ecosystem; some have no compatible upstream fix. Do not use `npm audit fix --force`: its proposed migrations break this Zama toolchain. The frontend audit reported zero vulnerabilities. Re-run audits before release.

## Project status

| Item | State |
| --- | --- |
| Contract on Sepolia, source verified | Done |
| Unit tests (20) | Pass |
| Frontend unit tests | Pass |
| Live gates 2–6 on real Sepolia | Pass |
| Independent checker (rooms 2, 5, 14) | Pass |
| Website deployed | Done |
| Demo-wallet drip (Redis-backed quotas, budget) | Done |
| Live rounds from the website | Done (rooms 13, 14, 17, 18, 19) |
| Every screen on phone and desktop | Screenshots in `screenshots/` |
| Five first-time pairs timed | **Not done** (see [Release test](#release-test)) |
| 3-minute video | **Not recorded** |
| X thread | Drafted below, not posted |

## Release test

The first minute of a stranger's first round is a release test. Time five independent pairs from opening an invite. Record, per pair, in seconds:

- By 10 s: can each player say how to win?
- By 30 s: has each player made a decision?
- By 60 s: can each name something specific they enjoyed, and do they want the reveal?

Also log separately: cold wallet setup time, the first private read, and full settlement time. The bar is that at least four of five pairs name a specific enjoyable decision unprompted, and that chain waiting does not dominate decision time. **This has not yet been run; the rows above are empty until real players are observed.** Automated browser runs (rooms 17–19) are not a substitute.

## Known limitations

- The independent checker covers the rules and the transcript; it does not verify randomness quality or anything said aloud.
- Pass-and-play keeps both demo wallets in one browser tab; its curtain protects against glances only.
- The spec allowed a second shared frequency by chance; this build forces exactly one shared frequency per deal so the clue mechanic always has one answer.

## X thread (ready to publish; not yet posted)

1. Signal Room: you see four secret signals. Your partner sees four others. Exactly one frequency works for both. Exchange one clue each, lock your choices, and see if you connect. https://signalroom-game.vercel.app
2. The dealer is an encrypted contract on Sepolia using Zama FHE. Hands are generated under encryption, and each wallet can privately read its own hand. Both picks are encrypted before submission.
3. Why confidentiality matters: public hands would give the players the answer. During a challenge the contract opens only the connection result; hands and choices become public only when the challenge ends.
4. No stakes, token, prize, or claim against off-screen collusion. This is cooperative play. Ghost is a training bot; pass-and-play provides a screen curtain, while two devices separate the wallets.
5. Inspect a completed 5/6 match and recompute its score. Receipts authenticate decryption under Zama's KMS trust model; they do not independently prove the quality of randomness. https://signalroom-game.vercel.app/receipt?room=2
6. Play with a friend, train against Ghost, or use the wallet-free worked example. Source, tests, and an independent Sepolia checker: https://github.com/TheWeirdDee/signalroom

## Three-minute demo recording script

A recording plan, not evidence of a completed video. Use the deployed release, authentic screen capture, and the presenter's own voice.

| Time | Show | Purpose |
| --- | --- | --- |
| 0:00–0:20 | Presenter and two private terminals | "You each hold four signals. Only one works for both. Can you find it with one clue each?" |
| 0:20–0:40 | Worked example, then real room creation | Explain rows, halves, two attempts, and 2/1/0 scoring. Label the practice example. |
| 0:40–1:15 | Two browsers in a real Sepolia room | Reveal each hand privately; show the denied cross-player read. |
| 1:15–1:50 | Public clues, encrypted locks, connection | Show encryption/signing/confirmation. Label any cut that skips waiting. |
| 1:50–2:20 | Finished receipt and checker | Show transaction links and score recomputation. |
| 2:20–2:40 | Ghost training, pass-and-play, reconnect | Explain training and device privacy limits. |
| 2:40–3:00 | Presenter, live URL and repository | "On a public chain the answer would be visible. Here the chain acts as the dealer without showing either hand." |

## Names and conflicts (nothing bought or registered)

- The name contains no "Zama".
- `signalroom.vercel.app` and `signal-room.vercel.app` are unrelated products; the live site uses `signalroom-game.vercel.app`.
- GitHub and npm have unrelated "SignalRoom" projects.

## Repository layout

```
contracts/  SignalRoom.sol, Hardhat tests, deploy script
web/        Next.js app (app router), Zama browser SDK, drip API
checker/    independent read-only transcript checker
balance/    full enumeration and strategy balance tests
e2e/        browser smoke tests and live acceptance driver
evidence/   real Sepolia gate log, live round transcript, checker output
screenshots/ phone and desktop screens (gitignored)
```

## License

[MIT](LICENSE)

---

*Signal Room is an independent community project and is not affiliated with, endorsed, or audited by Zama.*
