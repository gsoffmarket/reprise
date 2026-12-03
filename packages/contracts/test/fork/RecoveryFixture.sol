// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

import {Test, Vm} from "forge-std/Test.sol";
import {
    ILayerZeroEndpointV2,
    Origin
} from "@layerzerolabs/lz-evm-protocol-v2/contracts/interfaces/ILayerZeroEndpointV2.sol";
import {IPayable} from "reactive-lib/interfaces/IPayable.sol";
import {DemoToken} from "../../src/demo/DemoToken.sol";
import {RecoveryDemoReceiver} from "../../src/demo/RecoveryDemoReceiver.sol";
import {Outcome, Reason} from "../../src/recovery/Codes.sol";
import {Identity, Lane, Packet} from "../../src/recovery/Identity.sol";
import {Policy} from "../../src/recovery/Policy.sol";
import {RecoveryExecutor, RecoveryRequest} from "../../src/recovery/RecoveryExecutor.sol";
import {RecoveryRegistry} from "../../src/recovery/RecoveryRegistry.sol";
import {RepriseReactive} from "../../src/reactive/RepriseReactive.sol";
import {IReactive} from "reactive-lib/interfaces/IReactive.sol";
import {ReactiveSystemDouble} from "../support/ReactiveSystemDouble.sol";
import {Testnet} from "./Testnet.sol";

