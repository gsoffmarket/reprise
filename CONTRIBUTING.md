# Contributing

1. Branch from `main`; keep each pull request to one self-contained change.
2. Run the checks CI runs before pushing:
   ```bash
   pnpm install && pnpm -r typecheck && pnpm -r test
   (cd packages/contracts && forge fmt --check && forge build --sizes && forge test)
   ```
3. If you change a contract, regenerate the ABIs with `node scripts/export-abis.mjs` and commit them; CI fails on drift.
4. If you change `Codes.sol`, `Identity.sol` or `RepriseReactive.Status`, update the TypeScript mirrors in `packages/shared`; their tests compare the two.
5. Bug fixes come with a test that reproduces the bug. Contract tests run against the real deployed endpoint on forks.
6. Use conventional commit prefixes (`feat`, `fix`, `docs`, `test`, `chore`, `ci`, `refactor`) with a body that says why.
