// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

import {Origin} from "@layerzerolabs/lz-evm-protocol-v2/contracts/interfaces/ILayerZeroEndpointV2.sol";
import {AbstractCallback} from "reactive-lib/base/AbstractCallback.sol";
import {AbstractPayer} from "reactive-lib/base/AbstractPayer.sol";
import {Outcome, Reason} from "../../src/recovery/Codes.sol";
import {Identity, Packet} from "../../src/recovery/Identity.sol";
import {Policy} from "../../src/recovery/Policy.sol";
import {RecoveryExecutor, RecoveryRequest} from "../../src/recovery/RecoveryExecutor.sol";
import {RecoveryFixture} from "./RecoveryFixture.sol";
import {Testnet} from "./Testnet.sol";

contract RecoveryExecutorForkTest is RecoveryFixture {
    function test_waitsWhilePausedThenDeliversOriginalAfterResume() public {
        Packet memory packet = _packet(1);
        _verify(packet);
        vm.prank(operator);
        receiver.pause();
        vm.warp(block.timestamp + 31);

        (Outcome outcome, Reason reason) = _deliver(_request(packet, 0, 1, 0));
        _assertResult(outcome, reason, Outcome.WAIT, Reason.RECEIVER_PAUSED, "while paused");
        assertEq(_pendingHash(packet), Identity.commitment(packet.guid, packet.message), "no endpoint call");
        assertEq(executor.ledgerOf(_messageId(packet)).attempts, 0, "pause consumes no attempt");

        vm.prank(operator);
        receiver.resume();
        (outcome, reason) = _deliver(_request(packet, 0, 1, 0));
        // The first rung (150k) is above the 40k original gas and enough for a payout.
        _assertResult(outcome, reason, Outcome.EXECUTED, Reason.DELIVERY_PROVEN, "after resume");
        assertEq(token.balanceOf(BENEFICIARY), AMOUNT, "original instruction paid once");
        assertTrue(executor.isDelivered(_messageId(packet)), "ledger records delivery");
    }

    function test_climbsGasLadderAfterRevertedAttempt() public {
        Policy memory policy = defaultPolicy();
        policy.version = 2;
        policy.executionGasSteps = [uint32(45_000), 250_000, 400_000];
        vm.prank(operator);
        registry.updatePolicy(laneId, policy);
        Packet memory packet = _packet(1);
        _verify(packet);
        vm.warp(block.timestamp + 31);

        (Outcome outcome, Reason reason) = _deliver(_request(packet, 0, 2, 0));
        _assertResult(outcome, reason, Outcome.RETRY_REVERTED, Reason.GAS_RETRY_ALLOWED, "45k attempt");
        assertEq(_pendingHash(packet), Identity.commitment(packet.guid, packet.message), "commitment kept");

        (outcome, reason) = _deliver(_request(packet, 1, 2, 0));
        _assertResult(outcome, reason, Outcome.WAIT, Reason.COOLDOWN, "inside cooldown");

        vm.warp(block.timestamp + 21);
        (outcome, reason) = _deliver(_request(packet, 1, 2, 0));
        _assertResult(outcome, reason, Outcome.EXECUTED, Reason.DELIVERY_PROVEN, "250k attempt");
        assertEq(token.balanceOf(BENEFICIARY), AMOUNT, "paid once");
    }

    function test_stopsWhenAnotherExecutorDeliversFirst() public {
        Packet memory packet = _packet(1);
        _verify(packet);
        vm.prank(operator);
        receiver.pause();
        vm.warp(block.timestamp + 31);
        _deliver(_request(packet, 0, 1, 0));
        vm.prank(operator);
        receiver.resume();

        ENDPOINT.lzReceive(
            Origin(packet.srcEid, packet.sender, packet.nonce),
            address(receiver),
            packet.guid,
            packet.message,
            ""
        );
        (Outcome outcome, Reason reason) = _deliver(_request(packet, 0, 1, 0));

        _assertResult(outcome, reason, Outcome.NO_PENDING, Reason.NO_PENDING, "after external delivery");
        assertEq(token.balanceOf(BENEFICIARY), AMOUNT, "exactly one payout");
        assertFalse(executor.isDelivered(_messageId(packet)), "not claimed as Reprise delivery");
    }

    function test_reportsNotVerifiedBeforeDvnVerification() public {
        Packet memory packet = _packet(1);
        vm.warp(block.timestamp + 31);

        (Outcome outcome, Reason reason) = _deliver(_request(packet, 0, 1, 0));

        _assertResult(outcome, reason, Outcome.NOT_VERIFIED, Reason.NOT_VERIFIED, "unverified");
    }

    function test_waitsForGraceBeforeReadingEndpoint() public {
        Packet memory packet = _packet(1);
        _verify(packet);

        (Outcome outcome, Reason reason) = _deliver(_request(packet, 0, 1, 0));

        _assertResult(outcome, reason, Outcome.WAIT, Reason.GRACE, "inside grace");
    }

    function test_waitsOnNonceGap() public {
        Packet memory packet = _packet(2);
        _verify(packet);
        vm.warp(block.timestamp + 31);

        (Outcome outcome, Reason reason) = _deliver(_request(packet, 0, 1, 0));

        _assertResult(outcome, reason, Outcome.WAIT, Reason.NONCE_GAP, "nonce 1 unverified");
    }

    function test_rejectsCallbackNotFromProxy() public {
        RecoveryRequest memory request = _request(_packet(1), 0, 1, 0);
        vm.expectRevert(
            abi.encodeWithSelector(
                AbstractPayer.NotAuthorized.selector, address(this), Testnet.BASE_CALLBACK_PROXY
            )
        );
        executor.recover(reactiveContract, request);
    }

    function test_rejectsCallbackFromOtherReactiveContract() public {
        RecoveryRequest memory request = _request(_packet(1), 0, 1, 0);
        address impostor = makeAddr("impostor");
        vm.prank(Testnet.BASE_CALLBACK_PROXY);
        vm.expectRevert(
            abi.encodeWithSelector(
                AbstractCallback.CallbackNotAuthorized.selector, impostor, reactiveContract
            )
        );
        executor.recover(impostor, request);
    }

    function test_rejectsRequestWhosePacketDoesNotMatchItsCommitment() public {
        RecoveryRequest memory request = _request(_packet(1), 0, 1, 0);
        request.packet.message = abi.encode(BENEFICIARY, AMOUNT * 2, bytes32("ref"));
        vm.prank(Testnet.BASE_CALLBACK_PROXY);
        vm.expectRevert(
            abi.encodeWithSelector(RecoveryExecutor.InconsistentRequest.selector, request.messageId)
        );
        executor.recover(reactiveContract, request);
    }

    function test_replayedRequestIdIsDuplicateAndOlderSequenceIsStale() public {
        Packet memory packet = _packet(1);
        _verify(packet);
        RecoveryRequest memory first = _request(packet, 0, 1, 0);
        RecoveryRequest memory second = _request(packet, 0, 1, 0);
        _deliver(second);

        (Outcome outcome, Reason reason) = _deliver(second);
        _assertResult(outcome, reason, Outcome.DUPLICATE, Reason.NONE, "replayed request");
        (outcome, reason) = _deliver(first);
        _assertResult(outcome, reason, Outcome.STALE, Reason.NONE, "older sequence");
        assertEq(executor.ledgerOf(_messageId(packet)).checks, 1, "replays consume no checks");
    }

    function test_cancelStopsUntilRecheckIsAuthorized() public {
        Packet memory packet = _packet(1);
        _verify(packet);
        vm.warp(block.timestamp + 31);
        bytes32 messageId = _messageId(packet);
        vm.prank(operator);
        receiver.pause();
        _deliver(_request(packet, 0, 1, 0));
        vm.prank(operator);
        registry.cancelMessage(messageId);

        (Outcome outcome, Reason reason) = _deliver(_request(packet, 0, 1, 0));
        _assertResult(outcome, reason, Outcome.CANCELLED, Reason.NONE, "cancelled");

        vm.startPrank(operator);
        receiver.resume();
        registry.authorizeRecheck(messageId, Identity.commitment(packet.guid, packet.message));
        vm.stopPrank();
        (outcome, reason) = _deliver(_request(packet, 0, 1, 0));
        _assertResult(outcome, reason, Outcome.STALE, Reason.GENERATION, "old generation after recheck");
        (outcome, reason) = _deliver(_request(packet, 0, 1, 1));
        _assertResult(outcome, reason, Outcome.EXECUTED, Reason.DELIVERY_PROVEN, "new generation");
    }

    function test_appPauseHoldsRetriesWithoutConsumingChecks() public {
        Packet memory packet = _packet(1);
        _verify(packet);
        vm.warp(block.timestamp + 31);
        vm.prank(operator);
        registry.setAppPaused(true);

        (Outcome outcome, Reason reason) = _deliver(_request(packet, 0, 1, 0));

        _assertResult(outcome, reason, Outcome.WAIT, Reason.APP_PAUSED, "app paused");
        assertEq(executor.ledgerOf(_messageId(packet)).checks, 0, "pause consumes no checks");
    }

    function test_requestUnderOldPolicyVersionIsStale() public {
        Packet memory packet = _packet(1);
        _verify(packet);
        Policy memory policy = defaultPolicy();
        policy.version = 2;
        vm.prank(operator);
        registry.updatePolicy(laneId, policy);

        (Outcome outcome, Reason reason) = _deliver(_request(packet, 0, 1, 0));

        _assertResult(outcome, reason, Outcome.STALE, Reason.POLICY_VERSION, "version 1 after version 2");
    }

    function test_stopsAfterRecoveryWindow() public {
        Packet memory packet = _packet(1);
        _verify(packet);
        RecoveryRequest memory request = _request(packet, 0, 1, 0);
        request.deadline = sentAt + 60;
        _deliver(request);
        vm.warp(block.timestamp + 61);

        (Outcome outcome, Reason reason) = _deliver(_request(packet, 0, 1, 0));

        _assertResult(outcome, reason, Outcome.EXPIRED, Reason.EXPIRED, "past deadline");
    }

    function test_stopsAtCheckBudget() public {
        Packet memory packet = _packet(1);
        _verify(packet);
        vm.prank(operator);
        receiver.pause();
        vm.warp(block.timestamp + 31);
        for (uint256 i; i < defaultPolicy().maxChecks; i++) {
            _deliver(_request(packet, 0, 1, 0));
        }

        (Outcome outcome, Reason reason) = _deliver(_request(packet, 0, 1, 0));

        _assertResult(outcome, reason, Outcome.BUDGET, Reason.CHECK_CAP, "after max checks");
    }

    function test_manualRetrySharesLedgerAndRequiresOperator() public {
        Packet memory packet = _packet(1);
        _verify(packet);
        bytes32 messageId = _messageId(packet);
        _deliver(_request(packet, 0, 1, 0));
        vm.warp(block.timestamp + 31);

        vm.expectRevert(abi.encodeWithSelector(RecoveryExecutor.NotOperator.selector, address(this)));
        executor.manualRetry(messageId, 1);

        vm.recordLogs();
        vm.prank(operator);
        executor.manualRetry(messageId, 1);
        (Outcome outcome, Reason reason) = _lastResult(vm.getRecordedLogs());
        _assertResult(outcome, reason, Outcome.EXECUTED, Reason.DELIVERY_PROVEN, "manual retry");
        assertEq(executor.ledgerOf(messageId).checks, 2, "manual check counted on the same ledger");
    }
}
