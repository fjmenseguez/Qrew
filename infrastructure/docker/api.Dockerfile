FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.6.3 --activate
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json ./
COPY apps/api/package.json apps/api/package.json
COPY packages/types/package.json packages/types/package.json
COPY packages/config/package.json packages/config/package.json
COPY packages/database/package.json packages/database/package.json
COPY packages/validation/package.json packages/validation/package.json
COPY packages/mail/package.json packages/mail/package.json
COPY packages/automation/package.json packages/automation/package.json
COPY packages/tsconfig/package.json packages/tsconfig/package.json
COPY packages/eslint-config/package.json packages/eslint-config/package.json

RUN pnpm install --frozen-lockfile --filter @qrew/api...

COPY packages ./packages
COPY apps/api ./apps/api

RUN pnpm --filter @qrew/api prisma:generate
RUN pnpm turbo build --filter=@qrew/api...

ENV NODE_ENV=production
EXPOSE 3001
CMD ["node", "apps/api/dist/main.js"]
