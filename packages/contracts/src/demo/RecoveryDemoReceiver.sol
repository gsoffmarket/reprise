// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {OAppCore} from "@layerzerolabs/oapp-evm/contracts/oapp/OAppCore.sol";
import {OAppReceiver, Origin} from "@layerzerolabs/oapp-evm/contracts/oapp/OAppReceiver.sol";
import {IRecoveryReadiness} from "../interfaces/IRecoveryReadiness.sol";
import {Reason} from "../recovery/Codes.sol";
import {Packet} from "../recovery/Identity.sol";

/// @title RecoveryDemoReceiver
/// @notice RecoveryDemoReceiver pays out demo tokens on Base Sepolia for instructions sent by
/// RecoveryDemoSender. Its operator can pause it, which makes deliveries revert until it resumes.
/// @dev Payouts come from a pre-funded inventory; nothing is minted on delivery.
contract RecoveryDemoReceiver is OAppReceiver, IRecoveryReadiness {
    using SafeERC20 for IERC20;

    /// @notice token is the inventory deliveries pay out from.
    IERC20 public immutable token;

    /// @notice paused blocks every delivery while true.
    bool public paused;

    /// @notice readinessEpoch increases on every resume so Reprise can tell resumes apart.
    uint64 public readinessEpoch;

    /// @notice delivered records each GUID whose payout has been made.
    mapping(bytes32 guid => bool) public delivered;

    /// @notice DemoDelivered is the application's own proof that a message's work was done.
    event DemoDelivered(bytes32 indexed guid, address indexed beneficiary, uint256 amount, bytes32 payoutRef);

    /// @notice ReceiverPausedChanged records every pause and resume.
    event ReceiverPausedChanged(bool paused);

    error ReceiverPaused();
    error AlreadyDelivered(bytes32 guid);

    constructor(address endpoint, address owner, IERC20 inventory) OAppCore(endpoint, owner) Ownable(owner) {
        token = inventory;
    }

    /// @notice pause makes every delivery revert until resume.
    function pause() external onlyOwner {
        paused = true;
        emit ReceiverPausedChanged(true);
    }

    /// @notice resume re-enables deliveries and signals Reprise that pending messages can be retried.
    function resume() external onlyOwner {
        paused = false;
        readinessEpoch += 1;
        emit ReceiverPausedChanged(false);
        emit RecoveryReady(readinessEpoch);
    }

    /// @inheritdoc IRecoveryReadiness
    function ready(bytes32, Packet calldata packet) external view returns (bool, Reason) {
        if (paused) return (false, Reason.RECEIVER_PAUSED);
        (, uint256 amount,) = abi.decode(packet.message, (address, uint256, bytes32));
        if (token.balanceOf(address(this)) < amount) return (false, Reason.READINESS_FALSE);
        return (true, Reason.NONE);
    }

    function _lzReceive(Origin calldata, bytes32 guid, bytes calldata message, address, bytes calldata)
        internal
        override
    {
        if (paused) revert ReceiverPaused();
        if (delivered[guid]) revert AlreadyDelivered(guid);
        (address beneficiary, uint256 amount, bytes32 payoutRef) =
            abi.decode(message, (address, uint256, bytes32));
        delivered[guid] = true;
        token.safeTransfer(beneficiary, amount);
        emit DemoDelivered(guid, beneficiary, amount, payoutRef);
    }
}
