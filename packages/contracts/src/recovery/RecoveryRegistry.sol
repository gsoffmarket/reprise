// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

import {
    AccessControlDefaultAdminRules
} from "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {
    ILayerZeroEndpointV2
} from "@layerzerolabs/lz-evm-protocol-v2/contracts/interfaces/ILayerZeroEndpointV2.sol";
import {IRecoveryReadiness} from "../interfaces/IRecoveryReadiness.sol";
import {Reason} from "./Codes.sol";
import {Identity, Lane, Packet} from "./Identity.sol";
import {Policy, PolicyRules} from "./Policy.sol";

/// @notice RecoveryLedger is the part of the executor the registry needs to refuse unsafe rechecks.
interface RecoveryLedger {
    function registry() external view returns (address);
    function isDelivered(bytes32 messageId) external view returns (bool);
}

/// @title RecoveryRegistry
/// @notice RecoveryRegistry is the Base Sepolia authority for one application's recovery: its lanes,
/// policy versions, pause switch and per-message cancellations. The executor reads it before every
/// action, so a change here takes effect even while the reactive contract's mirror is stale.
/// @dev Every change emits an event carrying the full new state, which the reactive contract mirrors.
/// One policy version stream per lane: enabling, disabling and changing the readiness adapter all
/// publish a new version, and queued work under an older version stops until explicitly rechecked.
contract RecoveryRegistry is AccessControlDefaultAdminRules {
    /// @notice POLICY_ADMIN_ROLE may register lanes and publish policy versions.
    bytes32 public constant POLICY_ADMIN_ROLE = keccak256("POLICY_ADMIN_ROLE");
    /// @notice GUARDIAN_ROLE may pause the application; only the admin can unpause.
    bytes32 public constant GUARDIAN_ROLE = keccak256("GUARDIAN_ROLE");
    /// @notice OPERATOR_ROLE may cancel recovery of a message, authorize a recheck and retry manually.
    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");

    uint48 private constant ADMIN_TRANSFER_DELAY = 1 days;
    // Readiness views must be cheap; anything slower is treated as not ready.
    uint256 private constant READINESS_GAS = 100_000;

    /// @notice receiver is the only LayerZero receiver this instance can recover messages for.
    address public immutable receiver;
    /// @notice endpoint is the destination EndpointV2.
    address public immutable endpoint;
    /// @notice dstEid is the destination endpoint id, read from the endpoint at construction.
    uint32 public immutable dstEid;

    /// @notice executor is the RecoveryExecutor bound once after deployment.
    address public executor;
    /// @notice appPaused stops every automatic and manual retry through this instance.
    bool public appPaused;
    /// @notice configEpoch increases on every pause change.
    uint64 public configEpoch;

    struct LaneRecord {
        Lane lane;
        Policy policy;
    }

    struct MessageControl {
        uint64 generation;
        bool cancelled;
        bytes32 authorizedCommitment;
    }

    mapping(bytes32 laneId => LaneRecord) private lanes;
    mapping(bytes32 messageId => MessageControl) private controls;

    /// @notice PolicyConfigured carries the full lane and policy so mirrors never need a remote read.
    event PolicyConfigured(bytes32 indexed laneId, uint64 indexed version, bytes encodedLaneAndPolicy);
    event AppPaused(bool paused, uint64 epoch);
    event MessageCancelled(bytes32 indexed messageId, uint64 generation);
    event MessageRecheckAuthorized(bytes32 indexed messageId, bytes32 commitment, uint64 generation);
    event ExecutorBound(address executor);

    error NotReceiverOwner(address account);
    error EndpointHasNoCode();
    error ExecutorAlreadyBound();
    error ExecutorNotForThisRegistry(address executor);
    error LaneNotForThisInstance();
    error LaneAlreadyRegistered(bytes32 laneId);
    error UnknownLane(bytes32 laneId);
    error VersionNotNext(uint64 expected, uint64 given);
    error AdapterHasNoCode(address adapter);
    error MessageAlreadyDelivered(bytes32 messageId);
    error OnlyAdminCanUnpause();

    /// @param admin must own the receiver: only the application's own operator can enroll it.
    constructor(address admin, address receiver_, address endpoint_)
        AccessControlDefaultAdminRules(ADMIN_TRANSFER_DELAY, admin)
    {
        if (receiver_ == address(0)) revert NotReceiverOwner(admin);
        if (endpoint_.code.length == 0) revert EndpointHasNoCode();
        if (Ownable(receiver_).owner() != admin) revert NotReceiverOwner(admin);
        receiver = receiver_;
        endpoint = endpoint_;
        dstEid = ILayerZeroEndpointV2(endpoint_).eid();
        _grantRole(POLICY_ADMIN_ROLE, admin);
        _grantRole(GUARDIAN_ROLE, admin);
        _grantRole(OPERATOR_ROLE, admin);
    }

    /// @notice bindExecutor links the executor deployed for this registry. It can happen exactly once.
    function bindExecutor(address executor_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (executor != address(0)) revert ExecutorAlreadyBound();
        if (RecoveryLedger(executor_).registry() != address(this)) {
            revert ExecutorNotForThisRegistry(executor_);
        }
        executor = executor_;
        emit ExecutorBound(executor_);
    }

    /// @notice registerLane adds a route with its first policy, which must be version 1.
    function registerLane(Lane calldata route, Policy calldata policy)
        external
        onlyRole(POLICY_ADMIN_ROLE)
        returns (bytes32 laneId)
    {
        if (route.receiver != receiver || route.endpoint != endpoint || route.dstEid != dstEid) {
            revert LaneNotForThisInstance();
        }
        if (route.sender == bytes32(0) || route.noticeEmitter == address(0) || route.srcChainId == 0) {
            revert LaneNotForThisInstance();
        }
        laneId = Identity.laneId(route, block.chainid);
        if (lanes[laneId].policy.version != 0) revert LaneAlreadyRegistered(laneId);
        _publish(laneId, route, policy);
    }

    /// @notice updatePolicy publishes the next policy version for a lane.
    function updatePolicy(bytes32 laneId, Policy calldata policy) external onlyRole(POLICY_ADMIN_ROLE) {
        _publish(laneId, _lane(laneId).lane, policy);
    }

    /// @notice setReadinessAdapter changes how readiness is read, as a new policy version.
    function setReadinessAdapter(bytes32 laneId, address adapter) external onlyRole(POLICY_ADMIN_ROLE) {
        LaneRecord storage record = _lane(laneId);
        Lane memory route = record.lane;
        route.readinessAdapter = adapter;
        Policy memory policy = record.policy;
        policy.version += 1;
        _publish(laneId, route, policy);
    }

    /// @notice setLaneEnabled turns recovery on or off for a lane, as a new policy version.
    function setLaneEnabled(bytes32 laneId, bool enabled) external onlyRole(POLICY_ADMIN_ROLE) {
        LaneRecord storage record = _lane(laneId);
        Policy memory policy = record.policy;
        policy.enabled = enabled;
        policy.version += 1;
        _publish(laneId, record.lane, policy);
    }

    /// @notice setAppPaused pauses or unpauses the whole instance. Guardians may pause; only the admin
    /// may unpause. Transactions already included are not undone.
    function setAppPaused(bool paused) external {
        if (paused) {
            if (!hasRole(GUARDIAN_ROLE, msg.sender) && msg.sender != defaultAdmin()) {
                revert AccessControlUnauthorizedAccount(msg.sender, GUARDIAN_ROLE);
            }
        } else if (msg.sender != defaultAdmin()) {
            revert OnlyAdminCanUnpause();
        }
        appPaused = paused;
        configEpoch += 1;
        emit AppPaused(paused, configEpoch);
    }

    /// @notice cancelMessage stops Reprise retrying a message. It does not cancel the LayerZero message
    /// and cannot stop other executors.
    function cancelMessage(bytes32 messageId) external onlyRole(OPERATOR_ROLE) {
        MessageControl storage state = controls[messageId];
        state.cancelled = true;
        emit MessageCancelled(messageId, state.generation);
    }

    /// @notice authorizeRecheck reopens a stopped message under a new generation, bound to the exact
    /// commitment the operator expects. Lifetime caps and the original deadline still apply.
    function authorizeRecheck(bytes32 messageId, bytes32 expectedCommitment)
        external
        onlyRole(OPERATOR_ROLE)
    {
        if (RecoveryLedger(executor).isDelivered(messageId)) {
            revert MessageAlreadyDelivered(messageId);
        }
        MessageControl storage state = controls[messageId];
        state.generation += 1;
        state.cancelled = false;
        state.authorizedCommitment = expectedCommitment;
        emit MessageRecheckAuthorized(messageId, expectedCommitment, state.generation);
    }

    /// @notice lane returns a lane and its current policy; version 0 means unknown.
    function lane(bytes32 laneId) external view returns (Lane memory, Policy memory) {
        LaneRecord storage record = lanes[laneId];
        return (record.lane, record.policy);
    }

    /// @notice control returns the cancellation state and generation of a message.
    function control(bytes32 messageId) external view returns (MessageControl memory) {
        return controls[messageId];
    }

    /// @notice readiness asks the lane's adapter whether the receiver could accept the packet now.
    /// Any revert, malformed answer or missing adapter reads as not ready.
    function readiness(bytes32 laneId, Packet calldata packet) external view returns (bool, Reason) {
        address adapter = lanes[laneId].lane.readinessAdapter;
        if (adapter == address(0)) return (false, Reason.READINESS_UNKNOWN);
        bytes memory query = abi.encodeCall(IRecoveryReadiness.ready, (laneId, packet));
        bool success;
        uint256 returnSize;
        uint256 isReady;
        uint256 reason;
        // Copy at most two words of the answer: an adapter must not be able to make this view expensive.
        assembly ("memory-safe") {
            let output := mload(0x40)
            success := staticcall(READINESS_GAS, adapter, add(query, 0x20), mload(query), output, 0x40)
            returnSize := returndatasize()
            isReady := mload(output)
            reason := mload(add(output, 0x20))
        }
        if (!success || returnSize != 64) return (false, Reason.READINESS_UNKNOWN);
        if (isReady > 1 || reason > uint256(type(Reason).max)) return (false, Reason.READINESS_UNKNOWN);
        return (isReady == 1, Reason(reason));
    }

    function _publish(bytes32 laneId, Lane memory lane_, Policy memory policy) private {
        uint64 expected = lanes[laneId].policy.version + 1;
        if (policy.version != expected) revert VersionNotNext(expected, policy.version);
        if (lane_.readinessAdapter != address(0) && lane_.readinessAdapter.code.length == 0) {
            revert AdapterHasNoCode(lane_.readinessAdapter);
        }
        PolicyRules.validate(policy);
        lanes[laneId] = LaneRecord(lane_, policy);
        emit PolicyConfigured(laneId, policy.version, abi.encode(lane_, policy));
    }

    function _lane(bytes32 laneId) private view returns (LaneRecord storage record) {
        record = lanes[laneId];
        if (record.policy.version == 0) revert UnknownLane(laneId);
    }
}
