# Architecture

Reprise retries a failed LayerZero V2 message on its destination chain once the
receiving application is ready to accept it. It never sends a new source
message: it re-executes the original, already-verified packet through
`EndpointV2.lzReceive`. The decision to retry lives in a Reactive Omni contract
on Lasna, so recovery keeps running when every Reprise server is switched off.

## Bird's-eye view

```
Ethereum Sepolia              Reactive Lasna                 Base Sepolia
----------------              --------------                 ------------
Source OApp ──send──▶ LayerZero DVNs/executor ─────────────▶ EndpointV2 ──▶ Receiver
   │ PacketEnrolled                                               │  LzReceiveAlert
   └──────────────▶ RepriseReactive ◀────────────────────────────┤  RecoveryReady
                      │  schedules, bounds, decides               │  AttemptResult
                      └── requestCallback ──▶ callback proxy ──▶ RecoveryExecutor
                                                                  │ reads RecoveryRegistry
                                                                  └ lzReceive(original packet)

Indexer (read-only) ── logs from all three chains ──▶ PostgreSQL ──▶ Next.js workspace
```

1. The source OApp sends a real message and, in the same transaction, emits
   `PacketEnrolled` carrying the canonical packet (GUID, nonce, message bytes,
   original execution gas). This is the only way a packet enters Reprise.
2. The original destination execution fails (receiver paused, or the gas option
   was too low). The endpoint keeps the verified payload hash.
3. `RepriseReactive` matches alerts, readiness events and cron ticks against
   enrolled packets and, when its local rules allow, requests a callback.
4. `RecoveryExecutor` re-validates everything on Base against the
   authoritative `RecoveryRegistry` and the endpoint's pending commitment, then
   calls `lzReceive` with bounded gas or returns `WAIT` without touching the
   endpoint.
5. The executor emits `AttemptResult`; the reactive contract consumes it and
   stops, waits or schedules the next gas rung.

## Codemap

| Path | Role |
|---|---|
| `packages/contracts/src/reactive/RepriseReactive.sol` | Lasna scheduler: enrollment, queue, caps, callback requests |
| `packages/contracts/src/recovery/RecoveryRegistry.sol` | Base authority: lane, policy, pause, cancel, generation |
| `packages/contracts/src/recovery/RecoveryExecutor.sol` | Base callback target: validation and bounded `lzReceive` |
| `packages/contracts/src/recovery/Identity.sol` | `laneId`, `messageId`, `commitment` derivations shared by all contracts |
| `packages/contracts/src/demo/` | Demo source and receiver OApps used for live evidence |
| `packages/shared` | ABIs, reason/outcome enums and identity functions for TypeScript |
| `apps/indexer` | Long-running read-only log ingestion into PostgreSQL |
| `apps/web` | Next.js workspace, public API and evidence pages |

## Invariants

- Reprise never sends a source message, never calls `clear`, `skip`, `burn` or
  `nilify`, and never passes value or `extraData` to `lzReceive`.
- No delivery attempt happens unless the endpoint's pending payload hash equals the
  enrolled `keccak256(guid ‖ message)`.
- The Base registry is the authority for pause, cancel, policy version and
  generation. The reactive contract's copy is a mirror and can only be stricter.
- An `LzReceiveAlert` is a hint. It can never create an enrollment, change
  payload, gas rung or deadline, or skip the grace period.
- Lifetime caps on checks and execution attempts are never reset, by any role.
- "Delivered" requires positive evidence: a successful `lzReceive` from the
  executor or the application's own delivery event. An empty commitment alone
  proves nothing.
- The indexer, web server and MCP integration hold no keys and cannot cause a
  recovery transaction. Every operator action is signed in the operator's wallet.
- The domain contracts never import demo contracts; the web app never imports
  indexer internals (they share only `packages/shared`).

## Key decisions

| Decision | Alternatives rejected | Why |
|---|---|---|
| The registry's first policy event registers an application with the read model | A sign-up API or a factory contract | Setup needs no server. The indexer follows an instance only if its contracts run the published code and point at each other. |
| The browser deploys from the operator's wallet | A backend that deploys for them | Reprise never holds keys or funds, and every instance belongs to its operator from its first block. |
| Source app emits `PacketEnrolled` in the same transaction as `send` | Trust `LzReceiveAlert` payloads | The alert is publicly emittable; only the source app can vouch for packet bytes. |
| One RC + registry + executor per application | Shared multi-tenant contracts | Isolates funds, queues and blast radius; no global admin. |
| Executor calls the endpoint directly (internal adapter library) | External adapter contract | Keeps the executor as the LayerZero caller the receiver sees. |
| Destination re-checks every condition | Trust the RC's decision | Lasna cannot read Base state synchronously; the RC may be stale. |
| PostgreSQL read model fed by a separate worker | Query chains from request handlers | Stable pagination, timelines and outage replay; the worker is restartable from cursors. |

## Defaults applied

- Database: PostgreSQL (self-hosted on the operator's VPS beside the indexer).
- Time: all deadlines, grace and cooldown in seconds against `block.timestamp`;
  `timestamptz` in the database; RFC 3339 UTC in the API.
- Large integers: decimal strings in JSON, `numeric` in SQL, `bigint` in
  TypeScript.
- API errors: RFC 9457 `application/problem+json` with a stable `code`.
- API versioning: `/api/v1`, additive changes only.
- Logging: structured JSON to stdout with request IDs; no secrets.
- Config: environment variables validated once at startup.
- UI baseline: WCAG 2.2 AA; strings kept in one copy module.
- Solidity 0.8.29, `evm_version = cancun`.

## Not planned

Mainnet deployment, recovery of messages from applications that have not opted
in, native value or `extraData` in recovered packets, automatic refilling of
recovery funds, and any runtime model deciding whether to retry.
