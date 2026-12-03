// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {OAppCore} from "@layerzerolabs/oapp-evm/contracts/oapp/OAppCore.sol";
import {
    OAppSender,
    MessagingFee,
    MessagingReceipt
} from "@layerzerolabs/oapp-evm/contracts/oapp/OAppSender.sol";
import {OptionsBuilder} from "@layerzerolabs/oapp-evm/contracts/oapp/libs/OptionsBuilder.sol";
import {
    ILayerZeroEndpointV2
} from "@layerzerolabs/lz-evm-protocol-v2/contracts/interfaces/ILayerZeroEndpointV2.sol";
import {RepriseSourceNotice} from "../source/RepriseSourceNotice.sol";

/// @title RecoveryDemoSender
/// @notice RecoveryDemoSender sends payout instructions from Ethereum Sepolia to the demo receiver on Base
/// Sepolia and enrolls each one for recovery in the same transaction.
/// @dev The caller chooses the destination execution gas so the live demo can produce a genuine
/// out-of-gas failure; production apps would enforce options instead.
contract RecoveryDemoSender is OAppSender, RepriseSourceNotice {
    using OptionsBuilder for bytes;

    /// @notice AMOUNT_MAX bounds a single payout so one instruction cannot drain the demo inventory.
    uint256 public constant AMOUNT_MAX = 1_000e18;

    /// @notice RECOVERY_WINDOW is how long the application asks Reprise to keep trying.
    uint64 public constant RECOVERY_WINDOW = 24 hours;

    uint32 private immutable DST_EID;
    bytes32 private immutable RECEIVER_PEER;

    error InvalidBeneficiary();
    error AmountOutOfRange(uint256 amount);
    error PeerNotReceiver(bytes32 peer);

    constructor(
        address endpoint,
        address owner,
        uint256 dstChainId,
        uint32 dstEid,
        address dstEndpoint,
        address receiver
    )
        OAppCore(endpoint, owner)
        Ownable(owner)
        RepriseSourceNotice(dstChainId, ILayerZeroEndpointV2(endpoint).eid(), dstEid, dstEndpoint, receiver)
    {
        DST_EID = dstEid;
        RECEIVER_PEER = bytes32(uint256(uint160(receiver)));
    }

    /// @notice quote returns the LayerZero fee for sending one payout instruction.
    function quote(address beneficiary, uint256 amount, bytes32 payoutRef, uint128 executionGas)
        external
        view
        returns (MessagingFee memory)
    {
        return _quote(DST_EID, encodePayout(beneficiary, amount, payoutRef), _options(executionGas), false);
    }

    /// @notice send transmits one payout instruction and enrolls it with Reprise.
    function send(address beneficiary, uint256 amount, bytes32 payoutRef, uint128 executionGas)
        external
        payable
        onlyOwner
        returns (MessagingReceipt memory receipt)
    {
        if (beneficiary == address(0)) revert InvalidBeneficiary();
        if (amount == 0 || amount > AMOUNT_MAX) revert AmountOutOfRange(amount);
        // The enrollment names the receiver fixed at construction; a different peer would enroll the
        // wrong route.
        bytes32 peer = peers[DST_EID];
        if (peer != RECEIVER_PEER) revert PeerNotReceiver(peer);

        bytes memory message = encodePayout(beneficiary, amount, payoutRef);
        receipt = _lzSend(DST_EID, message, _options(executionGas), MessagingFee(msg.value, 0), msg.sender);
        // forge-lint: disable-next-line(unsafe-typecast)
        uint64 requestedExpiry = uint64(block.timestamp) + RECOVERY_WINDOW;
        _enroll(receipt.guid, receipt.nonce, message, executionGas, requestedExpiry);
    }

    /// @notice encodePayout is the canonical message format the demo receiver decodes.
    function encodePayout(address beneficiary, uint256 amount, bytes32 payoutRef)
        public
        pure
        returns (bytes memory)
    {
        return abi.encode(beneficiary, amount, payoutRef);
    }

    function _options(uint128 executionGas) private pure returns (bytes memory) {
        return OptionsBuilder.newOptions().addExecutorLzReceiveOption(executionGas, 0);
    }
}
