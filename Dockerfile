FROM node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070 AS base
RUN apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS dependencies
COPY package.json package-lock.json ./
RUN npm ci --include=optional

FROM dependencies AS build
COPY . .
RUN MIGRATION_DATABASE_URL=postgresql://localhost/emebel npx prisma generate \
    && npm run build

FROM build AS migrate
ARG DEPLOY_SHA=unknown
LABEL org.opencontainers.image.revision=$DEPLOY_SHA
USER node
CMD ["sh", "-ec", "npx prisma migrate deploy && npx prisma migrate status && node script/deployment/apply-runtime-role-grants.mjs && npx tsx prisma/seed/rbac.seed.ts"]

FROM build AS production-dependencies
RUN npm prune --omit=dev --include=optional --ignore-scripts

FROM base AS runtime
WORKDIR /app
ARG DEPLOY_SHA=unknown
LABEL org.opencontainers.image.revision=$DEPLOY_SHA
ENV NODE_ENV=production
ENV PORT=5000
COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/package.json ./package.json
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:5000/api/health').then((response) => process.exit(response.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "dist/index.cjs"]

FROM runtime AS shopify-sync
COPY --from=build --chown=node:node /app/shopify-admin-api.mjs ./shopify-admin-api.mjs
COPY --from=build --chown=node:node /app/script/shopify-admin-client.mjs ./script/
COPY --from=build --chown=node:node /app/script/shopify-admin-token.mjs ./script/
HEALTHCHECK NONE
CMD ["node", "dist/sync-shopify-catalog.cjs"]
