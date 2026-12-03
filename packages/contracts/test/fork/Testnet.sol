// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

// Live testnet facts, checked with cast against the deployed contracts on 2026-12-03.
library Testnet {
    uint256 internal constant SEPOLIA_CHAIN_ID = 11155111;
    uint256 internal constant BASE_SEPOLIA_CHAIN_ID = 84532;
    uint32 internal constant SEPOLIA_EID = 40161;
    uint32 internal constant BASE_SEPOLIA_EID = 40245;
    address internal constant ENDPOINT = 0x6EDCE65403992e310A62460808c4b910D972f10f;
    // Default ReceiveUln302 on Base Sepolia for messages from Sepolia.
    address internal constant BASE_RECEIVE_LIB = 0x12523de19dc41c91F7d2093E0CFbB76b17012C8d;
    address internal constant BASE_CALLBACK_PROXY = 0x476F44b11F5C942c58f4c8E3d0300E5710743585;

    uint256 internal constant SEPOLIA_FORK_BLOCK = 12263306;
    uint256 internal constant BASE_SEPOLIA_FORK_BLOCK = 66912474;
}
