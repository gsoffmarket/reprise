// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {IPayable} from "reactive-lib/interfaces/IPayable.sol";
import {Policy, PolicyRules} from "../../src/recovery/Policy.sol";
import {RecoveryExecutor} from "../../src/recovery/RecoveryExecutor.sol";
import {RecoveryRegistry} from "../../src/recovery/RecoveryRegistry.sol";
import {RecoveryFixture} from "./RecoveryFixture.sol";
import {Testnet} from "./Testnet.sol";

contract RecoveryRegistryForkTest is RecoveryFixture {
    function test_rejectsAdminWhoDoesNotOwnReceiver() public {
        address stranger = makeAddr("stranger");
        vm.expectRevert(abi.encodeWithSelector(RecoveryRegistry.NotReceiverOwner.selector, stranger));
        new RecoveryRegistry(stranger, address(receiver), Testnet.ENDPOINT);
    }

    function test_bindsExecutorOnlyOnce() public {
        RecoveryExecutor second =
            new RecoveryExecutor(IPayable(payable(Testnet.BASE_CALLBACK_PROXY)), reactiveContract, registry);
        vm.prank(operator);
        vm.expectRevert(RecoveryRegistry.ExecutorAlreadyBound.selector);
        registry.bindExecutor(address(second));
    }

    function test_policyVersionsMustBeConsecutive() public {
        Policy memory policy = defaultPolicy();
        policy.version = 3;
        vm.prank(operator);
        vm.expectRevert(abi.encodeWithSelector(RecoveryRegistry.VersionNotNext.selector, 2, 3));
        registry.updatePolicy(laneId, policy);
    }

    function test_rejectsPolicyOutsideHardLimits() public {
        Policy[4] memory invalid;
        string[4] memory rules = [
            "execution gas steps must increase",
            "attempts must be between 1 and the number of gas steps",
            "callback gas limit out of range",
            "grace must end before the recovery window"
        ];
        for (uint256 i; i < invalid.length; i++) {
            invalid[i] = defaultPolicy();
            invalid[i].version = 2;
        }
        invalid[0].executionGasSteps = [uint32(250_000), 150_000, 400_000];
        invalid[1].maxExecutionAttempts = 4;
        invalid[2].callbackGasLimit = 50_000;
        invalid[3].graceSeconds = invalid[3].recoveryWindowSeconds;

        for (uint256 i; i < invalid.length; i++) {
            vm.prank(operator);
            vm.expectRevert(abi.encodeWithSelector(PolicyRules.InvalidPolicy.selector, rules[i]));
            registry.updatePolicy(laneId, invalid[i]);
        }
    }

    function test_onlyPolicyAdminPublishesPolicy() public {
        Policy memory policy = defaultPolicy();
        policy.version = 2;
        vm.expectRevert(
            abi.encodeWithSelector(
                IAccessControl.AccessControlUnauthorizedAccount.selector,
                address(this),
                registry.POLICY_ADMIN_ROLE()
            )
        );
        registry.updatePolicy(laneId, policy);
    }

    function test_guardianPausesButOnlyAdminUnpauses() public {
        address guardian = makeAddr("guardian");
        bytes32 guardianRole = registry.GUARDIAN_ROLE();
        vm.prank(operator);
        registry.grantRole(guardianRole, guardian);

        vm.prank(guardian);
        registry.setAppPaused(true);
        assertTrue(registry.appPaused(), "guardian pause");

        vm.prank(guardian);
        vm.expectRevert(RecoveryRegistry.OnlyAdminCanUnpause.selector);
        registry.setAppPaused(false);

        vm.prank(operator);
        registry.setAppPaused(false);
        assertFalse(registry.appPaused(), "admin unpause");
        assertEq(registry.configEpoch(), 2, "each pause change bumps the epoch");
    }

    function test_recheckRefusedForDeliveredMessage() public {
        bytes32 messageId = _messageId(_packet(1));
        _verify(_packet(1));
        vm.warp(block.timestamp + 31);
        _deliver(_request(_packet(1), 0, 1, 0));

        vm.prank(operator);
        vm.expectRevert(abi.encodeWithSelector(RecoveryRegistry.MessageAlreadyDelivered.selector, messageId));
        registry.authorizeRecheck(messageId, bytes32(0));
    }
}
