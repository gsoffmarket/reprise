# Indexer image. Build from the repository root: docker build -f apps/indexer/Dockerfile .
FROM node:24-slim
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/db packages/db
COPY apps/indexer apps/indexer
COPY deployments/testnet/manifest.json deployments/testnet/manifest.json
RUN pnpm install --frozen-lockfile --filter @reprise/indexer... --prod
USER node
# Node 24 runs the TypeScript sources directly by stripping types.
CMD ["sh", "-c", "node apps/indexer/src/migrate.ts && node apps/indexer/src/main.ts"]
