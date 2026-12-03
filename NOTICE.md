# Notices

Reprise is MIT-licensed (see `LICENSE`). It builds on the following upstream
work, referenced as pinned dependencies and never copied into this tree.

| Dependency | Pinned at | Licence | Use |
|---|---|---|---|
| [reactive-lib-omni](https://github.com/Reactive-Network/reactive-lib-omni) | `3ade0dcf1d27e67e5783ef807e73a1b9e0c0cce8` | No licence file; sources marked `SPDX-License-Identifier: UNLICENSED` | Base contracts and interfaces for Reactive Omni reactive and callback contracts. Required to integrate with the Reactive Network; used unmodified as a git submodule. |
| [@layerzerolabs/oapp-evm](https://www.npmjs.com/package/@layerzerolabs/oapp-evm) | `0.4.1` | MIT | OApp sender and receiver base contracts for the demo applications. |
| [@layerzerolabs/lz-evm-protocol-v2](https://www.npmjs.com/package/@layerzerolabs/lz-evm-protocol-v2) | `3.0.168` | LZBL-1.2 | EndpointV2 interfaces compiled into Reprise contracts. |
| [@layerzerolabs/lz-evm-messagelib-v2](https://www.npmjs.com/package/@layerzerolabs/lz-evm-messagelib-v2) | `3.0.168` | LZBL-1.2 | Executor option encoding used by the demo sender. |
| [@openzeppelin/contracts](https://github.com/OpenZeppelin/openzeppelin-contracts) | `5.6.1` | MIT | Ownable, ERC20 and SafeERC20. |
| [solidity-bytes-utils](https://github.com/GNSPS/solidity-bytes-utils) | `0.8.4` | MIT | Required by the OApp options builder. |
| [forge-std](https://github.com/foundry-rs/forge-std) | `v1.17.0` | MIT OR Apache-2.0 | Test framework only. |

All code written for Reprise was written during the Reactive Omni Buildathon
(5 November to 5 December 2026).
