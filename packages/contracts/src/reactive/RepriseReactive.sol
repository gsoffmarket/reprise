// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {AbstractReactive} from "reactive-lib/base/AbstractReactive.sol";
import {ISystemContract} from "reactive-lib/interfaces/ISystemContract.sol";
import {Outcome, Reason} from "../recovery/Codes.sol";
import {Identity, Lane, Packet} from "../recovery/Identity.sol";
import {Policy} from "../recovery/Policy.sol";
import {RecoveryExecutor, RecoveryRequest} from "../recovery/RecoveryExecutor.sol";

/// @title RepriseReactive
/// @notice RepriseReactive runs on Reactive Lasna and decides when to ask Base Sepolia to retry an
/// enrolled LayerZero message. It listens to the source app's enrollments, endpoint alerts, the
/// registry's configuration, the receiver's readiness signal, the executor's results and a cron tick,
/// and requests at most one callback per reaction.
/// @dev Design: this contract is a scheduler, not an authority. It mirrors the Base registry from its
/// events (Lasna cannot read Base state) and may only be stricter than it; the executor re-validates
/// everything. Work is bounded: the active queue is capped by policy, every scan is one pass over it,
/// and a message's checks are capped both here and on Base. Alerts are hints only: they can mark an
/// enrolled message as reported-failed but never create, alter or hurry one.
contract RepriseReactive is AbstractReactive, Ownable2Step {
    /// @notice Status is this contract's scheduling view of a message, separate from protocol evidence.
    enum Status {
        NONE,
        WAIT_GRACE,
        WAIT_CONDITION,
        WAIT_VERIFICATION,
        WAIT_COOLDOWN,
        REQUESTED,
        STOPPED_DELIVERED,
        STOPPED_NO_PENDING,
        EXPIRED,
        CANCELLED,
        NEEDS_REVIEW,
        SUSPENDED_POLICY
    }

    /// @notice Route names the contracts this instance listens to. It never changes after deployment.
    struct Route {
        uint256 sourceChainId;
        address sourceEmitter;
        uint256 destinationChainId;
        address endpoint;
        address receiver;
        address registry;
        address readinessEmitter;
        bytes32 laneId;
    }

    /// @notice Tracked is everything needed to schedule and request recovery of one message.
    struct Tracked {
        Packet packet;
        bytes32 commitment;
        bytes32 outstandingRequest;
        uint64 policyVersion;
        uint64 generation;
        uint64 sourceSentAt;
        uint64 deadline;
        uint64 nextCheckAt;
        uint64 requestedAt;
        uint32 originalExecutionGas;
        uint32 sequence;
        uint8 checks;
        uint8 attemptsObserved;
        bool alertSeen;
        Status status;
        Reason lastReason;
    }

    // Event signatures this contract decodes. test/fork/RecoveryLoop.t.sol feeds it the events the real
    // contracts emit, so a signature that drifts fails there.
    uint256 internal constant PACKET_ENROLLED_TOPIC = uint256(
        keccak256("PacketEnrolled(bytes32,bytes32,bytes32,uint32,bytes32,uint64,bytes,uint32,uint64,uint64)")
    );
    uint256 internal constant LZ_RECEIVE_ALERT_TOPIC = uint256(
        keccak256(
            "LzReceiveAlert(address,address,(uint32,bytes32,uint64),bytes32,uint256,uint256,bytes,bytes,bytes)"
        )
    );
    uint256 internal constant POLICY_CONFIGURED_TOPIC =
        uint256(keccak256("PolicyConfigured(bytes32,uint64,bytes)"));
    uint256 internal constant APP_PAUSED_TOPIC = uint256(keccak256("AppPaused(bool,uint64)"));
    uint256 internal constant MESSAGE_CANCELLED_TOPIC =
        uint256(keccak256("MessageCancelled(bytes32,uint64)"));
    uint256 internal constant RECHECK_AUTHORIZED_TOPIC =
        uint256(keccak256("MessageRecheckAuthorized(bytes32,bytes32,uint64)"));
    uint256 internal constant RECOVERY_READY_TOPIC = uint256(keccak256("RecoveryReady(uint64)"));
    uint256 internal constant ATTEMPT_RESULT_TOPIC = uint256(
        keccak256("AttemptResult(bytes32,bytes32,uint64,uint32,uint8,uint8,uint8,uint8,uint8,uint64,bytes32)")
    );
    // Lasna's cron ticks come from the legacy system address, not the Omni system contract. The block
    // number is in topic1, not in data, despite what the docs say.
    address internal constant CRON_EMITTER = 0x0000000000000000000000000000000000fffFfF;
    uint256 internal constant CRON100_TOPIC = uint256(keccak256("Cron100(uint256)"));

    // An enrollment log carries at most MESSAGE_BYTES_MAX of payload plus fixed fields; anything larger
    // is not from a compatible source and is not decoded.
    uint256 private constant ENROLLMENT_DATA_BYTES_MAX = 1024;
    uint16 private constant ADMISSIONS_PER_HOUR_MAX = 24;
    uint256 private constant PAGE_LIMIT_MAX = 50;

    /// @notice route is fixed at deployment.
    Route public route;
    /// @notice executor is the Base callback target, set once after it is deployed with this address.
    address public executor;
    /// @notice lane and policy mirror the registry's latest PolicyConfigured event.
    Lane public mirroredLane;
    Policy private mirroredPolicy;
    /// @notice appPaused mirrors the registry's pause switch.
    bool public appPaused;
    /// @notice cronEnabled reports whether this contract is subscribed to Cron100.
    bool public cronEnabled;
    /// @notice readinessEpoch counts RecoveryReady signals received.
    uint64 public readinessEpoch;

    mapping(bytes32 messageId => Tracked) private messages;
    bytes32[] private activeIds;
    mapping(bytes32 messageId => uint256 indexPlusOne) private activeIndex;
    uint256 private cursor;
    uint64 private hourStartedAt;
    uint16 private admissionsThisHour;
    uint16 private requestsThisHour;

    event Enrolled(bytes32 indexed messageId, bytes32 indexed guid, bytes32 commitment, uint64 deadline);
    event EnrollmentDeferred(bytes32 indexed messageId, Reason reason);
    event AlertObserved(bytes32 indexed messageId, bool matched);
    event RecoveryDecision(bytes32 indexed messageId, Status status, Reason reason, uint64 nextCheckAt);
    event CallbackRequested(
        bytes32 indexed messageId,
        bytes32 indexed requestId,
        uint32 sequence,
        uint64 gasLimit,
        uint64 policyVersion
    );
    event ResultObserved(
        bytes32 indexed messageId, bytes32 indexed requestId, Outcome outcome, Reason reason
    );
    event PolicyMirrored(bytes32 indexed laneId, uint64 version);
    event ExecutorSet(address executor);
    event CronChanged(bool enabled);

    error ExecutorAlreadySet();

    constructor(address owner, Route memory route_) payable Ownable(owner) {
        route = route_;
        uint256 dst = route_.destinationChainId;
        SYSTEM.subscribe(
            route_.sourceChainId,
            route_.sourceEmitter,
            PACKET_ENROLLED_TOPIC,
            uint256(route_.laneId),
            REACTIVE_IGNORE,
            REACTIVE_IGNORE
        );
        SYSTEM.subscribe(
            dst,
            route_.endpoint,
            LZ_RECEIVE_ALERT_TOPIC,
            uint256(uint160(route_.receiver)),
            REACTIVE_IGNORE,
            REACTIVE_IGNORE
        );
        SYSTEM.subscribe(
            dst, route_.registry, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE
        );
        SYSTEM.subscribe(
            dst,
            route_.readinessEmitter,
            RECOVERY_READY_TOPIC,
            REACTIVE_IGNORE,
            REACTIVE_IGNORE,
            REACTIVE_IGNORE
        );
    }

    /// @notice setExecutor binds the executor deployed with this contract's address and starts
    /// listening to its results. It can happen exactly once.
    function setExecutor(address executor_) external onlyOwner {
        if (executor != address(0)) revert ExecutorAlreadySet();
        executor = executor_;
        SYSTEM.subscribe(
            route.destinationChainId,
            executor_,
            ATTEMPT_RESULT_TOPIC,
            REACTIVE_IGNORE,
            REACTIVE_IGNORE,
            REACTIVE_IGNORE
        );
        emit ExecutorSet(executor_);
    }

    /// @notice setCron subscribes to or unsubscribes from Cron100. Every tick is billed, so operators
    /// switch it off when no message is pending; events still wake the contract.
    function setCron(bool enabled) external onlyOwner {
        if (enabled == cronEnabled) return;
        cronEnabled = enabled;
        if (enabled) {
            SYSTEM.subscribe(
                block.chainid, CRON_EMITTER, CRON100_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE
            );
        } else {
            SYSTEM.unsubscribe(
                block.chainid, CRON_EMITTER, CRON100_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE
            );
        }
        emit CronChanged(enabled);
    }

    /// @notice coverDebt settles debt to the system contract from this contract's balance.
    function coverDebt() external {
        _coverDebt();
    }

    /// @notice react is called by the Reactive Network for every subscribed log.
    function react(LogRecord calldata log) external onlySystem {
        Route memory r = route;
        if (log.contractAddress == CRON_EMITTER) {
            if (log.chainId == block.chainid && log.topic0 == CRON100_TOPIC) _onCron();
        } else if (log.chainId == r.destinationChainId) {
            if (log.contractAddress == executor && log.topic0 == ATTEMPT_RESULT_TOPIC) {
                _onResult(log);
            } else if (log.contractAddress == r.registry) {
                _onRegistry(log);
            } else if (
                log.contractAddress == r.endpoint && log.topic0 == LZ_RECEIVE_ALERT_TOPIC
                    && log.topic1 == uint256(uint160(r.receiver))
            ) {
                _onAlert(log);
            } else if (log.contractAddress == r.readinessEmitter && log.topic0 == RECOVERY_READY_TOPIC) {
                _onReady();
            }
        } else if (
            log.chainId == r.sourceChainId && log.contractAddress == r.sourceEmitter
                && log.topic0 == PACKET_ENROLLED_TOPIC && log.topic1 == uint256(r.laneId)
        ) {
            _onEnrolled(log);
        }
        _dispatch();
    }

    /// @notice messageOf returns the scheduling state of a message.
    function messageOf(bytes32 messageId) external view returns (Tracked memory) {
        return messages[messageId];
    }

    /// @notice policy returns the mirrored policy; version 0 means not yet synced from Base.
    function policy() external view returns (Policy memory) {
        return mirroredPolicy;
    }

    /// @notice activePage lists active message ids from `start`, at most 50 at a time.
    function activePage(uint256 start, uint256 limit)
        external
        view
        returns (bytes32[] memory page, uint256 total)
    {
        total = activeIds.length;
        if (limit > PAGE_LIMIT_MAX) limit = PAGE_LIMIT_MAX;
        if (start >= total) return (new bytes32[](0), total);
        uint256 end = start + limit > total ? total : start + limit;
        page = new bytes32[](end - start);
        for (uint256 i = start; i < end; i++) {
            page[i - start] = activeIds[i];
        }
    }

    function _onEnrolled(LogRecord calldata log) private {
        bytes32 messageId = bytes32(log.topic2);
        if (log.data.length > ENROLLMENT_DATA_BYTES_MAX) return _defer(messageId, Reason.MALFORMED_ALERT);
        if (mirroredPolicy.version == 0 || !mirroredPolicy.enabled) {
            return _defer(messageId, Reason.POLICY_VERSION);
        }
        if (messages[messageId].status != Status.NONE) return;
        (
            uint32 srcEid,
            bytes32 sender,
            uint64 nonce,
            bytes memory message,
            uint32 originalExecutionGas,
            uint64 sourceSentAt,
            uint64 requestedExpiry
        ) = abi.decode(log.data, (uint32, bytes32, uint64, bytes, uint32, uint64, uint64));
        Route memory r = route;
        bytes32 guid = bytes32(log.topic3);
        bytes32 expectedId =
            Identity.messageId(r.destinationChainId, r.endpoint, r.receiver, srcEid, sender, nonce, guid);
        if (srcEid != mirroredLane.srcEid || sender != mirroredLane.sender || expectedId != messageId) {
            return _defer(messageId, Reason.INVALID_SOURCE);
        }
        if (message.length > mirroredPolicy.maxPayloadBytes) {
            return _defer(messageId, Reason.MALFORMED_ALERT);
        }
        if (activeIds.length >= mirroredPolicy.maxEnrolled) return _defer(messageId, Reason.RATE_CAP);
        _rollHour();
        if (admissionsThisHour >= ADMISSIONS_PER_HOUR_MAX) return _defer(messageId, Reason.RATE_CAP);
        uint64 windowEnd = sourceSentAt + mirroredPolicy.recoveryWindowSeconds;
        uint64 deadline = requestedExpiry < windowEnd ? requestedExpiry : windowEnd;
        if (block.timestamp > deadline) return _defer(messageId, Reason.EXPIRED);

        admissionsThisHour += 1;
        Tracked storage tracked = messages[messageId];
        tracked.packet = Packet(srcEid, sender, nonce, guid, message);
        tracked.commitment = Identity.commitment(guid, message);
        tracked.policyVersion = mirroredPolicy.version;
        tracked.sourceSentAt = sourceSentAt;
        tracked.deadline = deadline;
        tracked.originalExecutionGas = originalExecutionGas;
        _setStatus(messageId, tracked, Status.WAIT_GRACE, Reason.GRACE, _now() + mirroredPolicy.graceSeconds);
        _activate(messageId);
        emit Enrolled(messageId, guid, tracked.commitment, deadline);
    }

    function _onAlert(LogRecord calldata log) private {
        // Only the fixed head (origin and GUID) is read; message, extraData and reason are attacker-sized.
        if (log.data.length < 128) return;
        (uint32 srcEid, bytes32 sender, uint64 nonce, bytes32 guid) =
            abi.decode(log.data[:128], (uint32, bytes32, uint64, bytes32));
        Route memory r = route;
        bytes32 messageId =
            Identity.messageId(r.destinationChainId, r.endpoint, r.receiver, srcEid, sender, nonce, guid);
        bool matched = activeIndex[messageId] != 0;
        if (matched) messages[messageId].alertSeen = true;
        emit AlertObserved(messageId, matched);
    }

    function _onRegistry(LogRecord calldata log) private {
        uint256 topic = log.topic0;
        if (topic == POLICY_CONFIGURED_TOPIC) {
            if (bytes32(log.topic1) != route.laneId || log.topic2 <= mirroredPolicy.version) return;
            (Lane memory lane, Policy memory newPolicy) =
                abi.decode(abi.decode(log.data, (bytes)), (Lane, Policy));
            mirroredLane = lane;
            mirroredPolicy = newPolicy;
            emit PolicyMirrored(route.laneId, newPolicy.version);
            _suspendOlderVersions(newPolicy.version);
        } else if (topic == APP_PAUSED_TOPIC) {
            (appPaused,) = abi.decode(log.data, (bool, uint64));
        } else if (topic == MESSAGE_CANCELLED_TOPIC) {
            bytes32 messageId = bytes32(log.topic1);
            uint64 generation = abi.decode(log.data, (uint64));
            Tracked storage tracked = messages[messageId];
            if (activeIndex[messageId] != 0 && generation == tracked.generation) {
                _stop(messageId, tracked, Status.CANCELLED, Reason.NONE);
            }
        } else if (topic == RECHECK_AUTHORIZED_TOPIC) {
            _onRecheck(bytes32(log.topic1), log.data);
        }
    }

    function _onRecheck(bytes32 messageId, bytes calldata data) private {
        (bytes32 commitment, uint64 generation) = abi.decode(data, (bytes32, uint64));
        Tracked storage tracked = messages[messageId];
        bool reopenable = tracked.status != Status.NONE && tracked.status != Status.STOPPED_DELIVERED
            && activeIndex[messageId] == 0;
        if (!reopenable || commitment != tracked.commitment || generation <= tracked.generation) return;
        if (activeIds.length >= mirroredPolicy.maxEnrolled) return _defer(messageId, Reason.RATE_CAP);
        tracked.generation = generation;
        tracked.policyVersion = mirroredPolicy.version;
        tracked.outstandingRequest = bytes32(0);
        _setStatus(messageId, tracked, Status.WAIT_COOLDOWN, Reason.GENERATION, _now());
        _activate(messageId);
    }

    function _onReady() private {
        readinessEpoch += 1;
        uint64 now_ = _now();
        for (uint256 i; i < activeIds.length; i++) {
            Tracked storage tracked = messages[activeIds[i]];
            if (tracked.status == Status.WAIT_CONDITION) tracked.nextCheckAt = now_;
        }
    }

    function _onResult(LogRecord calldata log) private {
        bytes32 messageId = bytes32(log.topic1);
        bytes32 requestId = bytes32(log.topic2);
        Tracked storage tracked = messages[messageId];
        if (activeIndex[messageId] == 0) return;
        (, uint8 outcomeCode, uint8 reasonCode,, uint8 attempts,,,) =
            abi.decode(log.data, (uint32, uint8, uint8, uint8, uint8, uint8, uint64, bytes32));
        if (outcomeCode > uint8(type(Outcome).max) || reasonCode > uint8(type(Reason).max)) return;
        Outcome outcome = Outcome(outcomeCode);
        Reason reason = Reason(reasonCode);
        emit ResultObserved(messageId, requestId, outcome, reason);

        if (attempts > tracked.attemptsObserved) tracked.attemptsObserved = attempts;
        // A late answer to an older request only counts if it proves the message is finished.
        bool current = requestId == tracked.outstandingRequest;
        if (!current && outcome != Outcome.EXECUTED) return;
        tracked.outstandingRequest = bytes32(0);
        _applyOutcome(messageId, tracked, outcome, reason);
    }

    function _applyOutcome(bytes32 messageId, Tracked storage tracked, Outcome outcome, Reason reason)
        private
    {
        uint64 retryAt = _now() + mirroredPolicy.cooldownSeconds;
        if (outcome == Outcome.EXECUTED) return _stop(messageId, tracked, Status.STOPPED_DELIVERED, reason);
        if (outcome == Outcome.NO_PENDING) {
            return _stop(messageId, tracked, Status.STOPPED_NO_PENDING, reason);
        }
        if (outcome == Outcome.CANCELLED) return _stop(messageId, tracked, Status.CANCELLED, reason);
        if (outcome == Outcome.EXPIRED) return _stop(messageId, tracked, Status.EXPIRED, reason);
        if (outcome == Outcome.NOT_VERIFIED) {
            return _setStatus(messageId, tracked, Status.WAIT_VERIFICATION, reason, retryAt);
        }
        if (outcome == Outcome.RETRY_REVERTED) {
            return _setStatus(messageId, tracked, Status.WAIT_COOLDOWN, reason, retryAt);
        }
        if (outcome == Outcome.WAIT) {
            bool condition = reason == Reason.RECEIVER_PAUSED || reason == Reason.READINESS_FALSE
                || reason == Reason.READINESS_UNKNOWN;
            Status status = condition ? Status.WAIT_CONDITION : Status.WAIT_COOLDOWN;
            return _setStatus(messageId, tracked, status, reason, retryAt);
        }
        if (outcome == Outcome.STALE) {
            if (reason == Reason.DELIVERY_PROVEN) {
                return _stop(messageId, tracked, Status.STOPPED_DELIVERED, reason);
            }
            if (reason == Reason.POLICY_VERSION || reason == Reason.GENERATION) {
                return _stop(messageId, tracked, Status.SUSPENDED_POLICY, reason);
            }
            return _setStatus(messageId, tracked, Status.WAIT_COOLDOWN, reason, retryAt);
        }
        if (outcome == Outcome.DUPLICATE) {
            return _setStatus(messageId, tracked, Status.WAIT_COOLDOWN, reason, retryAt);
        }
        // PERMANENT, BUDGET and CALLBACK_GAS_LOW need a human.
        _stop(messageId, tracked, Status.NEEDS_REVIEW, reason);
    }

    function _onCron() private {
        uint64 now_ = _now();
        uint64 timeout = mirroredPolicy.callbackTimeoutSeconds;
        // Iterate backwards so stopping (swap-and-pop) never skips an entry.
        for (uint256 i = activeIds.length; i > 0; i--) {
            bytes32 messageId = activeIds[i - 1];
            Tracked storage tracked = messages[messageId];
            if (now_ > tracked.deadline) {
                _stop(messageId, tracked, Status.EXPIRED, Reason.EXPIRED);
            } else if (tracked.outstandingRequest != bytes32(0) && now_ > tracked.requestedAt + timeout) {
                // No authenticated result arrived; the next request gets a new id and spends a check.
                tracked.outstandingRequest = bytes32(0);
                _setStatus(messageId, tracked, Status.WAIT_COOLDOWN, Reason.CALLBACK_TIMEOUT, now_);
            }
        }
    }

    /// @dev Requests at most one callback per reaction, rotating through the queue so one message
    /// cannot starve the others.
    function _dispatch() private {
        uint256 count = activeIds.length;
        if (count == 0 || executor == address(0) || appPaused || !mirroredPolicy.enabled) return;
        _rollHour();
        if (requestsThisHour >= mirroredPolicy.maxChecksPerHour) return;
        uint64 now_ = _now();
        for (uint256 step; step < count; step++) {
            uint256 index = (cursor + step) % count;
            bytes32 messageId = activeIds[index];
            Tracked storage tracked = messages[messageId];
            if (!_isDue(tracked, now_)) continue;
            cursor = index + 1;
            if (tracked.checks >= mirroredPolicy.maxChecks) {
                return _stop(messageId, tracked, Status.NEEDS_REVIEW, Reason.CHECK_CAP);
            }
            return _request(messageId, tracked);
        }
    }

    function _isDue(Tracked storage tracked, uint64 now_) private view returns (bool) {
        if (tracked.outstandingRequest != bytes32(0) || now_ < tracked.nextCheckAt) return false;
        if (tracked.policyVersion != mirroredPolicy.version) return false;
        // The first check needs a reason to suspect failure: an alert, or the policy's consent to check
        // every enrolled message once grace has passed.
        return tracked.checks > 0 || tracked.alertSeen || mirroredPolicy.allowTimeoutRecovery;
    }

    function _request(bytes32 messageId, Tracked storage tracked) private {
        tracked.sequence += 1;
        tracked.checks += 1;
        requestsThisHour += 1;
        uint64 version = mirroredPolicy.version;
        bytes32 requestId =
            keccak256(abi.encode(block.chainid, address(this), messageId, version, tracked.sequence));
        tracked.outstandingRequest = requestId;
        tracked.requestedAt = _now();
        tracked.status = Status.REQUESTED;

        RecoveryRequest memory request = RecoveryRequest({
            messageId: messageId,
            laneId: route.laneId,
            packet: tracked.packet,
            commitment: tracked.commitment,
            policyVersion: version,
            generation: tracked.generation,
            requestId: requestId,
            sequence: tracked.sequence,
            gasStep: tracked.attemptsObserved,
            originalExecutionGas: tracked.originalExecutionGas,
            sourceSentAt: tracked.sourceSentAt,
            deadline: tracked.deadline
        });
        // The proxy overwrites the first argument with this contract's address for authentication.
        bytes memory payload = abi.encodeCall(RecoveryExecutor.recover, (address(0), request));
        uint64 gasLimit = mirroredPolicy.callbackGasLimit;
        SYSTEM.requestCallbackV_1_0(
            ISystemContract.CallbackConfiguration_V_1_0({
                chainId: route.destinationChainId, recipient: executor, gasLimit: gasLimit, payload: payload
            })
        );
        emit CallbackRequested(messageId, requestId, tracked.sequence, gasLimit, version);
    }

    function _suspendOlderVersions(uint64 version) private {
        for (uint256 i = activeIds.length; i > 0; i--) {
            bytes32 messageId = activeIds[i - 1];
            Tracked storage tracked = messages[messageId];
            if (tracked.policyVersion < version) {
                _stop(messageId, tracked, Status.SUSPENDED_POLICY, Reason.POLICY_VERSION);
            }
        }
    }

    function _setStatus(
        bytes32 messageId,
        Tracked storage tracked,
        Status status,
        Reason reason,
        uint64 nextCheckAt
    ) private {
        tracked.status = status;
        tracked.lastReason = reason;
        tracked.nextCheckAt = nextCheckAt;
        emit RecoveryDecision(messageId, status, reason, nextCheckAt);
    }

    function _stop(bytes32 messageId, Tracked storage tracked, Status status, Reason reason) private {
        _setStatus(messageId, tracked, status, reason, 0);
        uint256 indexPlusOne = activeIndex[messageId];
        if (indexPlusOne == 0) return;
        uint256 last = activeIds.length - 1;
        if (indexPlusOne - 1 != last) {
            bytes32 moved = activeIds[last];
            activeIds[indexPlusOne - 1] = moved;
            activeIndex[moved] = indexPlusOne;
        }
        activeIds.pop();
        delete activeIndex[messageId];
    }

    function _activate(bytes32 messageId) private {
        activeIds.push(messageId);
        activeIndex[messageId] = activeIds.length;
    }

    function _defer(bytes32 messageId, Reason reason) private {
        emit EnrollmentDeferred(messageId, reason);
    }

    function _rollHour() private {
        if (block.timestamp >= hourStartedAt + 1 hours) {
            hourStartedAt = _now();
            admissionsThisHour = 0;
            requestsThisHour = 0;
        }
    }

    function _now() private view returns (uint64) {
        return uint64(block.timestamp);
    }
}