/// Deploys one Reprise instance on a Base Sepolia fork against the real EndpointV2 and the real
/// Reactive callback proxy address. Callbacks are delivered by pranking as that proxy, which is the
/// one thing the Reactive Network does that a fork cannot.
abstract contract RecoveryFixture is Test {
    bytes32 internal constant ATTEMPT_RESULT = keccak256(
        "AttemptResult(bytes32,bytes32,uint64,uint32,uint8,uint8,uint8,uint8,uint8,uint64,bytes32)"
    );
    ILayerZeroEndpointV2 internal constant ENDPOINT = ILayerZeroEndpointV2(Testnet.ENDPOINT);
    bytes32 internal constant SOURCE_SENDER = bytes32(uint256(uint160(address(0x5E4D))));
    address internal constant BENEFICIARY = address(0xBEEF);
    uint256 internal constant AMOUNT = 25e18;
    uint32 internal constant ORIGINAL_GAS = 40_000;

    address internal operator = makeAddr("operator");
    address internal constant SYSTEM = 0x8888888888888888888888888888888888888888;
    address internal reactiveContract;
    RepriseReactive internal rc;
    ReactiveSystemDouble internal system;
    DemoToken internal token;
    RecoveryDemoReceiver internal receiver;
    RecoveryRegistry internal registry;
    RecoveryExecutor internal executor;
    bytes32 internal laneId;
    uint32 internal sequence;
    uint64 internal sentAt;

    function setUp() public virtual {
        vm.createSelectFork("base_sepolia", Testnet.BASE_SEPOLIA_FORK_BLOCK);
        sentAt = uint64(block.timestamp);
        token = new DemoToken(address(this), 1_000_000e18);
        receiver = new RecoveryDemoReceiver(Testnet.ENDPOINT, operator, token);
        token.transfer(address(receiver), 10_000e18);

        vm.startPrank(operator);
        receiver.setPeer(Testnet.SEPOLIA_EID, SOURCE_SENDER);
        registry = new RecoveryRegistry(operator, address(receiver), Testnet.ENDPOINT);
        laneId = Identity.laneId(_lane(), block.chainid);
        vm.etch(SYSTEM, address(new ReactiveSystemDouble()).code);
        system = ReactiveSystemDouble(SYSTEM);
        rc = new RepriseReactive(operator, _route());
        reactiveContract = address(rc);
        executor =
            new RecoveryExecutor(IPayable(payable(Testnet.BASE_CALLBACK_PROXY)), reactiveContract, registry);
        registry.bindExecutor(address(executor));
        rc.setExecutor(address(executor));
        vm.recordLogs();
        registry.registerLane(_lane(), defaultPolicy());
        vm.stopPrank();
        _relay(vm.getRecordedLogs());
    }

    function _route() internal view returns (RepriseReactive.Route memory) {
        return RepriseReactive.Route({
            sourceChainId: Testnet.SEPOLIA_CHAIN_ID,
            sourceEmitter: address(0x5E4D),
            destinationChainId: block.chainid,
            endpoint: Testnet.ENDPOINT,
            receiver: address(receiver),
            registry: address(registry),
            readinessEmitter: address(receiver),
            laneId: laneId
        });
    }

    /// Hands every log the reactive contract is subscribed to over to react(), as the network would.
    /// Logs from the source emitter are attributed to Sepolia; everything else to this fork's chain.
    function _relay(Vm.Log[] memory logs) internal {
        for (uint256 i; i < logs.length; i++) {
            uint256 chainId = logs[i].emitter == address(0x5E4D) ? Testnet.SEPOLIA_CHAIN_ID : block.chainid;
            _react(chainId, logs[i].emitter, logs[i].topics, logs[i].data);
        }
    }

    function _react(uint256 chainId, address emitter, bytes32[] memory topics, bytes memory data) internal {
        if (!system.matches(reactiveContract, chainId, emitter, topics)) return;
        uint256[4] memory t;
        for (uint256 i; i < topics.length; i++) {
            t[i] = uint256(topics[i]);
        }
        IReactive.LogRecord memory record = IReactive.LogRecord({
            chainId: chainId,
            contractAddress: emitter,
            topic0: t[0],
            topic1: t[1],
            topic2: t[2],
            topic3: t[3],
            data: data,
            blockNumber: block.number,
            opCode: topics.length,
            blockHash: uint256(blockhash(block.number - 1)),
            txHash: 0,
            logIndex: 0
        });
        vm.prank(SYSTEM);
        uint256 gasBefore = gasleft();
        rc.react(record);
        // Reactive Network caps a reactive transaction at 900,000 gas.
        assertLt(gasBefore - gasleft(), 900_000, "react() within the Reactive gas cap");
    }

    function defaultPolicy() internal pure returns (Policy memory) {
        return Policy({
            version: 1,
            graceSeconds: 30,
            cooldownSeconds: 20,
            callbackTimeoutSeconds: 120,
            recoveryWindowSeconds: 24 hours,
            executionGasSteps: [uint32(150_000), 250_000, 400_000],
            callbackGasLimit: 750_000,
            maxExecutionAttempts: 3,
            maxChecks: 8,
            maxChecksPerHour: 24,
            maxEnrolled: 12,
            maxPayloadBytes: 512,
            allowGasRecovery: true,
            allowConditionRecovery: true,
            allowTimeoutRecovery: true,
            enabled: true
        });
    }

    function _lane() internal view returns (Lane memory) {
        return Lane({
            srcChainId: Testnet.SEPOLIA_CHAIN_ID,
            srcEid: Testnet.SEPOLIA_EID,
            sender: SOURCE_SENDER,
            noticeEmitter: address(0x5E4D),
            dstEid: Testnet.BASE_SEPOLIA_EID,
            receiver: address(receiver),
            endpoint: Testnet.ENDPOINT,
            readinessAdapter: address(receiver)
        });
    }

    function _packet(uint64 nonce) internal pure returns (Packet memory) {
        return Packet({
            srcEid: Testnet.SEPOLIA_EID,
            sender: SOURCE_SENDER,
            nonce: nonce,
            guid: keccak256(abi.encode("guid", nonce)),
            message: abi.encode(BENEFICIARY, AMOUNT, bytes32("ref"))
        });
    }

    function _verify(Packet memory packet) internal {
        vm.prank(Testnet.BASE_RECEIVE_LIB);
        ENDPOINT.verify(
            Origin(packet.srcEid, packet.sender, packet.nonce),
            address(receiver),
            Identity.commitment(packet.guid, packet.message)
        );
    }

    function _messageId(Packet memory packet) internal view returns (bytes32) {
        return Identity.messageId(
            block.chainid,
            Testnet.ENDPOINT,
            address(receiver),
            packet.srcEid,
            packet.sender,
            packet.nonce,
            packet.guid
        );
    }

    function _request(Packet memory packet, uint8 gasStep, uint64 version, uint64 generation)
        internal
        returns (RecoveryRequest memory)
    {
        sequence += 1;
        return RecoveryRequest({
            messageId: _messageId(packet),
            laneId: laneId,
            packet: packet,
            commitment: Identity.commitment(packet.guid, packet.message),
            policyVersion: version,
            generation: generation,
            requestId: keccak256(abi.encode("request", sequence)),
            sequence: sequence,
            gasStep: gasStep,
            originalExecutionGas: ORIGINAL_GAS,
            sourceSentAt: sentAt,
            deadline: sentAt + 24 hours
        });
    }

    /// Delivers a callback exactly as the Reactive proxy would and returns the reported outcome.
    function _deliver(RecoveryRequest memory request) internal returns (Outcome, Reason) {
        vm.recordLogs();
        vm.prank(Testnet.BASE_CALLBACK_PROXY);
        executor.recover{gas: 750_000}(reactiveContract, request);
        return _lastResult(vm.getRecordedLogs());
    }

    function _lastResult(Vm.Log[] memory logs) internal view returns (Outcome, Reason) {
        for (uint256 i = logs.length; i > 0; i--) {
            Vm.Log memory entry = logs[i - 1];
            if (entry.emitter == address(executor) && entry.topics[0] == ATTEMPT_RESULT) {
                (, uint8 outcome, uint8 reason,,,,,) =
                    abi.decode(entry.data, (uint32, uint8, uint8, uint8, uint8, uint8, uint64, bytes32));
                return (Outcome(outcome), Reason(reason));
            }
        }
        revert("AttemptResult not emitted");
    }

    function _assertResult(
        Outcome outcome,
        Reason reason,
        Outcome wantOutcome,
        Reason wantReason,
        string memory step
    ) internal pure {
        assertEq(uint8(outcome), uint8(wantOutcome), string.concat(step, ": outcome"));
        assertEq(uint8(reason), uint8(wantReason), string.concat(step, ": reason"));
    }

    function _pendingHash(Packet memory packet) internal view returns (bytes32) {
        return ENDPOINT.inboundPayloadHash(address(receiver), packet.srcEid, packet.sender, packet.nonce);
    }
}
