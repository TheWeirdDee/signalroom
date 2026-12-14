import Link from "next/link";
import { TrainingRound } from "@/components/TrainingRound";
import { CONTRACT, addrUrl, REPO_URL } from "@/lib/config";

export const metadata = { title: "How Signal Room works" };

export default function How() {
  return (
    <div className="narrow prose">
      <Link className="back" href="/">← Signal Room</Link>
      <h1>How it works</h1>
      <TrainingRound />
      <h2>The rules</h2>
      <ol>
        <li>A match is three challenges. Each challenge deals fresh secret signals.</li>
        <li>There are eight frequencies: four columns, an upper and a lower in each. Each operator has exactly one lit per column.</li>
        <li>Exactly one frequency is lit for both operators. In the other three columns they hold opposite rows.</li>
        <li>Operator A sends one clue: “upper row” or “lower row”. Then Operator B sends one clue: “left half” (columns 1–2) or “right half” (columns 3–4). You may talk outside the game; that is part of the game and the contract cannot see it.</li>
        <li>Both secretly lock one of their own lit frequencies. The same frequency connects. If not, you only learn it failed, not whose pick was wrong, and you get one more try with the same signals.</li>
        <li>2 points for a first-try connection, 1 for a second-try one, 0 otherwise. Rating out of 6.</li>
        <li>When a challenge ends, its signals and choices are opened with a proof so anyone can check the score.</li>
      </ol>
      <p><strong>Ghost</strong> is an onchain training bot for solo play, always shown as a bot. It is dealt signals like anyone and nobody can read them. Its public rule: pick the lowest-numbered frequency active for both, and say truthfully which half it is in.</p>

      <p>Ghost is a training mode: try each of the two columns in its clue?s half to guarantee a connection within two attempts. Your row clue does not change Ghost?s fixed choice. Human pairs can develop stronger shared strategies too; scores are cooperative achievements, not proof against collusion.</p>
      <h2>Who can read what</h2>
      <table>
        <thead><tr><th>Value</th><th>Who can read it</th><th>When it becomes public</th></tr></thead>
        <tbody>
          <tr><td>Operator A&apos;s four signals</td><td>Operator A&apos;s wallet only</td><td>When the challenge ends</td></tr>
          <tr><td>Operator B&apos;s four signals</td><td>Operator B&apos;s wallet only (nobody for Ghost)</td><td>When the challenge ends</td></tr>
          <tr><td>The shared column</td><td>Not directly disclosed; inference is possible</td><td>Implied by both sets when the challenge ends</td></tr>
          <tr><td>Each locked choice</td><td>The player who made it</td><td>When the challenge ends</td></tr>
          <tr><td>Connected or not</td><td>Everyone, with a KMS proof</td><td>Right after both lock</td></tr>
          <tr><td>Clues, wallets, timing, phase</td><td>Everyone</td><td>Immediately</td></tr>
        </tbody>
      </table>
      <p>Without encryption the game breaks: if both signal sets were public, either player could compute the shared frequency and there would be no puzzle. Here the contract deals the signals itself with encrypted randomness, so there is no human dealer and the deployer has no special read permission. Each player can read their own hand.</p>

      <h2>Trust assumptions</h2>
      <ul>
        <li>Decryptions are authenticated by signatures of Zama&apos;s key management network (a threshold of operators), checked onchain by the contract.</li>
        <li>The proof does not show the quality of the randomness, and nothing shows what anyone said out loud.</li>
        <li>No anti-collusion or Sybil resistance is claimed. Two people can always talk; the clue rule is a rule of the game.</li>
        <li>Pass-and-play keeps both demo wallets in one browser tab. Its curtain protects against glances only.</li>
        <li>Completed gameplay values are permanently public on Sepolia.</li>
        <li>Unfinished rooms can be closed by anyone after the mover&apos;s ten minutes run out (24 hours for an invite to be accepted). Closing opens no secrets. Once opening has started, settlement can always be retried by anyone.</li>
      </ul>
      <p>Contract: <a href={addrUrl(CONTRACT)}>{CONTRACT}</a> · <a href={REPO_URL}>Source and independent checker</a></p>
      <p>There is no token, no stake, no fee, no prize and no points of value. You only need Sepolia test ETH for gas, and demo wallets get it from the site.</p>
    </div>
  );
}
