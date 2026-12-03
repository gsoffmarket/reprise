// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

import {Script} from "forge-std/Script.sol";
import {stdJson} from "forge-std/StdJson.sol";
import {IPayable} from "reactive-lib/interfaces/IPayable.sol";
import {DemoToken} from "../src/demo/DemoToken.sol";
import {RecoveryDemoReceiver} from "../src/demo/RecoveryDemoReceiver.sol";
import {RecoveryDemoSender} from "../src/demo/RecoveryDemoSender.sol";
import {Identity, Lane} from "../src/recovery/Identity.sol";
import {Policy} from "../src/recovery/Policy.sol";
import {RecoveryExecutor} from "../src/recovery/RecoveryExecutor.sol";
import {RecoveryRegistry} from "../src/recovery/RecoveryRegistry.sol";
import {RepriseReactive} from "../src/reactive/RepriseReactive.sol";

/// Deploys one Reprise instance across Ethereum Sepolia, Base Sepolia and Reactive Lasna, one chain per
/// step, recording every address in deployments/testnet/manifest.json so a failed run resumes from the
/// last completed step. Run through scripts/deploy-testnet.sh, which picks the RPC for each step.
///
/// Order matters: the executor needs the reactive contract's address and the reactive contract needs
/// the registry's, so the registry comes first and the executor after the reactive contract.
contract Deploy is Script {
    using stdJson for string;

    address private constant ENDPOINT = 0x6EDCE65403992e310A62460808c4b910D972f10f;
    address private constant BASE_CALLBACK_PROXY = 0x476F44b11F5C942c58f4c8E3d0300E5710743585;
    uint256 private constant SEPOLIA_CHAIN_ID = 11155111;
    uint256 private constant BASE_SEPOLIA_CHAIN_ID = 84532;
    uint256 private constant LASNA_CHAIN_ID = 5318007;
    uint32 private constant SEPOLIA_EID = 40161;
    uint32 private constant BASE_SEPOLIA_EID = 40245;
    uint256 private constant TOKEN_SUPPLY = 1_000_000e18;
    uint256 private constant RECEIVER_INVENTORY = 100_000e18;

    /// Step 1, Base Sepolia: test token, demo receiver with inventory, registry.
    function base() external {
        _requireChain(BASE_SEPOLIA_CHAIN_ID);
        vm.startBroadcast();
        address operator = msg.sender;
        DemoToken token = new DemoToken(operator, TOKEN_SUPPLY);
        RecoveryDemoReceiver receiver = new RecoveryDemoReceiver(ENDPOINT, operator, token);
        token.transfer(address(receiver), RECEIVER_INVENTORY);
        RecoveryRegistry registry = new RecoveryRegistry(operator, address(receiver), ENDPOINT);
        vm.stopBroadcast();
        _record("operator", operator);
        _record("demoToken", address(token));
        _record("demoReceiver", address(receiver));
        _record("registry", address(registry));
    }

    /// Step 2, Ethereum Sepolia: demo sender, peered to the receiver.
    function source() external {
        _requireChain(SEPOLIA_CHAIN_ID);
        address receiver = _read("demoReceiver");
        vm.startBroadcast();
        RecoveryDemoSender sender = new RecoveryDemoSender(
            ENDPOINT, msg.sender, BASE_SEPOLIA_CHAIN_ID, BASE_SEPOLIA_EID, ENDPOINT, receiver
        );
        sender.setPeer(BASE_SEPOLIA_EID, _bytes32(receiver));
        vm.stopBroadcast();
        _record("demoSender", address(sender));
    }

    /// Step 3, Reactive Lasna: the reactive contract, funded through the system contract's reserves.
    function reactive() external {
        _requireChain(LASNA_CHAIN_ID);
        address receiver = _read("demoReceiver");
        RepriseReactive.Route memory route = RepriseReactive.Route({
            sourceChainId: SEPOLIA_CHAIN_ID,
            sourceEmitter: _read("demoSender"),
            destinationChainId: BASE_SEPOLIA_CHAIN_ID,
            endpoint: ENDPOINT,
            receiver: receiver,
            registry: _read("registry"),
            readinessEmitter: receiver,
            laneId: Identity.laneId(_lane(), BASE_SEPOLIA_CHAIN_ID)
        });
        vm.startBroadcast();
        RepriseReactive rc = new RepriseReactive(msg.sender, route);
        vm.stopBroadcast();
        _record("reactive", address(rc));
    }

    /// Step 4, Base Sepolia: peer the receiver, deploy and bind the executor, register the lane.
    function destination() external {
        _requireChain(BASE_SEPOLIA_CHAIN_ID);
        RecoveryRegistry registry = RecoveryRegistry(_read("registry"));
        RecoveryDemoReceiver receiver = RecoveryDemoReceiver(_read("demoReceiver"));
        vm.startBroadcast();
        receiver.setPeer(SEPOLIA_EID, _bytes32(_read("demoSender")));
        RecoveryExecutor executor =
            new RecoveryExecutor(IPayable(payable(BASE_CALLBACK_PROXY)), _read("reactive"), registry);
        registry.bindExecutor(address(executor));
        bytes32 laneId = registry.registerLane(_lane(), defaultPolicy());
        vm.stopBroadcast();
        _record("executor", address(executor));
        vm.writeJson(string.concat('"', vm.toString(laneId), '"'), _manifest(), ".laneId");
    }

    /// Step 5, Reactive Lasna: start listening to the executor and switch on cron.
    function activate() external {
        _requireChain(LASNA_CHAIN_ID);
        RepriseReactive rc = RepriseReactive(payable(_read("reactive")));
        vm.startBroadcast();
        rc.setExecutor(_read("executor"));
        rc.setCron(true);
        vm.stopBroadcast();
    }

    /// The deployed policy. Callback gas covers the 400k rung plus executor checks (about 523k measured
    /// at 250k) and the proxy's own overhead (about 130k).
    function defaultPolicy() public pure returns (Policy memory) {
        return Policy({
            version: 1,
            graceSeconds: 30,
            cooldownSeconds: 20,
            callbackTimeoutSeconds: 180,
            recoveryWindowSeconds: 24 hours,
            executionGasSteps: [uint32(150_000), 250_000, 400_000],
            callbackGasLimit: 1_000_000,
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

    function _lane() private view returns (Lane memory) {
        address sender = _read("demoSender");
        address receiver = _read("demoReceiver");
        return Lane({
            srcChainId: SEPOLIA_CHAIN_ID,
            srcEid: SEPOLIA_EID,
            sender: _bytes32(sender),
            noticeEmitter: sender,
            dstEid: BASE_SEPOLIA_EID,
            receiver: receiver,
            endpoint: ENDPOINT,
            readinessAdapter: receiver
        });
    }

    function _requireChain(uint256 chainId) private view {
        require(block.chainid == chainId, string.concat("wrong chain: expected ", vm.toString(chainId)));
    }

    function _record(string memory key, address value) private {
        vm.writeJson(string.concat('"', vm.toString(value), '"'), _manifest(), string.concat(".", key));
    }

    function _read(string memory key) private view returns (address) {
        return vm.readFile(_manifest()).readAddress(string.concat(".", key));
    }

    /// REPRISE_MANIFEST lets a dry run write somewhere other than the published manifest.
    function _manifest() private view returns (string memory) {
        return vm.envOr("REPRISE_MANIFEST", string("../../deployments/testnet/manifest.json"));
    }

    function _bytes32(address account) private pure returns (bytes32) {
        return bytes32(uint256(uint160(account)));
    }
}
