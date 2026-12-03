// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title DemoToken
/// @notice DemoToken is a valueless testnet token whose whole supply is minted once to fund the demo
/// receiver's payout inventory. It has no mint function after construction.
contract DemoToken is ERC20 {
    constructor(address holder, uint256 supply) ERC20("Reprise Demo Token", "rDEMO") {
        _mint(holder, supply);
    }
}
