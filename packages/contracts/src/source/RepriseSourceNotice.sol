// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

import {Identity, Lane} from "../recovery/Identity.sol";

/// @title RepriseSourceNotice
/// @notice RepriseSourceNotice is inherited by a source OApp to enroll each message it sends for recovery.
/// @dev The notice is the only way a packet enters Reprise. It must be emitted by the OApp itself, in the
/// same transaction as the real send, because LzReceiveAlert can be emitted by anyone and so cannot be
/// trusted to carry packet bytes. The reactive contract subscribes to this contract's address.
abstract contract RepriseSourceNotice {
    /// @notice MESSAGE_BYTES_MAX bounds enrolled payloads so the reactive contract can always copy them
    /// into a callback within the network's gas cap.
    uint256 public constant MESSAGE_BYTES_MAX = 512;

    /// @notice LANE_ID is the route this application enrolls messages on.
    bytes32 public immutable LANE_ID;

    uint256 private immutable DST_CHAIN_ID;
    uint32 private immutable SRC_EID;
    address private immutable DST_ENDPOINT;
    address private immutable DST_RECEIVER;

    /// @notice PacketEnrolled announces a message the application has just sent and wants recovered.
    event PacketEnrolled(
        bytes32 indexed laneId,
        bytes32 indexed messageId,
        bytes32 indexed guid,
        uint32 srcEid,
        bytes32 sender,
        uint64 nonce,
        bytes message,
        uint32 originalExecutionGas,
        uint64 sourceSentAt,
        uint64 requestedExpiry
    );

    error ZeroAddress();
    error MessageTooLarge(uint256 length, uint256 lengthMax);
    error ExecutionGasOutOfRange(uint256 gas);

    constructor(uint256 dstChainId, uint32 srcEid, uint32 dstEid, address dstEndpoint, address receiver) {
        if (dstEndpoint == address(0) || receiver == address(0)) revert ZeroAddress();
        DST_CHAIN_ID = dstChainId;
        SRC_EID = srcEid;
        DST_ENDPOINT = dstEndpoint;
        DST_RECEIVER = receiver;
        LANE_ID = Identity.laneId(
            Lane({
                srcChainId: block.chainid,
                srcEid: srcEid,
                sender: bytes32(uint256(uint160(address(this)))),
                noticeEmitter: address(this),
                dstEid: dstEid,
                receiver: receiver,
                endpoint: dstEndpoint,
                readinessAdapter: address(0)
            }),
            dstChainId
        );
    }

    /// @notice _enroll must be called right after a successful send, with that send's receipt values.
    function _enroll(
        bytes32 guid,
        uint64 nonce,
        bytes memory message,
        uint256 executionGas,
        uint64 requestedExpiry
    ) internal {
        if (message.length > MESSAGE_BYTES_MAX) {
            revert MessageTooLarge(message.length, MESSAGE_BYTES_MAX);
        }
        if (executionGas == 0 || executionGas > type(uint32).max) {
            revert ExecutionGasOutOfRange(executionGas);
        }

        bytes32 sender = bytes32(uint256(uint160(address(this))));
        bytes32 messageId =
            Identity.messageId(DST_CHAIN_ID, DST_ENDPOINT, DST_RECEIVER, SRC_EID, sender, nonce, guid);
        // The notice follows the send because it needs the send's GUID and nonce. The only external call
        // in between goes to the trusted endpoint, which may refund the sending application's caller.
        // forge-lint: disable-start(reentrancy-events)
        emit PacketEnrolled(
            LANE_ID,
            messageId,
            guid,
            SRC_EID,
            sender,
            nonce,
            message,
            // forge-lint: disable-next-line(unsafe-typecast)
            uint32(executionGas), // bounded by the check above
            // forge-lint: disable-next-line(unsafe-typecast)
            uint64(block.timestamp), // overflows in the year 584,942,419,325
            requestedExpiry
        );
        // forge-lint: disable-end(reentrancy-events)
    }
}
