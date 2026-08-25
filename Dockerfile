# syntax=docker/dockerfile:1

# pnpm (pinned via packageManager in package.json) requires Node >=22.13.
# ---- build stage: compile the Medusa backend from the pnpm workspace ----
FROM node:22-bookworm-slim AS build
WORKDIR /app

RUN corepack enable

# Workspace manifests first so `pnpm install` is cached unless deps change.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json ./
COPY apps/backend/package.json ./apps/backend/package.json

RUN pnpm install --frozen-lockfile

COPY apps/backend ./apps/backend
RUN pnpm --filter @dtc/backend run build

# ---- runtime stage: self-contained .medusa/server output only ----
FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /app/apps/backend/.medusa/server ./

# .medusa/server ships its own package.json (no lockfile); install its
# runtime deps fresh rather than dragging the whole monorepo node_modules in.
RUN npm install --omit=dev

EXPOSE 9000

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://localhost:9000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Run pending migrations (schema + migration-scripts) before serving traffic.
CMD ["sh", "-c", "npx medusa db:migrate && npx medusa start"]
