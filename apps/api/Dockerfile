FROM node:22-alpine AS base
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/

RUN npm ci --workspace=@cadence/shared --workspace=@cadence/api --include-workspace-root

COPY packages/shared packages/shared
COPY apps/api apps/api

RUN npm run build:shared && npm run build:api

ENV NODE_ENV=production
EXPOSE 3000

CMD ["node", "apps/api/dist/server.js"]
