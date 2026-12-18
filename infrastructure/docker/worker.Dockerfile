FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.6.3 --activate
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY packages/types/package.json packages/types/package.json
COPY packages/config/package.json packages/config/package.json
COPY packages/database/package.json packages/database/package.json
COPY packages/validation/package.json packages/validation/package.json
COPY packages/mail/package.json packages/mail/package.json
COPY packages/automation/package.json packages/automation/package.json
COPY packages/tsconfig/package.json packages/tsconfig/package.json
COPY packages/eslint-config/package.json packages/eslint-config/package.json

RUN pnpm install --frozen-lockfile --filter @qrew/worker... --filter @qrew/api

COPY packages ./packages
COPY apps/api/prisma ./apps/api/prisma
COPY apps/api/prisma.config.ts ./apps/api/prisma.config.ts
COPY apps/api/scripts ./apps/api/scripts
COPY apps/api/migrations ./apps/api/migrations
COPY apps/worker ./apps/worker

RUN pnpm --filter @qrew/api prisma:generate
RUN pnpm turbo build --filter=@qrew/worker...

ENV NODE_ENV=production
CMD ["node", "apps/worker/dist/index.js"]
