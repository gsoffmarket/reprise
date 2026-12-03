// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

import {Test} from "forge-std/Test.sol";
import {
    ILayerZeroEndpointV2,
    Origin
} from "@layerzerolabs/lz-evm-protocol-v2/contracts/interfaces/ILayerZeroEndpointV2.sol";
import {DemoToken} from "../../src/demo/DemoToken.sol";
import {RecoveryDemoReceiver} from "../../src/demo/RecoveryDemoReceiver.sol";
import {IRecoveryReadiness} from "../../src/interfaces/IRecoveryReadiness.sol";
import {Reason} from "../../src/recovery/Codes.sol";
import {Identity, Packet} from "../../src/recovery/Identity.sol";
import {Testnet} from "./Testnet.sol";

/// Runs against the real Base Sepolia EndpointV2. Verification is the one step faked: the test calls
/// endpoint.verify as the default receive library, exactly as a DVN quorum would cause it to.
contract RecoveryDemoReceiverForkTest is Test {
    ILayerZeroEndpointV2 private constant ENDPOINT = ILayerZeroEndpointV2(Testnet.ENDPOINT);
    bytes32 private constant SOURCE_SENDER = bytes32(uint256(uint160(address(0x5E4D))));
    address private constant BENEFICIARY = address(0xBEEF);
    uint256 private constant AMOUNT = 25e18;

    DemoToken private token;
    RecoveryDemoReceiver private receiver;
    address private operator = makeAddr("operator");

    function setUp() public {
        vm.createSelectFork("base_sepolia", Testnet.BASE_SEPOLIA_FORK_BLOCK);
        token = new DemoToken(address(this), 1_000_000e18);
        receiver = new RecoveryDemoReceiver(Testnet.ENDPOINT, operator, token);
        token.transfer(address(receiver), 10_000e18);
        vm.prank(operator);
        receiver.setPeer(Testnet.SEPOLIA_EID, SOURCE_SENDER);
    }

    function test_deliversPayoutThroughEndpoint() public {
        (Origin memory origin, Packet memory packet) = _verified(1);

        ENDPOINT.lzReceive(origin, address(receiver), packet.guid, packet.message, "");

        assertEq(token.balanceOf(BENEFICIARY), AMOUNT, "beneficiary balance after delivery");
        assertTrue(receiver.delivered(packet.guid), "delivered flag");
        assertEq(_pendingHash(1), bytes32(0), "commitment cleared after delivery");
    }

    function test_pausedDeliveryRevertsAndKeepsCommitment() public {
        (Origin memory origin, Packet memory packet) = _verified(1);
        vm.prank(operator);
        receiver.pause();

        vm.expectRevert(RecoveryDemoReceiver.ReceiverPaused.selector);
        ENDPOINT.lzReceive(origin, address(receiver), packet.guid, packet.message, "");

        assertEq(_pendingHash(1), Identity.commitment(packet.guid, packet.message), "commitment kept");
        (bool isReady, Reason reason) = receiver.ready(bytes32(0), packet);
        assertFalse(isReady, "ready while paused");
        assertEq(uint8(reason), uint8(Reason.RECEIVER_PAUSED), "reason while paused");
    }

    function test_resumeEmitsReadinessAndAllowsOriginalDelivery() public {
        (Origin memory origin, Packet memory packet) = _verified(1);
        vm.startPrank(operator);
        receiver.pause();
        vm.expectEmit(address(receiver));
        emit IRecoveryReadiness.RecoveryReady(1);
        receiver.resume();
        vm.stopPrank();

        ENDPOINT.lzReceive(origin, address(receiver), packet.guid, packet.message, "");

        assertEq(token.balanceOf(BENEFICIARY), AMOUNT, "beneficiary balance after resume");
    }

    function test_lowGasExecutionFailsAndKeepsCommitment() public {
        (Origin memory origin, Packet memory packet) = _verified(1);
        bytes memory call = abi.encodeCall(
            ILayerZeroEndpointV2.lzReceive, (origin, address(receiver), packet.guid, packet.message, "")
        );

        (bool success,) = address(ENDPOINT).call{gas: 40_000}(call);

        assertFalse(success, "40k gas must not be enough for a payout");
        assertEq(_pendingHash(1), Identity.commitment(packet.guid, packet.message), "commitment kept");
        assertEq(token.balanceOf(BENEFICIARY), 0, "no payout on failed execution");
    }

    function test_rejectsSecondDeliveryOfSamePacket() public {
        (Origin memory origin, Packet memory packet) = _verified(1);
        ENDPOINT.lzReceive(origin, address(receiver), packet.guid, packet.message, "");

        vm.expectRevert();
        ENDPOINT.lzReceive(origin, address(receiver), packet.guid, packet.message, "");

        assertEq(token.balanceOf(BENEFICIARY), AMOUNT, "paid exactly once");
    }

    function test_reportsNotReadyWhenInventoryIsShort() public {
        (, Packet memory packet) = _verified(1);
        uint256 inventory = token.balanceOf(address(receiver));
        vm.prank(address(receiver));
        token.transfer(address(1), inventory);

        (bool isReady, Reason reason) = receiver.ready(bytes32(0), packet);

        assertFalse(isReady, "ready with empty inventory");
        assertEq(uint8(reason), uint8(Reason.READINESS_FALSE), "reason with empty inventory");
    }

    function _verified(uint64 nonce) private returns (Origin memory origin, Packet memory packet) {
        origin = Origin(Testnet.SEPOLIA_EID, SOURCE_SENDER, nonce);
        bytes memory message = abi.encode(BENEFICIARY, AMOUNT, bytes32("ref"));
        bytes32 guid = keccak256(abi.encode("guid", nonce));
        packet = Packet(origin.srcEid, origin.sender, nonce, guid, message);
        vm.prank(Testnet.BASE_RECEIVE_LIB);
        ENDPOINT.verify(origin, address(receiver), Identity.commitment(guid, message));
    }

    function _pendingHash(uint64 nonce) private view returns (bytes32) {
        return ENDPOINT.inboundPayloadHash(address(receiver), Testnet.SEPOLIA_EID, SOURCE_SENDER, nonce);
    }
}
