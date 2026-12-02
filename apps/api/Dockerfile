FROM node:22-alpine AS builder

RUN npm install -g pnpm@10.6.1

WORKDIR /workspace

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml* tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/package.json
COPY apps/api/package.json ./apps/api/package.json

RUN pnpm install --filter @chronos/shared --filter @chronos/api --no-frozen-lockfile

COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

RUN pnpm --filter @chronos/shared build && pnpm --filter @chronos/api build

FROM node:22-alpine AS runner

RUN npm install -g pnpm@10.6.1

WORKDIR /workspace
ENV NODE_ENV=production

COPY --from=builder /workspace/package.json /workspace/pnpm-workspace.yaml ./
COPY --from=builder /workspace/node_modules ./node_modules
COPY --from=builder /workspace/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder /workspace/packages/shared/dist ./packages/shared/dist
COPY --from=builder /workspace/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=builder /workspace/apps/api/package.json ./apps/api/package.json
COPY --from=builder /workspace/apps/api/dist ./apps/api/dist
COPY --from=builder /workspace/apps/api/node_modules ./apps/api/node_modules

RUN mkdir -p /data/keys
EXPOSE 3000

CMD ["node", "apps/api/dist/index.js"]
