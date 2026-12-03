// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

/// @notice Packet is the original LayerZero message as enrolled by the source application.
struct Packet {
    uint32 srcEid;
    bytes32 sender;
    uint64 nonce;
    bytes32 guid;
    bytes message;
}

/// @notice Lane is one source-to-receiver route that an instance is allowed to recover.
struct Lane {
    uint256 srcChainId;
    uint32 srcEid;
    bytes32 sender;
    address noticeEmitter;
    uint32 dstEid;
    address receiver;
    address endpoint;
    address readinessAdapter;
}

/// @title Identity
/// @notice Identity derives the identifiers every Reprise contract, the SDK and the indexer must agree on.
/// @dev If you change a formula here, update packages/shared/src/identity.ts and its test vectors too.
library Identity {
    /// @notice laneId identifies a route; destination chain id is included so ids never collide across
    /// deployments that share an endpoint address.
    function laneId(Lane memory lane, uint256 dstChainId) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(
                lane.srcChainId,
                lane.srcEid,
                lane.sender,
                dstChainId,
                lane.dstEid,
                lane.receiver,
                lane.endpoint
            )
        );
    }

    /// @notice messageId identifies one packet on one destination; GUID alone is not used because a
    /// GUID is only unique per source endpoint.
    function messageId(
        uint256 dstChainId,
        address endpoint,
        address receiver,
        uint32 srcEid,
        bytes32 sender,
        uint64 nonce,
        bytes32 guid
    ) internal pure returns (bytes32) {
        return keccak256(abi.encode(dstChainId, endpoint, receiver, srcEid, sender, nonce, guid));
    }

    /// @notice commitment is the payload hash EndpointV2 stores for a verified packet
    /// (MessagingChannel: keccak256(abi.encodePacked(guid, message))).
    function commitment(bytes32 guid, bytes memory message) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked(guid, message));
    }

    /// @notice channelSlot names the endpoint inbound slot a packet occupies, independent of its bytes.
    function channelSlot(
        uint256 dstChainId,
        address endpoint,
        address receiver,
        uint32 srcEid,
        bytes32 sender,
        uint64 nonce
    ) internal pure returns (bytes32) {
        return keccak256(abi.encode(dstChainId, endpoint, receiver, srcEid, sender, nonce));
    }
}
