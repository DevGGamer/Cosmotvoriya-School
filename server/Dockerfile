# ── Build stage ──────────────────────────────────────────────────────────────
FROM node:22-bookworm-slim AS build
WORKDIR /app

# Prisma engines and sharp need OpenSSL.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund

COPY tsconfig.json ./
COPY src ./src
# `build` = prisma generate + tsc. Then drop dev dependencies (prisma CLI and tsx are
# regular dependencies: the entrypoint runs `prisma migrate deploy` and the tsx seed)
# and re-generate the client so it is guaranteed to survive the prune.
RUN npm run build \
  && npm prune --omit=dev --no-audit --no-fund \
  && npx prisma generate \
  && npm cache clean --force

# ── Runtime stage ────────────────────────────────────────────────────────────
FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    CHECKPOINT_DISABLE=1 \
    PRISMA_HIDE_UPDATE_MESSAGE=1 \
    NPM_CONFIG_UPDATE_NOTIFIER=false

RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Files stay owned by root (read-only for the app user); only /tmp is writable —
# video uploads go to os.tmpdir().
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY package.json ./
COPY docker-entrypoint.sh ./
# Strip CRLF in case the script was checked out on Windows, and make it executable.
RUN sed -i 's/\r$//' docker-entrypoint.sh && chmod 755 docker-entrypoint.sh

USER node

EXPOSE 8000
# No curl in the slim image — use node's fetch. start-period covers migrations + seed.
HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

ENTRYPOINT ["sh", "docker-entrypoint.sh"]
