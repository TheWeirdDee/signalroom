// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint8, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title Signal Room
/// @notice A cooperative two-player puzzle. The contract deals each operator a private set of four active
///         frequencies (one per column, upper or lower) that share exactly one frequency. Each operator
///         sends one restricted public clue, then both secretly lock a frequency. Only "connected / not connected"
///         is published during a challenge. When a challenge ends, the signals and choices are publicly decrypted
///         with a KMS proof so anyone can recompute the result.
/// @dev    Frequency encoding: sel = 2 * column + row, column 0..3 (left to right), row 0 = upper, 1 = lower.
///         Mask encoding: bit i of a mask is the row of the active frequency in column i.
///         There is no admin, no owner, no fee and no token. Nobody can replace a drawn challenge or a result.
contract SignalRoom is ZamaEthereumConfig {
    // ------------------------------------------------------------------ constants

    uint8 public constant CHALLENGES_PER_MATCH = 3;
    uint8 public constant ATTEMPTS_PER_CHALLENGE = 2;
    /// @notice Time a player has for each move (clue or lock) once it is their turn.
    uint256 public constant TURN_TIMEOUT = 10 minutes;
    /// @notice Time an invited partner has to join before anyone may expire the room.
    uint256 public constant JOIN_TIMEOUT = 1 days;

    // Clue values. 0 means "not sent yet".
    uint8 public constant CLUE_UPPER = 1; // Operator A
    uint8 public constant CLUE_LOWER = 2; // Operator A
    uint8 public constant CLUE_LEFT = 1; // Operator B: columns 1 and 2
    uint8 public constant CLUE_RIGHT = 2; // Operator B: columns 3 and 4

    // Attempt results. 0 means "not settled".
    uint8 public constant RESULT_CONNECTED = 1;
    uint8 public constant RESULT_FAILED = 2;

    enum Phase {
        None, // room does not exist
        Waiting, // waiting for Operator B to join
        Clues, // challenge drawn, clues being exchanged
        Choosing, // both operators lock a frequency
        Resolving, // attempt result is publicly decryptable, waiting for settleAttempt
        Revealing, // challenge transcript is publicly decryptable, waiting for settleChallenge
        Finished, // match complete
        Expired // abandoned, no further moves; nothing was disclosed by the expiry
    }

    // ------------------------------------------------------------------ storage

    struct Challenge {
        euint8 maskA;
        euint8 maskB;
        euint8[2] selA;
        euint8[2] selB; // for Ghost rooms both entries hold the same Ghost choice handle
        ebool[2] success;
        euint8 ghostHalf; // Ghost rooms only: 0 = left half, 1 = right half
        uint8 clueA;
        uint8 clueB;
        uint8 attempt; // current attempt index, 0 or 1
        bool[2] lockedA;
        bool[2] lockedB;
        uint8[2] result;
        uint8 points;
        bool revealed;
        uint8 clearMaskA;
        uint8 clearMaskB;
        uint8[2] clearSelA;
        uint8[2] clearSelB;
        uint64 drawnAt;
    }

    struct Room {
        address playerA;
        address playerB; // address(0) for an open seat or for Ghost
        address invited; // pinned second address, or address(0) for an open invite
        bool ghost;
        Phase phase;
        uint8 challengeIndex;
        uint8 rating; // synchronization rating out of 6
        uint8 forfeitMask; // set on expiry: bit 0 = Operator A was due, bit 1 = Operator B was due
        uint64 createdAt;
        uint64 deadline; // the current move must happen at or before this time
        uint64 settledChallenges;
    }

    uint256 public roomCount;
    uint256 public finishedRooms;
    uint256 public abandonedRooms;

    mapping(uint256 => Room) private _rooms;
    mapping(uint256 => Challenge[3]) private _challenges;
    /// @notice Encrypted input handles already consumed, so no input can be replayed.
    mapping(bytes32 => bool) public inputUsed;

    // ------------------------------------------------------------------ events

    event RoomCreated(
        uint256 indexed roomId,
        address indexed playerA,
        address indexed invited,
        bool ghost
    );
    event RoomJoined(uint256 indexed roomId, address indexed playerB);
    event RoomCancelled(uint256 indexed roomId);
    event ChallengeDrawn(
        uint256 indexed roomId,
        uint8 indexed challenge,
        bytes32 maskA,
        bytes32 maskB
    );
    event ClueSent(
        uint256 indexed roomId,
        uint8 indexed challenge,
        uint8 seat,
        uint8 clue
    );
    event GhostClueRequested(
        uint256 indexed roomId,
        uint8 indexed challenge,
        bytes32 ghostHalf
    );
    event ChoiceLocked(
        uint256 indexed roomId,
        uint8 indexed challenge,
        uint8 attempt,
        uint8 seat,
        bytes32 handle
    );
    event AttemptSealed(
        uint256 indexed roomId,
        uint8 indexed challenge,
        uint8 attempt,
        bytes32 successHandle
    );
    event AttemptSettled(
        uint256 indexed roomId,
        uint8 indexed challenge,
        uint8 attempt,
        bool connected
    );
    event RevealRequested(
        uint256 indexed roomId,
        uint8 indexed challenge,
        bytes32[] handles
    );
    event ChallengeSettled(
        uint256 indexed roomId,
        uint8 indexed challenge,
        uint8 maskA,
        uint8 maskB,
        uint8[2] selA,
        uint8[2] selB,
        uint8 points
    );
    event MatchFinished(uint256 indexed roomId, uint8 rating);
    event RoomExpired(uint256 indexed roomId, uint8 phase, uint8 forfeitMask);

    // ------------------------------------------------------------------ errors

    error NoSuchRoom();
    error WrongPhase();
    error NotYourRoom();
    error NotYourTurn();
    error AlreadyDone();
    error SameAddress();
    error NotInvited();
    error TooLate();
    error NotExpired();
    error BadClue();
    error InputReused();
    error BadCleartexts();

    // ------------------------------------------------------------------ room lifecycle

    /// @notice Create a room for two humans. `invited` pins the second address; address(0) leaves the seat open
    ///         for the first other wallet that joins.
    function createRoom(address invited) external returns (uint256 roomId) {
        if (invited == msg.sender) revert SameAddress();
        roomId = ++roomCount;
        Room storage r = _rooms[roomId];
        r.playerA = msg.sender;
        r.invited = invited;
        r.phase = Phase.Waiting;
        r.createdAt = uint64(block.timestamp);
        r.deadline = uint64(block.timestamp + JOIN_TIMEOUT);
        emit RoomCreated(roomId, msg.sender, invited, false);
    }

    /// @notice Create a solo room against Ghost, an onchain bot that plays Operator B with a public rule.
    function createGhostRoom() external returns (uint256 roomId) {
        roomId = ++roomCount;
        Room storage r = _rooms[roomId];
        r.playerA = msg.sender;
        r.ghost = true;
        r.createdAt = uint64(block.timestamp);
        emit RoomCreated(roomId, msg.sender, address(0), true);
        _startChallenge(roomId, r, 0);
    }

    /// @notice Take the Operator B seat and draw the first challenge.
    function joinRoom(uint256 roomId) external {
        Room storage r = _room(roomId);
        if (r.phase != Phase.Waiting) revert WrongPhase();
        if (block.timestamp > r.deadline) revert TooLate();
        if (msg.sender == r.playerA) revert SameAddress();
        if (r.invited != address(0) && r.invited != msg.sender)
            revert NotInvited();
        r.playerB = msg.sender;
        emit RoomJoined(roomId, msg.sender);
        _startChallenge(roomId, r, 0);
    }

    /// @notice The creator may cancel a room nobody has joined yet.
    function cancelRoom(uint256 roomId) external {
        Room storage r = _room(roomId);
        if (r.phase != Phase.Waiting) revert WrongPhase();
        if (msg.sender != r.playerA) revert NotYourRoom();
        r.phase = Phase.Expired;
        emit RoomCancelled(roomId);
    }

    /// @notice Anyone may expire a room whose current mover missed the deadline. Nothing is disclosed.
    ///         Rooms in Resolving or Revealing cannot expire: disclosure has started and settlement stays
    ///         permissionless and retryable forever.
    function expireRoom(uint256 roomId) external {
        Room storage r = _room(roomId);
        Phase p = r.phase;
        if (block.timestamp <= r.deadline) revert NotExpired();
        uint8 mask;
        if (p == Phase.Waiting) {
            mask = 2;
        } else if (p == Phase.Clues) {
            Challenge storage c = _challenges[roomId][r.challengeIndex];
            if (c.clueA == 0) mask = 1;
            else if (!r.ghost) mask = 2;
            else revert WrongPhase(); // waiting for the Ghost clue disclosure, which anyone can settle
        } else if (p == Phase.Choosing) {
            Challenge storage c = _challenges[roomId][r.challengeIndex];
            if (!c.lockedA[c.attempt]) mask |= 1;
            if (!r.ghost && !c.lockedB[c.attempt]) mask |= 2;
        } else {
            revert WrongPhase();
        }
        r.phase = Phase.Expired;
        r.forfeitMask = mask;
        if (p != Phase.Waiting) abandonedRooms++;
        emit RoomExpired(roomId, uint8(p), mask);
    }

    // ------------------------------------------------------------------ moves

    /// @notice Send this operator's restricted clue. Operator A first (1 = upper row, 2 = lower row),
    ///         then Operator B (1 = left half, 2 = right half).
    function sendClue(uint256 roomId, uint8 clue) external {
        Room storage r = _room(roomId);
        if (r.phase != Phase.Clues) revert WrongPhase();
        if (block.timestamp > r.deadline) revert TooLate();
        if (clue != 1 && clue != 2) revert BadClue();
        uint8 idx = r.challengeIndex;
        Challenge storage c = _challenges[roomId][idx];
        if (msg.sender == r.playerA) {
            if (c.clueA != 0) revert AlreadyDone();
            c.clueA = clue;
            emit ClueSent(roomId, idx, 0, clue);
            if (r.ghost) {
                // Ghost's clue is the truthful half of its pick, opened only now so the order A then B holds.
                FHE.makePubliclyDecryptable(c.ghostHalf);
                emit GhostClueRequested(
                    roomId,
                    idx,
                    FHE.toBytes32(c.ghostHalf)
                );
            }
        } else if (msg.sender == r.playerB && !r.ghost) {
            if (c.clueA == 0) revert NotYourTurn();
            if (c.clueB != 0) revert AlreadyDone();
            c.clueB = clue;
            emit ClueSent(roomId, idx, 1, clue);
            r.phase = Phase.Choosing;
        } else {
            revert NotYourRoom();
        }
        r.deadline = uint64(block.timestamp + TURN_TIMEOUT);
    }

    /// @notice Anyone relays the KMS-signed cleartext of Ghost's half; it becomes Ghost's public clue.
    function settleGhostClue(
        uint256 roomId,
        bytes calldata cleartexts,
        bytes calldata proof
    ) external {
        Room storage r = _room(roomId);
        if (!r.ghost || r.phase != Phase.Clues) revert WrongPhase();
        uint8 idx = r.challengeIndex;
        Challenge storage c = _challenges[roomId][idx];
        if (c.clueA == 0) revert NotYourTurn();
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(c.ghostHalf);
        uint256[] memory v = _verify(handles, cleartexts, proof);
        if (v[0] > 1) revert BadCleartexts();
        c.clueB = uint8(v[0]) + 1;
        emit ClueSent(roomId, idx, 1, c.clueB);
        r.phase = Phase.Choosing;
        r.deadline = uint64(block.timestamp + TURN_TIMEOUT);
    }

    /// @notice Lock an encrypted frequency choice (0..7). The value is masked to its low three bits.
    ///         A frequency that is not one of the player's own four active ones counts as a failed attempt.
    function lockChoice(
        uint256 roomId,
        externalEuint8 input,
        bytes calldata inputProof
    ) external {
        Room storage r = _room(roomId);
        if (r.phase != Phase.Choosing) revert WrongPhase();
        if (block.timestamp > r.deadline) revert TooLate();
        bytes32 raw = externalEuint8.unwrap(input);
        if (inputUsed[raw]) revert InputReused();
        inputUsed[raw] = true;

        uint8 idx = r.challengeIndex;
        Challenge storage c = _challenges[roomId][idx];
        uint8 a = c.attempt;
        euint8 sel = FHE.and(FHE.fromExternal(input, inputProof), 7);
        FHE.allowThis(sel);

        uint8 seat;
        if (msg.sender == r.playerA) {
            if (c.lockedA[a]) revert AlreadyDone();
            c.lockedA[a] = true;
            c.selA[a] = sel;
            seat = 0;
        } else if (msg.sender == r.playerB && !r.ghost) {
            if (c.lockedB[a]) revert AlreadyDone();
            c.lockedB[a] = true;
            c.selB[a] = sel;
            seat = 1;
        } else {
            revert NotYourRoom();
        }
        // Each player may read back their own sealed choice.
        FHE.allow(sel, msg.sender);
        emit ChoiceLocked(roomId, idx, a, seat, FHE.toBytes32(sel));
        r.deadline = uint64(block.timestamp + TURN_TIMEOUT);

        if (c.lockedA[a] && (r.ghost || c.lockedB[a])) {
            _sealAttempt(roomId, r, c, idx, a);
        }
    }

    /// @notice Anyone relays the KMS-signed result of a first attempt. Opens attempt two or the reveal.
    function settleAttempt(
        uint256 roomId,
        bytes calldata cleartexts,
        bytes calldata proof
    ) external {
        Room storage r = _room(roomId);
        if (r.phase != Phase.Resolving) revert WrongPhase();
        uint8 idx = r.challengeIndex;
        Challenge storage c = _challenges[roomId][idx];
        uint8 a = c.attempt; // always 0 here: a second attempt goes straight to Revealing
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(c.success[a]);
        uint256[] memory v = _verify(handles, cleartexts, proof);
        if (v[0] > 1) revert BadCleartexts();
        bool connected = v[0] == 1;
        c.result[a] = connected ? RESULT_CONNECTED : RESULT_FAILED;
        emit AttemptSettled(roomId, idx, a, connected);
        if (connected) {
            _requestReveal(roomId, r, c, idx);
        } else {
            c.attempt = 1;
            r.phase = Phase.Choosing;
            r.deadline = uint64(block.timestamp + TURN_TIMEOUT);
        }
    }

    /// @notice Anyone relays the KMS-signed transcript of a finished challenge. The contract loads the expected
    ///         handles itself (never from the caller), verifies the proof, stores everything for the receipt,
    ///         and draws the next challenge or ends the match.
    function settleChallenge(
        uint256 roomId,
        bytes calldata cleartexts,
        bytes calldata proof
    ) external {
        Room storage r = _room(roomId);
        if (r.phase != Phase.Revealing) revert WrongPhase();
        uint8 idx = r.challengeIndex;
        Challenge storage c = _challenges[roomId][idx];
        bytes32[] memory handles = _revealHandles(r, c);
        uint256[] memory v = _verify(handles, cleartexts, proof);

        uint256 k = 0;
        c.clearMaskA = _u4(v[k++]);
        c.clearMaskB = _u4(v[k++]);
        c.clearSelA[0] = _u3(v[k++]);
        if (!r.ghost) c.clearSelB[0] = _u3(v[k++]);
        if (c.attempt == 1) {
            c.clearSelA[1] = _u3(v[k++]);
            if (!r.ghost) c.clearSelB[1] = _u3(v[k++]);
            if (v[k] > 1) revert BadCleartexts();
            c.result[1] = v[k++] == 1 ? RESULT_CONNECTED : RESULT_FAILED;
            emit AttemptSettled(
                roomId,
                idx,
                1,
                c.result[1] == RESULT_CONNECTED
            );
        }
        if (r.ghost) {
            uint8 g = _u3(v[k++]);
            c.clearSelB[0] = g;
            if (c.attempt == 1) c.clearSelB[1] = g;
        }
        c.revealed = true;
        c.points =
            c.result[0] == RESULT_CONNECTED
                ? 2
                : (c.result[1] == RESULT_CONNECTED ? 1 : 0);
        r.rating += c.points;
        r.settledChallenges++;
        emit ChallengeSettled(
            roomId,
            idx,
            c.clearMaskA,
            c.clearMaskB,
            c.clearSelA,
            c.clearSelB,
            c.points
        );

        if (idx + 1 < CHALLENGES_PER_MATCH) {
            _startChallenge(roomId, r, idx + 1);
        } else {
            r.phase = Phase.Finished;
            finishedRooms++;
            emit MatchFinished(roomId, r.rating);
        }
    }

    // ------------------------------------------------------------------ views

    function getRoom(
        uint256 roomId
    )
        external
        view
        returns (
            address playerA,
            address playerB,
            address invited,
            bool ghost,
            Phase phase,
            uint8 challengeIndex,
            uint8 rating,
            uint8 forfeitMask,
            uint64 createdAt,
            uint64 deadline
        )
    {
        Room storage r = _rooms[roomId];
        return (
            r.playerA,
            r.playerB,
            r.invited,
            r.ghost,
            r.phase,
            r.challengeIndex,
            r.rating,
            r.forfeitMask,
            r.createdAt,
            r.deadline
        );
    }

    struct ChallengeView {
        bytes32 maskA;
        bytes32 maskB;
        bytes32[2] selA;
        bytes32[2] selB;
        bytes32[2] success;
        bytes32 ghostHalf;
        uint8 clueA;
        uint8 clueB;
        uint8 attempt;
        bool[2] lockedA;
        bool[2] lockedB;
        uint8[2] result;
        uint8 points;
        bool revealed;
        uint8 clearMaskA;
        uint8 clearMaskB;
        uint8[2] clearSelA;
        uint8[2] clearSelB;
        uint64 drawnAt;
    }

    function getChallenge(
        uint256 roomId,
        uint8 idx
    ) external view returns (ChallengeView memory v) {
        Challenge storage c = _challenges[roomId][idx];
        v.maskA = FHE.toBytes32(c.maskA);
        v.maskB = FHE.toBytes32(c.maskB);
        for (uint256 i = 0; i < 2; i++) {
            v.selA[i] = FHE.toBytes32(c.selA[i]);
            v.selB[i] = FHE.toBytes32(c.selB[i]);
            v.success[i] = FHE.toBytes32(c.success[i]);
        }
        v.ghostHalf = FHE.toBytes32(c.ghostHalf);
        v.clueA = c.clueA;
        v.clueB = c.clueB;
        v.attempt = c.attempt;
        v.lockedA = c.lockedA;
        v.lockedB = c.lockedB;
        v.result = c.result;
        v.points = c.points;
        v.revealed = c.revealed;
        v.clearMaskA = c.clearMaskA;
        v.clearMaskB = c.clearMaskB;
        v.clearSelA = c.clearSelA;
        v.clearSelB = c.clearSelB;
        v.drawnAt = c.drawnAt;
    }

    /// @notice The exact, ordered handle list that settleChallenge verifies for the current challenge.
    function revealHandles(
        uint256 roomId
    ) external view returns (bytes32[] memory) {
        Room storage r = _rooms[roomId];
        return _revealHandles(r, _challenges[roomId][r.challengeIndex]);
    }

    // ------------------------------------------------------------------ internals

    function _room(uint256 roomId) private view returns (Room storage r) {
        r = _rooms[roomId];
        if (r.phase == Phase.None) revert NoSuchRoom();
    }

    /// @dev Draws two masks that share exactly one column, without revealing which.
    function _startChallenge(
        uint256 roomId,
        Room storage r,
        uint8 idx
    ) private {
        Challenge storage c = _challenges[roomId][idx];
        euint8 maskA = FHE.randEuint8(16);
        euint8 forced = FHE.randEuint8(4);

        // Exactly one shared frequency: B mirrors A's row in every column except the forced one, where it copies
        // A. Neither player can tell which column that is from their own signals alone. Unrolled, plain constants.
        euint8 a0 = FHE.and(maskA, 1);
        euint8 a1 = FHE.and(maskA, 2);
        euint8 a2 = FHE.and(maskA, 4);
        euint8 a3 = FHE.and(maskA, 8);
        euint8 b0 = FHE.select(FHE.eq(forced, 0), a0, FHE.xor(a0, 1));
        euint8 b1 = FHE.select(FHE.eq(forced, 1), a1, FHE.xor(a1, 2));
        euint8 b2 = FHE.select(FHE.eq(forced, 2), a2, FHE.xor(a2, 4));
        euint8 b3 = FHE.select(FHE.eq(forced, 3), a3, FHE.xor(a3, 8));
        euint8 fixedB = FHE.or(FHE.or(b0, b1), FHE.or(b2, b3));

        FHE.allowThis(maskA);
        FHE.allowThis(fixedB);
        FHE.allow(maskA, r.playerA);
        if (!r.ghost) FHE.allow(fixedB, r.playerB);
        c.maskA = maskA;
        c.maskB = fixedB;

        if (r.ghost) {
            // Ghost rule (public): the lowest-numbered frequency active for both (with this draw, the only one). Evaluated from column 3 down
            // to column 0 so the lowest matching column wins. Frequency = 2 * column + row.
            euint8 g = FHE.asEuint8(0);
            g = FHE.select(FHE.eq(a3, b3), FHE.or(FHE.shr(a3, 3), 6), g);
            g = FHE.select(FHE.eq(a2, b2), FHE.or(FHE.shr(a2, 2), 4), g);
            g = FHE.select(FHE.eq(a1, b1), FHE.or(FHE.shr(a1, 1), 2), g);
            g = FHE.select(FHE.eq(a0, b0), a0, g);
            euint8 half = FHE.shr(g, 2); // 0 = columns 1-2 (left), 1 = columns 3-4 (right)
            FHE.allowThis(g);
            FHE.allowThis(half);
            c.selB[0] = g;
            c.selB[1] = g;
            c.ghostHalf = half;
        }

        c.drawnAt = uint64(block.timestamp);
        r.challengeIndex = idx;
        r.phase = Phase.Clues;
        r.deadline = uint64(block.timestamp + TURN_TIMEOUT);
        emit ChallengeDrawn(
            roomId,
            idx,
            FHE.toBytes32(maskA),
            FHE.toBytes32(fixedB)
        );
    }

    /// @dev Is `sel` one of the frequencies active in `mask`? Row bit of mask at column (sel >> 1) == sel & 1.
    function _valid(euint8 mask, euint8 sel) private returns (ebool) {
        euint8 col = FHE.shr(sel, 1);
        euint8 row = FHE.and(sel, 1);
        euint8 bit = FHE.and(FHE.shr(mask, col), 1);
        return FHE.eq(bit, row);
    }

    function _sealAttempt(
        uint256 roomId,
        Room storage r,
        Challenge storage c,
        uint8 idx,
        uint8 a
    ) private {
        ebool validA = _valid(c.maskA, c.selA[a]);
        ebool same = FHE.eq(c.selA[a], c.selB[a]);
        ebool ok;
        if (r.ghost) {
            ok = FHE.and(same, validA); // Ghost's pick is valid by construction
        } else {
            ok = FHE.and(same, FHE.and(validA, _valid(c.maskB, c.selB[a])));
        }
        FHE.allowThis(ok);
        c.success[a] = ok;
        emit AttemptSealed(roomId, idx, a, FHE.toBytes32(ok));
        if (a == 0) {
            FHE.makePubliclyDecryptable(ok);
            r.phase = Phase.Resolving;
        } else {
            // The second attempt ends the challenge whatever happens: open the result and the transcript together.
            _requestReveal(roomId, r, c, idx);
        }
    }

    function _requestReveal(
        uint256 roomId,
        Room storage r,
        Challenge storage c,
        uint8 idx
    ) private {
        // Same fixed order as _revealHandles.
        FHE.makePubliclyDecryptable(c.maskA);
        FHE.makePubliclyDecryptable(c.maskB);
        FHE.makePubliclyDecryptable(c.selA[0]);
        if (!r.ghost) FHE.makePubliclyDecryptable(c.selB[0]);
        if (c.attempt == 1) {
            FHE.makePubliclyDecryptable(c.selA[1]);
            if (!r.ghost) FHE.makePubliclyDecryptable(c.selB[1]);
            FHE.makePubliclyDecryptable(c.success[1]);
        }
        if (r.ghost) FHE.makePubliclyDecryptable(c.selB[0]);
        bytes32[] memory handles = _revealHandles(r, c);
        r.phase = Phase.Revealing;
        emit RevealRequested(roomId, idx, handles);
    }

    /// @dev Fixed order: maskA, maskB, selA[0], selB[0] (humans), then if a second attempt happened
    ///      selA[1], selB[1] (humans), success[1]; Ghost rooms end with the Ghost choice.
    function _revealHandles(
        Room storage r,
        Challenge storage c
    ) private view returns (bytes32[] memory h) {
        uint256 n = 4 + (c.attempt == 1 ? (r.ghost ? 2 : 3) : 0);
        h = new bytes32[](n);
        uint256 k = 0;
        h[k++] = FHE.toBytes32(c.maskA);
        h[k++] = FHE.toBytes32(c.maskB);
        h[k++] = FHE.toBytes32(c.selA[0]);
        if (!r.ghost) h[k++] = FHE.toBytes32(c.selB[0]);
        if (c.attempt == 1) {
            h[k++] = FHE.toBytes32(c.selA[1]);
            if (!r.ghost) h[k++] = FHE.toBytes32(c.selB[1]);
            h[k++] = FHE.toBytes32(c.success[1]);
        }
        if (r.ghost) h[k++] = FHE.toBytes32(c.selB[0]);
    }

    function _verify(
        bytes32[] memory handles,
        bytes calldata cleartexts,
        bytes calldata proof
    ) private returns (uint256[] memory v) {
        if (cleartexts.length != handles.length * 32) revert BadCleartexts();
        FHE.checkSignatures(handles, cleartexts, proof);
        v = new uint256[](handles.length);
        for (uint256 i = 0; i < handles.length; i++) {
            v[i] = uint256(bytes32(cleartexts[i * 32:(i + 1) * 32]));
        }
    }

    function _u4(uint256 x) private pure returns (uint8) {
        if (x > 15) revert BadCleartexts();
        return uint8(x);
    }

    function _u3(uint256 x) private pure returns (uint8) {
        if (x > 7) revert BadCleartexts();
        return uint8(x);
    }
}
