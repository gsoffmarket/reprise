# Security

Reprise is a testnet deployment built for the Reactive Omni Buildathon. It has not been audited and must not be used with real funds.

## Reporting a vulnerability

Report privately through [GitHub security advisories](https://github.com/gsoffmarket/reprise/security/advisories/new). Please do not open a public issue. You will get a reply within three working days.

## Security model

- Reprise only calls `EndpointV2.lzReceive` with the original enrolled packet, zero value and empty extra data, and only when the endpoint's pending commitment equals the enrolled one.
- It never sends a new source message and never calls `clear`, `skip`, `burn` or `nilify`.
- The executor accepts callbacks only from the Reactive callback proxy on behalf of its own reactive contract.
- The Base registry is the authority for pause, cancel and policy; the Lasna contract mirrors it and can only be stricter.
- The indexer and web app hold no keys and cannot cause a recovery transaction.

The full model, invariants and known limits are in [docs/architecture.md](docs/architecture.md) and on the workspace's `/security` page.
