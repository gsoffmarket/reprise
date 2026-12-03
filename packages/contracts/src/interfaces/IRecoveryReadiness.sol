// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

import {Reason} from "../recovery/Codes.sol";
import {Packet} from "../recovery/Identity.sol";

/// @title IRecoveryReadiness
/// @notice IRecoveryReadiness is implemented by a receiver (or an adapter reading its state) so Reprise can
/// tell whether retrying a packet now could succeed, without attempting it.
interface IRecoveryReadiness {
    /// @notice RecoveryReady is emitted when the receiver becomes able to accept messages again.
    event RecoveryReady(uint64 readinessEpoch);

    /// @notice ready must be a bounded, side-effect-free view. Reprise treats a revert as not ready.
    function ready(bytes32 laneId, Packet calldata packet) external view returns (bool isReady, Reason reason);
}
