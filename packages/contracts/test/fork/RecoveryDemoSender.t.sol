// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

import {Test, Vm} from "forge-std/Test.sol";
import {MessagingFee, MessagingReceipt} from "@layerzerolabs/oapp-evm/contracts/oapp/OAppSender.sol";
import {
    ILayerZeroEndpointV2
} from "@layerzerolabs/lz-evm-protocol-v2/contracts/interfaces/ILayerZeroEndpointV2.sol";
import {RecoveryDemoSender} from "../../src/demo/RecoveryDemoSender.sol";
import {RepriseSourceNotice} from "../../src/source/RepriseSourceNotice.sol";
import {Identity} from "../../src/recovery/Identity.sol";
import {Testnet} from "./Testnet.sol";

/// Runs against the real Sepolia EndpointV2 and default send library.
contract RecoveryDemoSenderForkTest is Test {
    bytes32 private constant PACKET_SENT = keccak256("PacketSent(bytes,bytes,address)");
    address private constant RECEIVER = address(0xB0B);
    address private constant BENEFICIARY = address(0xBEEF);
    uint128 private constant LOW_GAS = 40_000;

    RecoveryDemoSender private sender;
    address private operator = makeAddr("operator");

    function setUp() public {
        vm.createSelectFork("sepolia", Testnet.SEPOLIA_FORK_BLOCK);
        sender = new RecoveryDemoSender(
            Testnet.ENDPOINT,
            operator,
            Testnet.BASE_SEPOLIA_CHAIN_ID,
            Testnet.BASE_SEPOLIA_EID,
            Testnet.ENDPOINT,
            RECEIVER
        );
        vm.prank(operator);
        sender.setPeer(Testnet.BASE_SEPOLIA_EID, bytes32(uint256(uint160(RECEIVER))));
        vm.deal(operator, 1 ether);
    }

    function test_enrollsTheExactPacketItSends() public {
        MessagingFee memory fee = sender.quote(BENEFICIARY, 25e18, "ref", LOW_GAS);
        bytes memory message = sender.encodePayout(BENEFICIARY, 25e18, "ref");
        bytes32 senderBytes = bytes32(uint256(uint160(address(sender))));
        bytes32 guid = keccak256(
            abi.encodePacked(
                uint64(1),
                Testnet.SEPOLIA_EID,
                senderBytes,
                Testnet.BASE_SEPOLIA_EID,
                bytes32(uint256(uint160(RECEIVER)))
            )
        );
        bytes32 messageId = Identity.messageId(
            Testnet.BASE_SEPOLIA_CHAIN_ID,
            Testnet.ENDPOINT,
            RECEIVER,
            Testnet.SEPOLIA_EID,
            senderBytes,
            1,
            guid
        );

        vm.recordLogs();
        vm.expectEmit(address(sender));
        emit RepriseSourceNotice.PacketEnrolled(
            sender.LANE_ID(),
            messageId,
            guid,
            Testnet.SEPOLIA_EID,
            senderBytes,
            1,
            message,
            uint32(LOW_GAS),
            uint64(block.timestamp),
            uint64(block.timestamp) + sender.RECOVERY_WINDOW()
        );
        vm.prank(operator);
        MessagingReceipt memory receipt =
            sender.send{value: fee.nativeFee}(BENEFICIARY, 25e18, "ref", LOW_GAS);

        assertEq(receipt.guid, guid, "receipt GUID matches LayerZero GUID formula");
        bytes memory encodedPacket = _packetSentPayload(vm.getRecordedLogs());
        // PacketV1Codec: the payload (guid ‖ message) starts at byte 81.
        assertEq(
            keccak256(_slice(encodedPacket, 81)),
            Identity.commitment(guid, message),
            "PacketSent payload hashes to the enrolled commitment"
        );
    }

    function test_rejectsSendFromNonOwner() public {
        vm.expectRevert();
        sender.send{value: 0}(BENEFICIARY, 25e18, "ref", LOW_GAS);
    }

    function test_rejectsAmountAboveCap() public {
        uint256 amount = sender.AMOUNT_MAX() + 1;
        vm.prank(operator);
        vm.expectRevert(abi.encodeWithSelector(RecoveryDemoSender.AmountOutOfRange.selector, amount));
        sender.send{value: 0}(BENEFICIARY, amount, "ref", LOW_GAS);
    }

    function test_rejectsPeerOtherThanEnrolledReceiver() public {
        bytes32 otherPeer = bytes32(uint256(uint160(address(0xCAFE))));
        vm.startPrank(operator);
        sender.setPeer(Testnet.BASE_SEPOLIA_EID, otherPeer);
        vm.expectRevert(abi.encodeWithSelector(RecoveryDemoSender.PeerNotReceiver.selector, otherPeer));
        sender.send{value: 0}(BENEFICIARY, 25e18, "ref", LOW_GAS);
        vm.stopPrank();
    }

    function _packetSentPayload(Vm.Log[] memory logs) private pure returns (bytes memory) {
        for (uint256 i; i < logs.length; i++) {
            if (logs[i].emitter == Testnet.ENDPOINT && logs[i].topics[0] == PACKET_SENT) {
                (bytes memory encodedPayload,,) = abi.decode(logs[i].data, (bytes, bytes, address));
                return encodedPayload;
            }
        }
        revert("PacketSent not emitted");
    }

    function _slice(bytes memory data, uint256 start) private pure returns (bytes memory out) {
        out = new bytes(data.length - start);
        for (uint256 i; i < out.length; i++) {
            out[i] = data[i + start];
        }
    }
}
