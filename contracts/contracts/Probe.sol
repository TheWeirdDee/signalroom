// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title Probe: access checks for Signal Room (section 12 of the handoff)
/// @notice Draws encrypted random values, lets only the caller read them, and runs one
///         public decryption round trip with on-chain signature verification. Not part of the game.
contract Probe is ZamaEthereumConfig {
    struct Draw {
        address owner;
        euint8 value;
        bool published;
        bool verified;
        uint8 clear;
    }

    Draw[] private _draws;

    event Drawn(uint256 indexed id, address indexed owner, bytes32 handle);
    event Published(uint256 indexed id, bytes32 handle);
    event Verified(uint256 indexed id, uint8 clear);

    /// @notice Draw randEuint8(16) and allow only the caller (and this contract) to use it.
    function draw() external returns (uint256 id) {
        euint8 v = FHE.randEuint8(16);
        FHE.allowThis(v);
        FHE.allow(v, msg.sender);
        id = _draws.length;
        _draws.push(
            Draw({
                owner: msg.sender,
                value: v,
                published: false,
                verified: false,
                clear: 0
            })
        );
        emit Drawn(id, msg.sender, FHE.toBytes32(v));
    }

    /// @notice Column-forcing draw from section 3: two masks that always share one column.
    ///         maskA is readable by msg.sender, maskB by `other`.
    function drawPair(address other) external returns (bytes32 a, bytes32 b) {
        euint8 maskA = FHE.randEuint8(16);
        euint8 maskB = FHE.randEuint8(16);
        euint8 c = FHE.randEuint8(4);
        euint8 fixedB = FHE.asEuint8(0);
        for (uint8 i = 0; i < 4; i++) {
            euint8 aBit = FHE.and(FHE.shr(maskA, i), 1);
            euint8 bBit = FHE.and(FHE.shr(maskB, i), 1);
            euint8 bit = FHE.select(FHE.eq(c, i), aBit, bBit);
            fixedB = FHE.or(fixedB, FHE.shl(bit, i));
        }
        FHE.allowThis(maskA);
        FHE.allowThis(fixedB);
        FHE.allow(maskA, msg.sender);
        FHE.allow(fixedB, other);
        a = FHE.toBytes32(maskA);
        b = FHE.toBytes32(fixedB);
        emit Drawn(type(uint256).max, msg.sender, a);
        emit Drawn(type(uint256).max, other, b);
    }

    function handleOf(uint256 id) external view returns (bytes32) {
        return FHE.toBytes32(_draws[id].value);
    }

    function info(
        uint256 id
    )
        external
        view
        returns (address owner, bool published, bool verified, uint8 clear)
    {
        Draw storage d = _draws[id];
        return (d.owner, d.published, d.verified, d.clear);
    }

    function count() external view returns (uint256) {
        return _draws.length;
    }

    /// @notice Owner marks the value publicly decryptable (irreversible).
    function publish(uint256 id) external {
        Draw storage d = _draws[id];
        require(msg.sender == d.owner, "not owner");
        require(!d.published, "published");
        d.published = true;
        FHE.makePubliclyDecryptable(d.value);
        emit Published(id, FHE.toBytes32(d.value));
    }

    /// @notice Anyone relays the KMS-signed cleartext; the contract verifies it.
    function verify(
        uint256 id,
        bytes calldata cleartexts,
        bytes calldata proof
    ) external {
        Draw storage d = _draws[id];
        require(d.published, "not published");
        require(!d.verified, "verified");
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(d.value);
        FHE.checkSignatures(handles, cleartexts, proof);
        d.verified = true;
        d.clear = abi.decode(cleartexts, (uint8));
        emit Verified(id, d.clear);
    }
}
