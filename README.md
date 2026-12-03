# Reprise

**Autonomous LayerZero V2 message recovery for omnichain application operators, driven by Reactive Network (Reactive Omni).**

[![CI](https://github.com/gsoffmarket/reprise/actions/workflows/ci.yml/badge.svg)](https://github.com/gsoffmarket/reprise/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Solidity 0.8.29](https://img.shields.io/badge/solidity-0.8.29-363636.svg)
![Node 24](https://img.shields.io/badge/node-24-339933.svg)
![Testnet](https://img.shields.io/badge/network-Sepolia%20·%20Base%20Sepolia%20·%20Lasna-555.svg)

**Live workspace:** https://reprise-dun.vercel.app (no wallet needed to inspect recorded recoveries; connect one to [set up your own](https://reprise-dun.vercel.app/app/applications/new))

**Demo video:** https://youtu.be/OutOBiSe6tA (66 seconds)

Reprise retries a failed LayerZero message on its destination chain once the receiving application is ready to accept it. It re-executes the original, already verified packet through `EndpointV2.lzReceive`, never a new source transfer. The decision to retry lives in a Reactive Omni contract on Lasna, so recovery keeps running with every Reprise server switched off.

## What it is

- **Source enrollment** (`RepriseSourceNotice`): a base contract your OApp inherits to enroll each message in the same transaction as the send.
- **Reactive scheduler** (`RepriseReactive`, Reactive Lasna): listens to enrollments, endpoint alerts, policy changes, the receiver's readiness signal and executor results, and requests bounded callbacks.
- **Base authority** (`RecoveryRegistry` and `RecoveryExecutor`, Base Sepolia): versioned policy, pause and cancel, and an executor that re-validates everything before calling the endpoint.
- **Read model and workspace**: a read-only indexer for all three chains, and a Next.js workspace with a causal cross-chain timeline and a hashed recovery receipt per message.

## The problem it solves

A LayerZero message can be verified at its destination and still not execute: the receiver reverts while paused, or the execution gas was too low. The operator then has to:

1. find the original packet and tell verification apart from execution,
2. work out whether a retry is safe now,
3. execute the original delivery, not a new transfer that would create a second instruction,
4. prove afterwards whether the instruction completed, and by whom.

Reprise turns that into a policy: it waits for the condition that caused the failure to clear, retries the original packet with bounded gas, stops when someone else delivers first, and leaves an explorer-checkable trail on three chains.

## How it works

```mermaid
flowchart LR
  S[Source OApp<br/>Ethereum Sepolia] -->|send + PacketEnrolled| LZ[LayerZero DVNs<br/>and executor]
  LZ --> E[EndpointV2<br/>Base Sepolia]
  E --> A[Receiver app]
  S -.enrollment.-> R[RepriseReactive<br/>Reactive Lasna]
  E -.LzReceiveAlert hint.-> R
  A -.RecoveryReady.-> R
  G[RecoveryRegistry] -.policy, pause, cancel.-> R
  R -->|authenticated callback| X[RecoveryExecutor]
  X -->|reads| G
  X -->|lzReceive original packet| E
  X -.AttemptResult.-> R
  I[Read-only indexer] -.logs.-> DB[(PostgreSQL)] --> W[Workspace]
```

1. The source app sends a real message and emits `PacketEnrolled` with the exact packet in the same transaction. A public `LzReceiveAlert` can never add or change a message.
2. The original delivery fails. The endpoint keeps the verified payload hash.
3. `RepriseReactive` waits out the grace period, then asks Base for a check through a Reactive callback.
4. `RecoveryExecutor` checks the registry, the endpoint's pending commitment, nonce ordering and the receiver's readiness. If anything is not ready it answers `WAIT` without attempting delivery.
5. When the receiver emits `RecoveryReady`, the Reactive Network wakes the scheduler, which requests another check. The executor calls `lzReceive` with the original packet, bounded gas, zero value and empty extra data.
6. The result event flows back to Lasna and the scheduler stops, waits or tries the next gas step.

## Key features

| Area | Capability |
|---|---|
| Condition recovery | Waits while the receiver is paused or not ready; retries on its readiness event |
| Gas recovery | Retries with the first policy gas step above the gas the source app enrolled; never trusts gas values in alerts |
| Race safety | Stops with `NO_PENDING` when another executor delivers first |
| Bounded authority | Per-message check and attempt budgets, hourly caps, recovery window, versioned policy, app pause and per-message cancel |
| Forged-input resistance | Callbacks authenticated by proxy and sender; alerts are hints only; packet identity and commitment recomputed on Base |
| Self-service setup | Connect a wallet, check your LayerZero apps or create a sample pair, and deploy your own instance from the browser |
| Operator controls | Edit the policy, pause, fund, retry or cancel a message, each signed in the owner's wallet |
| Evidence | Causal cross-chain timeline per message, SHA-256 hashed JSON receipt, live funding and indexer health |
| Diagnostics | Read-only checks from Reactive's official MCP server: contract health and reaction traces |

## Verified results

Measured on testnet on 3 December 2026 with the deployment in [`deployments/testnet`](deployments/testnet). Every transaction is listed in [`evidence/runs`](evidence/runs) and links to the chain's explorer in the workspace.

| Run | Result |
|---|---|
| [Condition recovery](evidence/runs/2026-12-03-condition-recovery.json) | Two messages failed on a paused receiver; Reprise answered `WAIT` with no delivery attempt, then delivered both after the resume event. Resume and both deliveries within about 2 s by Base block timestamps (1 s resolution). |
| [Gas recovery](evidence/runs/2026-12-03-gas-recovery.json) | A message sent with 40,000 execution gas failed (empty revert); Reprise re-executed it at 150,000 gas four Base blocks after the alert. |
| [Executor race](evidence/runs/2026-12-03-executor-race.json) | One message delivered externally after Reprise had seen it verified: `NO_PENDING`, stopped at once. One delivered by LayerZero's own executor before Reprise saw it verified: 8 bounded checks, then `NEEDS_REVIEW`. No second payout in either case. |
| Contracts | 41 Foundry tests against the real EndpointV2 on Base Sepolia and Sepolia forks, including 8 full-loop tests; peak `react()` gas about 704k of the 900k cap. |
| TypeScript | 22 tests, including the browser setup plan run against forks of all three testnets, and identity and timeline checks against ids and events produced by the live deployment. |

Reproduce the test counts with `forge test` in `packages/contracts` and `pnpm -r test` at the root.

## How it is built

- The source of truth is the chain. The indexer stores decoded logs; every message's state is derived from them on read.
- The Base registry is the authority; the Lasna contract mirrors it from events and can only be stricter.
- Refusals are explicit outcomes, not reverts, so the scheduler always learns why.
- Tests run against the real deployed LayerZero endpoint on forks; the only stand-in is the Reactive system contract, which cannot exist on another chain's fork.
- Every limit is bounded: queue size, checks, attempts, gas steps, payload size, log ranges.

| Milestone | State |
|---|---|
| Contracts: enrollment, registry, executor, reactive scheduler | Built |
| Testnet deployment on Sepolia, Base Sepolia and Lasna | Built |
| Live condition, gas and race scenarios | Built |
| Indexer, workspace, receipts, health | Built |
| Hosted workspace (Vercel) and indexer (VPS) | Built |

## Quick start

Prerequisites: Node 24, pnpm 10, Foundry 1.8, Docker.

```bash
git clone --recurse-submodules https://github.com/gsoffmarket/reprise
cd reprise
pnpm install
(cd packages/contracts && forge build && forge test)
pnpm -r test
```

Run the read model and workspace against the live testnet deployment:

```bash
docker-compose up -d postgres
export DATABASE_URL=postgres://reprise:reprise-local-only@localhost:55433/reprise
pnpm -C apps/indexer migrate
pnpm -C apps/indexer start &
pnpm -C apps/web dev
```

Open http://localhost:3100. The indexer backfills the recorded runs from the deployment blocks within a few minutes.

## Reproduce the results

1. Run the contract tests: `cd packages/contracts && forge test` (41 tests, real endpoint on forks).
2. Run the TypeScript tests: `pnpm -r test` (22 tests).
3. Deploy your own instance in the browser at `/app/applications/new`, or from the command line with a funded keystore account (Sepolia ETH, Base Sepolia ETH, Lasna lREACT):
   `REPRISE_DEPLOYER=<address> ./scripts/deploy-testnet.sh`. Addresses land in `deployments/testnet/manifest.json`.
4. Condition recovery: `./scripts/demo.sh pause`, `./scripts/demo.sh send 200000`, wait for `WAIT`, then `./scripts/demo.sh resume`.
5. Gas recovery: `./scripts/demo.sh cron on`, `./scripts/demo.sh send 40000`.
6. Follow each message in the workspace under Messages, or download its receipt from `/api/v1/messages/<id>/receipt`.
   Check its hash with `jq -cjS .evidence <receipt> | shasum -a 256`.

## Run it anywhere

| Environment | How |
|---|---|
| Laptop | Quick start above |
| Server or VPS | `deploy/up.sh <user@host>`: PostgreSQL with TLS, a read-only role for the web app, and the indexer, under Docker Compose |
| Vercel | Deploy `apps/web` with `DATABASE_URL` pointing at the read model |
| Docker | `docker-compose.yml` provides PostgreSQL |

## Command and API reference

| Command or route | Purpose |
|---|---|
| `scripts/deploy-testnet.sh` | Resumable three-chain deployment |
| `scripts/demo.sh send <gas> \| pause \| resume \| status` | Create real conditions on the demo app |
| `scripts/demo.sh cron on\|off \| app-pause \| app-unpause` | Operate the instance |
| `scripts/demo.sh external-deliver <send-tx>` | Deliver a message yourself, as another executor would |
| `pnpm -C apps/indexer start` | Run the read-only indexer |
| `GET /api/v1/messages/<id>/receipt` | Hashed JSON recovery receipt |
| `GET /api/v1/health` | Per-chain indexer lag |

## Project structure

```text
packages/contracts/   Solidity: source enrollment, registry, executor, reactive scheduler, demo apps, fork tests
packages/shared/      Generated ABIs, outcome and status codes, identity functions
packages/db/          SQL migrations for the read model
apps/indexer/         Read-only indexer for Sepolia, Base Sepolia and Lasna
apps/web/             Next.js workspace, receipts, health API and MCP diagnostics
deploy/               Production compose and remote setup for the read model
deployments/testnet/  Live addresses and deployment transactions
evidence/runs/        Recorded live runs with every transaction hash
scripts/              Deploy, demo and ABI export scripts
docs/                 Architecture
```

## Documentation

- [Architecture](docs/architecture.md): trust boundaries, invariants and key decisions.
- Integration guide: `/guide` in the workspace.
- Security model and limits: `/security` in the workspace and [SECURITY.md](SECURITY.md).

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). Report vulnerabilities privately through GitHub security advisories.

## License

MIT, see [LICENSE](LICENSE). Upstream licences are listed in [NOTICE.md](NOTICE.md). Testnet only; not audited.
