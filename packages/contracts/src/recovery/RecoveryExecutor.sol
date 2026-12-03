// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {
    ILayerZeroEndpointV2,
    Origin
} from "@layerzerolabs/lz-evm-protocol-v2/contracts/interfaces/ILayerZeroEndpointV2.sol";
import {AbstractCallback} from "reactive-lib/base/AbstractCallback.sol";
import {IPayable} from "reactive-lib/interfaces/IPayable.sol";
import {Outcome, Reason} from "./Codes.sol";
import {Identity, Lane, Packet} from "./Identity.sol";
import {Policy} from "./Policy.sol";
import {RecoveryRegistry} from "./RecoveryRegistry.sol";

/// @notice RecoveryRequest is what the reactive contract asks the executor to check. Every field is
/// re-validated here; the reactive contract's view of the world may be stale.
struct RecoveryRequest {
    bytes32 messageId;
    bytes32 laneId;
    Packet packet;
    bytes32 commitment;
    uint64 policyVersion;
    uint64 generation;
    bytes32 requestId;
    uint32 sequence;
    uint8 gasStep;
    uint32 originalExecutionGas;
    uint64 sourceSentAt;
    uint64 deadline;
}

/// @title RecoveryExecutor
/// @notice RecoveryExecutor re-executes an enrolled, verified LayerZero packet on Base Sepolia when the
/// Reactive Network asks it to and every destination condition holds. It is the only Reprise contract
/// that calls the endpoint, and it only ever calls `lzReceive` with the original packet, zero value and
/// empty extra data.
/// @dev Design: the reactive contract decides *when* to ask; this contract decides *whether* to act,
/// using only Base state (registry, endpoint commitment, receiver readiness) and its own ledger. A
/// refused request is an explicit outcome, not a revert, so the reactive contract always learns why.
/// Reverts are reserved for authentication failures and requests inconsistent with what this ledger
/// already holds, which indicate a bug in the requester.
contract RecoveryExecutor is AbstractCallback, ReentrancyGuard {
    /// @notice Ledger is the destination-authoritative history of one message.
    struct Ledger {
        bytes32 laneId;
        bytes32 commitment;
        uint64 deadline;
        uint64 graceNotBefore;
        uint64 lastAttemptAt;
        uint64 generation;
        uint32 originalExecutionGas;
        uint32 lastSequence;
        uint8 checks;
        uint8 attempts;
        bool seenVerified;
        bool delivered;
        bool stopped;
    }

    // The endpoint stores this sentinel for a nilified nonce (MessagingChannel.NIL_PAYLOAD_HASH).
    bytes32 private constant NIL_PAYLOAD_HASH = bytes32(type(uint256).max);
    // Source timestamps further ahead of Base than this are rejected as implausible.
    uint64 private constant SOURCE_CLOCK_SKEW = 5 minutes;
    // Gas kept back after the endpoint call to record the outcome and emit events.
    uint256 private constant POST_CALL_GAS = 80_000;
    uint256 private constant REVERT_PREFIX_BYTES = 128;
    // Predecessor nonces checked before attempting; a longer gap waits rather than scanning further.
    uint64 private constant NONCE_GAP_SCAN_MAX = 8;

    /// @notice registryContract is the authority this executor reads before every action.
    RecoveryRegistry public immutable registryContract;
    ILayerZeroEndpointV2 private immutable ENDPOINT;
    address private immutable RECEIVER;

    mapping(bytes32 messageId => Ledger) private ledgers;
    mapping(bytes32 messageId => Packet) private packets;
    mapping(bytes32 channelSlot => bytes32 messageId) private slotOwners;
    mapping(bytes32 requestId => bool) private processed;
    uint64 private hourStartedAt;
    uint16 private checksThisHour;
    uint64 private manualNonce;

    event MessageRegistered(
        bytes32 indexed messageId, bytes32 indexed laneId, bytes32 commitment, uint64 deadline
    );
    event AttemptResult(
        bytes32 indexed messageId,
        bytes32 indexed requestId,
        uint64 indexed policyVersion,
        uint32 sequence,
        Outcome outcome,
        Reason reason,
        uint8 checks,
        uint8 attempts,
        uint8 gasStep,
        uint64 nextCheckAt,
        bytes32 payloadHash
    );
    event ExecutionAttempt(
        bytes32 indexed messageId,
        bytes32 indexed requestId,
        uint8 attempt,
        uint32 executionGas,
        bool success,
        bytes4 errorSelector,
        bytes32 revertPrefixHash,
        bool revertTruncated,
        uint256 gasUsed
    );

    error InconsistentRequest(bytes32 messageId);
    error UnknownLane(bytes32 laneId);
    error SourceTimeInFuture(uint64 sourceSentAt);
    error PayloadTooLarge(uint256 length);
    error ChannelSlotTaken(bytes32 messageId);
    error NotOperator(address account);
    error NotEnrolledHere(bytes32 messageId);
    error UnexpectedPostcondition(bytes32 messageId);
    error WithdrawWhileActive();

    constructor(IPayable callbackProxy, address reactiveContract, RecoveryRegistry registry_)
        AbstractCallback(callbackProxy, reactiveContract)
    {
        registryContract = registry_;
        ENDPOINT = ILayerZeroEndpointV2(registry_.endpoint());
        RECEIVER = registry_.receiver();
    }

    /// @notice recover is the Reactive callback entry point. The proxy overwrites `rvmId` with the
    /// requesting reactive contract's address, which must be the one bound at construction.
    function recover(address rvmId, RecoveryRequest calldata request)
        external
        nonReentrant
        onlyServiceProvider
        onlyCallbackSender(rvmId)
    {
        if (processed[request.requestId]) {
            _emitResult(
                request.messageId,
                request.requestId,
                request.policyVersion,
                request.sequence,
                Outcome.DUPLICATE,
                Reason.NONE
            );
            return;
        }
        processed[request.requestId] = true;

        Ledger storage ledger = _admit(request);
        if (request.sequence <= ledger.lastSequence || request.gasStep != ledger.attempts) {
            _emitResult(
                request.messageId,
                request.requestId,
                request.policyVersion,
                request.sequence,
                Outcome.STALE,
                Reason.NONE
            );
            return;
        }
        ledger.lastSequence = request.sequence;

        (Outcome outcome, Reason reason) =
            _check(request.messageId, request.requestId, ledger, request.policyVersion, request.generation);
        _emitResult(
            request.messageId, request.requestId, request.policyVersion, request.sequence, outcome, reason
        );
    }

    /// @notice manualRetry lets an operator run the same checks and attempt immediately, sharing every
    /// cap with automatic recovery. It cannot supply packet bytes: the message must already be known here.
    function manualRetry(bytes32 messageId, uint64 expectedVersion) external nonReentrant {
        if (!registryContract.hasRole(registryContract.OPERATOR_ROLE(), msg.sender)) {
            revert NotOperator(msg.sender);
        }
        Ledger storage ledger = ledgers[messageId];
        if (ledger.commitment == bytes32(0)) revert NotEnrolledHere(messageId);

        manualNonce += 1;
        bytes32 requestId =
            keccak256(abi.encode("reprise.manual", block.chainid, address(this), messageId, manualNonce));
        uint64 generation = registryContract.control(messageId).generation;
        (Outcome outcome, Reason reason) = _check(messageId, requestId, ledger, expectedVersion, generation);
        _emitResult(messageId, requestId, expectedVersion, 0, outcome, reason);
    }

    /// @notice coverDebt settles any debt owed to the callback proxy from this contract's balance.
    function coverDebt() external {
        _coverDebt();
    }

    /// @notice withdraw returns unreserved funds to the admin. The instance must be paused first so
    /// in-flight recoveries are not starved.
    function withdraw(address payable to, uint256 amount) external {
        if (msg.sender != registryContract.defaultAdmin()) revert NotOperator(msg.sender);
        if (!registryContract.appPaused()) revert WithdrawWhileActive();
        _pay(to, amount);
    }

    /// @notice registry is the address of the registry this executor obeys.
    function registry() external view returns (address) {
        return address(registryContract);
    }

    /// @notice isDelivered reports whether this executor successfully executed the message.
    function isDelivered(bytes32 messageId) external view returns (bool) {
        return ledgers[messageId].delivered;
    }

    /// @notice ledgerOf returns the recovery history of a message.
    function ledgerOf(bytes32 messageId) external view returns (Ledger memory) {
        return ledgers[messageId];
    }

    /// @notice packetOf returns the canonical packet first enrolled for a message.
    function packetOf(bytes32 messageId) external view returns (Packet memory) {
        return packets[messageId];
    }

    function _admit(RecoveryRequest calldata request) private returns (Ledger storage ledger) {
        ledger = ledgers[request.messageId];
        if (ledger.commitment != bytes32(0)) {
            if (ledger.commitment != request.commitment || ledger.laneId != request.laneId) {
                revert InconsistentRequest(request.messageId);
            }
            return ledger;
        }

        Packet calldata enrolled = request.packet;
        bytes32 messageId = Identity.messageId(
            block.chainid,
            address(ENDPOINT),
            RECEIVER,
            enrolled.srcEid,
            enrolled.sender,
            enrolled.nonce,
            enrolled.guid
        );
        if (
            messageId != request.messageId
                || Identity.commitment(enrolled.guid, enrolled.message) != request.commitment
        ) {
            revert InconsistentRequest(request.messageId);
        }
        (Lane memory lane, Policy memory policy) = registryContract.lane(request.laneId);
        if (policy.version == 0) revert UnknownLane(request.laneId);
        if (lane.srcEid != enrolled.srcEid || lane.sender != enrolled.sender) {
            revert InconsistentRequest(messageId);
        }
        if (enrolled.message.length > policy.maxPayloadBytes) {
            revert PayloadTooLarge(enrolled.message.length);
        }
        if (request.sourceSentAt > block.timestamp + SOURCE_CLOCK_SKEW) {
            revert SourceTimeInFuture(request.sourceSentAt);
        }

        bytes32 slot = Identity.channelSlot(
            block.chainid, address(ENDPOINT), RECEIVER, enrolled.srcEid, enrolled.sender, enrolled.nonce
        );
        if (slotOwners[slot] != bytes32(0)) revert ChannelSlotTaken(slotOwners[slot]);
        slotOwners[slot] = messageId;

        uint64 windowEnd = request.sourceSentAt + policy.recoveryWindowSeconds;
        uint64 deadline = request.deadline < windowEnd ? request.deadline : windowEnd;
        ledger.laneId = request.laneId;
        ledger.commitment = request.commitment;
        ledger.deadline = deadline;
        ledger.graceNotBefore = request.sourceSentAt + policy.graceSeconds;
        ledger.originalExecutionGas = request.originalExecutionGas;
        packets[messageId] = enrolled;
        emit MessageRegistered(messageId, request.laneId, request.commitment, deadline);
    }

    /// @dev Checks run cheapest-first and every refusal returns before the endpoint is touched.
    function _check(
        bytes32 messageId,
        bytes32 requestId,
        Ledger storage ledger,
        uint64 version,
        uint64 generation
    ) private returns (Outcome, Reason) {
        if (ledger.delivered) return (Outcome.STALE, Reason.DELIVERY_PROVEN);
        (Lane memory lane, Policy memory policy) = registryContract.lane(ledger.laneId);
        if (registryContract.appPaused()) return (Outcome.WAIT, Reason.APP_PAUSED);
        if (version != policy.version || !policy.enabled) return (Outcome.STALE, Reason.POLICY_VERSION);

        RecoveryRegistry.MessageControl memory control = registryContract.control(messageId);
        if (generation != control.generation) return (Outcome.STALE, Reason.GENERATION);
        if (control.generation > ledger.generation) {
            // An operator explicitly authorized a recheck: only for the exact commitment they named.
            if (control.authorizedCommitment != ledger.commitment) {
                return _stop(ledger, Outcome.PERMANENT, Reason.COMMITMENT_MISMATCH);
            }
            ledger.generation = control.generation;
            ledger.stopped = false;
        }
        if (ledger.stopped) return (Outcome.STALE, Reason.NONE);
        if (control.cancelled) return _stop(ledger, Outcome.CANCELLED, Reason.NONE);
        if (block.timestamp > ledger.deadline) return _stop(ledger, Outcome.EXPIRED, Reason.EXPIRED);
        if (ledger.checks >= policy.maxChecks) return _stop(ledger, Outcome.BUDGET, Reason.CHECK_CAP);
        if (!_admitCheck(policy.maxChecksPerHour)) return (Outcome.WAIT, Reason.RATE_CAP);
        ledger.checks += 1;
        if (block.timestamp < ledger.graceNotBefore) return (Outcome.WAIT, Reason.GRACE);

        Packet storage original = packets[messageId];
        bytes32 pending =
            ENDPOINT.inboundPayloadHash(RECEIVER, original.srcEid, original.sender, original.nonce);
        if (pending == bytes32(0)) {
            // Empty is not proof of delivery: the read model must find positive evidence.
            if (ledger.seenVerified) return _stop(ledger, Outcome.NO_PENDING, Reason.NO_PENDING);
            return (Outcome.NOT_VERIFIED, Reason.NOT_VERIFIED);
        }
        if (pending == NIL_PAYLOAD_HASH) return _stop(ledger, Outcome.PERMANENT, Reason.NIL_PAYLOAD);
        if (pending != ledger.commitment) {
            return _stop(ledger, Outcome.PERMANENT, Reason.COMMITMENT_MISMATCH);
        }
        ledger.seenVerified = true;
        if (_hasNonceGap(original)) return (Outcome.WAIT, Reason.NONCE_GAP);

        if (lane.readinessAdapter != address(0)) {
            (bool isReady, Reason notReady) = registryContract.readiness(ledger.laneId, original);
            if (!isReady) return (Outcome.WAIT, notReady);
        }
        if (ledger.attempts >= policy.maxExecutionAttempts) {
            return _stop(ledger, Outcome.BUDGET, Reason.ATTEMPT_CAP);
        }
        if (ledger.lastAttemptAt != 0 && block.timestamp < ledger.lastAttemptAt + policy.cooldownSeconds) {
            return (Outcome.WAIT, Reason.COOLDOWN);
        }
        uint32 executionGas = _executionGas(policy, ledger);
        if (executionGas == 0) return _stop(ledger, Outcome.BUDGET, Reason.GAS_CAP);
        if (gasleft() < uint256(executionGas) * 64 / 63 + POST_CALL_GAS) {
            return (Outcome.CALLBACK_GAS_LOW, Reason.CALLBACK_GAS_LOW);
        }

        ledger.attempts += 1;
        ledger.lastAttemptAt = uint64(block.timestamp);
        bool success = _execute(messageId, requestId, ledger.attempts, original, executionGas);
        if (success) {
            if (ENDPOINT.inboundPayloadHash(RECEIVER, original.srcEid, original.sender, original.nonce) != 0)
            {
                revert UnexpectedPostcondition(messageId);
            }
            ledger.delivered = true;
            return (Outcome.EXECUTED, Reason.DELIVERY_PROVEN);
        }
        bool canRetry = policy.allowGasRecovery && ledger.attempts < policy.maxExecutionAttempts;
        return (Outcome.RETRY_REVERTED, canRetry ? Reason.GAS_RETRY_ALLOWED : Reason.UNKNOWN_REVERT);
    }

    /// @dev Attempt k uses the k-th gas step; with gas recovery on, steps not above the gas the original
    /// execution already failed with are skipped. Zero means no step is left.
    function _executionGas(Policy memory policy, Ledger storage ledger) private view returns (uint32) {
        if (!policy.allowGasRecovery) return policy.executionGasSteps[0];
        for (uint256 i = ledger.attempts; i < policy.executionGasSteps.length; i++) {
            uint32 step = policy.executionGasSteps[i];
            if (step == 0) return 0;
            if (step > ledger.originalExecutionGas) return step;
        }
        return 0;
    }

    /// @dev EndpointV2 only lets nonce N clear once every nonce since the lazy nonce is verified.
    function _hasNonceGap(Packet storage original) private view returns (bool) {
        uint64 lazy = ENDPOINT.lazyInboundNonce(RECEIVER, original.srcEid, original.sender);
        if (original.nonce <= lazy + 1) return false;
        if (original.nonce - lazy - 1 > NONCE_GAP_SCAN_MAX) return true;
        for (uint64 nonce = lazy + 1; nonce < original.nonce; nonce++) {
            if (ENDPOINT.inboundPayloadHash(RECEIVER, original.srcEid, original.sender, nonce) == bytes32(0))
            {
                return true;
            }
        }
        return false;
    }

    function _execute(
        bytes32 messageId,
        bytes32 requestId,
        uint8 attempt,
        Packet storage original,
        uint32 executionGas
    ) private returns (bool success) {
        bytes memory receiveCall = abi.encodeCall(
            ILayerZeroEndpointV2.lzReceive,
            (
                Origin(original.srcEid, original.sender, original.nonce),
                RECEIVER,
                original.guid,
                original.message,
                ""
            )
        );
        address endpoint = address(ENDPOINT);
        uint256 gasBefore = gasleft();
        uint256 returnSize;
        bytes memory prefix = new bytes(REVERT_PREFIX_BYTES);
        // A plain call would copy the full revert data; the receiver is untrusted, so copy a bounded prefix.
        assembly ("memory-safe") {
            success := call(executionGas, endpoint, 0, add(receiveCall, 0x20), mload(receiveCall), 0, 0)
            returnSize := returndatasize()
            let copied := returnSize
            if gt(copied, REVERT_PREFIX_BYTES) { copied := REVERT_PREFIX_BYTES }
            returndatacopy(add(prefix, 0x20), 0, copied)
            mstore(prefix, copied)
        }
        uint256 gasUsed = gasBefore - gasleft();
        bytes4 selector = prefix.length >= 4 ? bytes4(prefix) : bytes4(0);
        emit ExecutionAttempt(
            messageId,
            requestId,
            attempt,
            executionGas,
            success,
            success ? bytes4(0) : selector,
            success ? bytes32(0) : keccak256(prefix),
            returnSize > REVERT_PREFIX_BYTES,
            gasUsed
        );
    }

    function _admitCheck(uint16 checksPerHourMax) private returns (bool) {
        if (block.timestamp >= hourStartedAt + 1 hours) {
            hourStartedAt = uint64(block.timestamp);
            checksThisHour = 0;
        }
        if (checksThisHour >= checksPerHourMax) return false;
        checksThisHour += 1;
        return true;
    }

    function _stop(Ledger storage ledger, Outcome outcome, Reason reason) private returns (Outcome, Reason) {
        ledger.stopped = true;
        return (outcome, reason);
    }

    function _emitResult(
        bytes32 messageId,
        bytes32 requestId,
        uint64 policyVersion,
        uint32 sequence,
        Outcome outcome,
        Reason reason
    ) private {
        Ledger storage ledger = ledgers[messageId];
        uint64 nextCheckAt;
        if (outcome == Outcome.WAIT || outcome == Outcome.NOT_VERIFIED || outcome == Outcome.RETRY_REVERTED) {
            (, Policy memory policy) = registryContract.lane(ledger.laneId);
            nextCheckAt = uint64(block.timestamp) + policy.cooldownSeconds;
        }
        emit AttemptResult(
            messageId,
            requestId,
            policyVersion,
            sequence,
            outcome,
            reason,
            ledger.checks,
            ledger.attempts,
            ledger.attempts,
            nextCheckAt,
            ledger.commitment
        );
    }
}
