// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

import {ISystemContract} from "reactive-lib/interfaces/ISystemContract.sol";

/// Stands in for the Reactive Network system contract at 0x8888…8888, which cannot exist on a fork of
/// another chain. It keeps the subscription filters a contract registers, so tests only deliver logs
/// the real network would, and queues callback requests for the test to deliver.
contract ReactiveSystemDouble {
    uint256 internal constant REACTIVE_IGNORE =
        0xa65f96fc951c35ead38878e0f0b7a3c744a6f5ccc1476b313353ce31712313ad;

    struct Filter {
        uint256 chainId;
        address contractAddress;
        uint256[4] topics;
        bool active;
    }

    mapping(address subscriber => Filter[]) private filters;
    ISystemContract.CallbackConfiguration_V_1_0[] private queued;

    function subscribe(
        uint256 chainId,
        address contractAddress,
        uint256 t0,
        uint256 t1,
        uint256 t2,
        uint256 t3
    ) external {
        filters[msg.sender].push(Filter(chainId, contractAddress, [t0, t1, t2, t3], true));
    }

    function unsubscribe(
        uint256 chainId,
        address contractAddress,
        uint256 t0,
        uint256 t1,
        uint256 t2,
        uint256 t3
    ) external {
        Filter[] storage list = filters[msg.sender];
        for (uint256 i; i < list.length; i++) {
            Filter storage f = list[i];
            if (
                f.active && f.chainId == chainId && f.contractAddress == contractAddress && f.topics[0] == t0
                    && f.topics[1] == t1 && f.topics[2] == t2 && f.topics[3] == t3
            ) f.active = false;
        }
    }

    function requestCallbackV_1_0(ISystemContract.CallbackConfiguration_V_1_0 memory config) external {
        queued.push(config);
    }

    function debt(address) external pure returns (uint256) {
        return 0;
    }

    function matches(address subscriber, uint256 chainId, address emitter, bytes32[] memory topics)
        external
        view
        returns (bool)
    {
        Filter[] storage list = filters[subscriber];
        for (uint256 i; i < list.length; i++) {
            Filter storage f = list[i];
            if (!f.active || (f.chainId != 0 && f.chainId != chainId)) continue;
            if (f.contractAddress != address(0) && f.contractAddress != emitter) continue;
            bool ok = true;
            for (uint256 t; t < 4 && ok; t++) {
                if (f.topics[t] == REACTIVE_IGNORE) continue;
                ok = t < topics.length && uint256(topics[t]) == f.topics[t];
            }
            if (ok) return true;
        }
        return false;
    }

    function takeCallbacks() external returns (ISystemContract.CallbackConfiguration_V_1_0[] memory taken) {
        taken = queued;
        delete queued;
    }

    function activeFilterCount(address subscriber) external view returns (uint256 count) {
        Filter[] storage list = filters[subscriber];
        for (uint256 i; i < list.length; i++) {
            if (list[i].active) count++;
        }
    }
}
