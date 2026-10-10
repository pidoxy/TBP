# API — build with the REPO ROOT as context:  docker build -f services/api/Dockerfile .
FROM node:22-slim AS base
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# ── Dependencies (lockfile-exact) ───────────────────────────
FROM base AS deps
COPY package.json package-lock.json ./
COPY services/api/package.json services/api/
COPY packages/database/package.json packages/database/
COPY packages/contracts/package.json packages/contracts/
COPY packages/i18n/package.json packages/i18n/
COPY packages/types/package.json packages/types/
COPY apps/web/package.json apps/web/
COPY apps/triage/package.json apps/triage/
# --ignore-scripts: the Prisma schema is not copied yet; the build stage generates the client explicitly.
RUN npm ci --ignore-scripts --no-audit --no-fund --workspace=services/api --workspace=packages/database --workspace=packages/contracts --include-workspace-root

# ── Build ───────────────────────────────────────────────────
FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/services/api/node_modules ./services/api/node_modules
COPY package.json ./
COPY packages/database ./packages/database
COPY packages/contracts ./packages/contracts
COPY services/api ./services/api
RUN npx prisma generate --schema=packages/database/prisma/schema.prisma
WORKDIR /app/services/api
RUN npm run build

# ── Runtime ─────────────────────────────────────────────────
FROM base AS runner
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/database ./packages/database
COPY --from=build /app/services/api/dist ./services/api/dist
COPY --from=build /app/services/api/assets ./services/api/assets
COPY --from=build /app/services/api/package.json ./services/api/package.json
RUN useradd --create-home --uid 10001 app && mkdir -p /app/.storage && chown -R app /app/.storage
USER app
WORKDIR /app/services/api
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Migrations run in Railway's preDeployCommand / compose's `migrate` service, never in the start path.
CMD ["node", "dist/index.js"]
