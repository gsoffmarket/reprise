// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

import {Vm} from "forge-std/Test.sol";
import {Origin} from "@layerzerolabs/lz-evm-protocol-v2/contracts/interfaces/ILayerZeroEndpointV2.sol";
import {ISystemContract} from "reactive-lib/interfaces/ISystemContract.sol";
import {Identity, Packet} from "../../src/recovery/Identity.sol";
import {Policy} from "../../src/recovery/Policy.sol";
import {RepriseReactive} from "../../src/reactive/RepriseReactive.sol";
import {RepriseSourceNotice} from "../../src/source/RepriseSourceNotice.sol";
import {RecoveryFixture} from "./RecoveryFixture.sol";
import {Testnet} from "./Testnet.sol";

// EndpointV2 exposes lzReceiveAlert, but the published interface omits it.
interface EndpointAlerts {
    function lzReceiveAlert(
        Origin calldata origin,
        address receiver,
        bytes32 guid,
        uint256 gas,
        uint256 value,
        bytes calldata message,
        bytes calldata extraData,
        bytes calldata reason
    ) external;
}

/// End-to-end recovery loop: source enrollment → endpoint alert → reactive scheduling → authenticated
/// callback → real EndpointV2 execution → result consumed by the reactive contract. Only the network
/// transport between chains is simulated (see RecoveryFixture._relay and _pump).
contract RecoveryLoopForkTest is RecoveryFixture {
    address private constant LZ_EXECUTOR = 0x8A3D588D9f6AC041476b094f97FF94ec30169d3D;
    address private constant CRON_EMITTER = 0x0000000000000000000000000000000000fffFfF;
    // The callback proxy keeps about this much of the requested gas limit for its own accounting.
    uint64 private constant PROXY_OVERHEAD_GAS = 130_000;

    function setUp() public override {
        super.setUp();
        vm.prank(operator);
        rc.setCron(true);
    }

    function test_waitsForResumeThenDeliversOriginalOnce() public {
        Packet memory packet = _packet(1);
        bytes32 messageId = _messageId(packet);
        vm.prank(operator);
        receiver.pause();
        _enroll(packet);
        _verify(packet);
        _alert(packet, "paused");

        assertEq(_pump(), 0, "no callback inside grace");
        vm.warp(block.timestamp + 31);
        _cron();
        assertEq(_pump(), 1, "one check after grace");
        assertEq(
            uint8(rc.messageOf(messageId).status), uint8(RepriseReactive.Status.WAIT_CONDITION), "waiting"
        );
        assertEq(token.balanceOf(BENEFICIARY), 0, "nothing paid while paused");

        vm.recordLogs();
        vm.prank(operator);
        receiver.resume();
        _relay(vm.getRecordedLogs());

        assertEq(_pump(), 1, "resume triggers exactly one more callback");
        assertEq(token.balanceOf(BENEFICIARY), AMOUNT, "original instruction paid once");
        assertEq(
            uint8(rc.messageOf(messageId).status), uint8(RepriseReactive.Status.STOPPED_DELIVERED), "stopped"
        );
        _cron();
        assertEq(_pump(), 0, "no further callbacks once delivered");
    }

    function test_retriesWithMoreGasAfterOutOfGasFailure() public {
        Policy memory policy = defaultPolicy();
        policy.version = 2;
        policy.executionGasSteps = [uint32(45_000), 250_000, 400_000];
        _updatePolicy(policy);
        Packet memory packet = _packet(1);
        _enroll(packet);
        _verify(packet);
        _originalExecution(packet);

        vm.warp(block.timestamp + 31);
        _cron();
        assertEq(_pump(), 1, "first rung");
        assertEq(token.balanceOf(BENEFICIARY), 0, "45k rung fails");
        vm.warp(block.timestamp + 21);
        _cron();
        assertEq(_pump(), 1, "second rung after cooldown");

        assertEq(token.balanceOf(BENEFICIARY), AMOUNT, "250k rung delivers");
        assertEq(executor.ledgerOf(_messageId(packet)).attempts, 2, "two execution attempts");
    }

    function test_fabricatedAlertForUnknownPacketRequestsNothing() public {
        Packet memory unknown = _packet(7);
        _verify(_packet(1));
        _alert(unknown, "forged");
        vm.warp(block.timestamp + 31);
        _cron();

        assertEq(_pump(), 0, "no callback for an unenrolled packet");
    }

    function test_matchingAlertCannotSkipGrace() public {
        Packet memory packet = _packet(1);
        _enroll(packet);
        _verify(packet);
        _alert(packet, "forged early");
        _cron();

        assertEq(_pump(), 0, "alert does not shorten grace");
    }

    function test_cancelOnBaseStopsScheduling() public {
        Packet memory packet = _packet(1);
        bytes32 messageId = _messageId(packet);
        _enroll(packet);
        vm.recordLogs();
        vm.prank(operator);
        registry.cancelMessage(messageId);
        _relay(vm.getRecordedLogs());
        vm.warp(block.timestamp + 31);
        _cron();

        assertEq(_pump(), 0, "cancelled message is not checked");
        assertEq(uint8(rc.messageOf(messageId).status), uint8(RepriseReactive.Status.CANCELLED), "cancelled");
    }

    function test_policyChangeSuspendsQueuedWork() public {
        Packet memory packet = _packet(1);
        _enroll(packet);
        Policy memory policy = defaultPolicy();
        policy.version = 2;
        _updatePolicy(policy);
        vm.warp(block.timestamp + 31);
        _cron();

        assertEq(_pump(), 0, "old-version work is frozen");
        assertEq(
            uint8(rc.messageOf(_messageId(packet)).status),
            uint8(RepriseReactive.Status.SUSPENDED_POLICY),
            "suspended"
        );
    }

    function test_enrollmentFromWrongSenderIsRejected() public {
        Packet memory packet = _packet(1);
        packet.sender = bytes32(uint256(0xBAD));
        _enroll(packet);

        assertEq(
            uint8(rc.messageOf(_messageId(packet)).status), uint8(RepriseReactive.Status.NONE), "not enrolled"
        );
    }

    function test_subscribesToEveryRequiredSource() public view {
        // Enrollment, alert, registry, readiness, executor results and cron.
        assertEq(system.activeFilterCount(address(rc)), 6, "active subscriptions");
    }

    function _enroll(Packet memory packet) private {
        bytes32[] memory topics = new bytes32[](4);
        topics[0] = RepriseSourceNotice.PacketEnrolled.selector;
        topics[1] = laneId;
        topics[2] = _messageId(packet);
        topics[3] = packet.guid;
        bytes memory data = abi.encode(
            packet.srcEid,
            packet.sender,
            packet.nonce,
            packet.message,
            ORIGINAL_GAS,
            sentAt,
            sentAt + 24 hours
        );
        _react(Testnet.SEPOLIA_CHAIN_ID, address(0x5E4D), topics, data);
    }

    function _alert(Packet memory packet, bytes memory reason) private {
        vm.recordLogs();
        vm.prank(LZ_EXECUTOR);
        EndpointAlerts(address(ENDPOINT))
            .lzReceiveAlert(
                Origin(packet.srcEid, packet.sender, packet.nonce),
                address(receiver),
                packet.guid,
                ORIGINAL_GAS,
                0,
                packet.message,
                "",
                reason
            );
        _relay(vm.getRecordedLogs());
    }

    /// The LayerZero executor's own first attempt with the gas the source app asked for.
    function _originalExecution(Packet memory packet) private {
        vm.prank(LZ_EXECUTOR);
        (bool success,) = address(ENDPOINT).call{gas: ORIGINAL_GAS}(
            abi.encodeCall(
                ENDPOINT.lzReceive,
                (
                    Origin(packet.srcEid, packet.sender, packet.nonce),
                    address(receiver),
                    packet.guid,
                    packet.message,
                    ""
                )
            )
        );
        assertFalse(success, "original execution must fail for this scenario");
        _alert(packet, "out of gas");
    }

    function _cron() private {
        bytes32[] memory topics = new bytes32[](2);
        topics[0] = keccak256("Cron100(uint256)");
        topics[1] = bytes32(block.number);
        _react(block.chainid, CRON_EMITTER, topics, "");
    }

    function _updatePolicy(Policy memory policy) private {
        vm.recordLogs();
        vm.prank(operator);
        registry.updatePolicy(laneId, policy);
        _relay(vm.getRecordedLogs());
    }

    /// Delivers queued callbacks through the proxy and feeds their results back, until none are queued.
    function _pump() private returns (uint256 delivered) {
        for (uint256 round; round < 8; round++) {
            ISystemContract.CallbackConfiguration_V_1_0[] memory callbacks = system.takeCallbacks();
            if (callbacks.length == 0) return delivered;
            for (uint256 i; i < callbacks.length; i++) {
                bytes memory payload = callbacks[i].payload;
                // The proxy writes the requesting reactive contract into the first argument.
                address rcAddress = reactiveContract;
                assembly {
                    mstore(add(payload, 0x24), rcAddress)
                }
                vm.recordLogs();
                vm.prank(Testnet.BASE_CALLBACK_PROXY);
                (bool success,) =
                    callbacks[i].recipient.call{gas: callbacks[i].gasLimit - PROXY_OVERHEAD_GAS}(payload);
                assertTrue(success, "callback reverted");
                delivered++;
                Vm.Log[] memory logs = vm.getRecordedLogs();
                _relay(logs);
            }
        }
        revert("callbacks did not settle");
    }
}
