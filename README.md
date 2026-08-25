# NS Medusa — Marketplace Backend

Medusa v2 commerce backend, built toward a full multi-vendor marketplace (see
[Architecture](#architecture) below), deployed to Railway via Docker.

Monorepo layout: a Turborepo workspace with the Medusa backend at
[apps/backend](apps/backend). See [apps/backend/AGENTS.md](apps/backend/../AGENTS.md)
(repo root `AGENTS.md`) for directory structure, commands, and conventions used
throughout this codebase.

## Architecture

- **Store model**: full multi-vendor marketplace — each vendor manages its own
  products/inventory/orders through a scoped Medusa Admin login; a
  multi-vendor cart splits into per-vendor sub-orders at checkout; vendors are
  paid out via Stripe Connect. (Vendor module, order splitting, and Stripe
  Connect land in later phases — not yet implemented as of Phase 1.)
- **Scale target**: under 1,000 orders/month — the backend, admin, and
  background worker run as a single combined Railway service
  (`MEDUSA_WORKER_MODE=shared`). Split into separate server/worker services
  later if volume grows (see [Scaling](#scaling-beyond-a-single-service)).
- **Shipping**: manual fulfillment for launch.
- **File storage**: Cloudflare R2 (S3-compatible) via Medusa's built-in
  `file-s3` provider.
- **Payments**: Stripe, with Stripe Connect for vendor payouts (later phase).

## Environment variables

Copy [apps/backend/.env.template](apps/backend/.env.template) to
`apps/backend/.env` and fill in values. Never commit `.env` — it's gitignored.
The template documents every variable inline; summary:

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | Yes | Postgres connection string. |
| `REDIS_URL` | Yes | Powers caching, the event bus, workflow engine, and distributed locking. |
| `MEDUSA_WORKER_MODE` | Yes | `shared` (default here), or `server`/`worker` if split across two Railway services. |
| `PORT` | No | Defaults to 9000. |
| `MEDUSA_BACKEND_URL` | Yes | Public URL of this backend once deployed. |
| `STORE_CORS` / `ADMIN_CORS` / `AUTH_CORS` | Yes | Comma-separated allowed origins. Add your Vercel storefront domain to `STORE_CORS`/`AUTH_CORS` once it exists. |
| `JWT_SECRET` / `COOKIE_SECRET` | Yes | Generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. |
| `S3_*` | No (Phase 2) | Cloudflare R2 credentials. File storage falls back to Medusa's local filesystem provider (dev-only) until these are set. |
| `STRIPE_API_KEY` / `STRIPE_WEBHOOK_SECRET` | No (later phase) | Payment module is skipped entirely until `STRIPE_API_KEY` is set. Use Stripe **test** keys in development. |
| `STRIPE_CONNECT_CLIENT_ID` | No (Phase 5) | Vendor Stripe Connect onboarding. |

**Gotcha**: Medusa auto-enables SSL for any DB host that isn't literally
`localhost`/`127.0.0.1`. If you ever point `DATABASE_URL` at Postgres by
Docker *service* name (e.g. testing the built image locally against
docker-compose, using host `postgres` instead of `localhost`), append
`?sslmode=disable` — that Postgres has no SSL configured and the connection
will otherwise hang for ~10s and fail. Not needed for the normal host-machine
dev flow below, and not needed against Railway's Postgres.

## Local setup

Requires Node.js ≥20.19 (or ≥22.12), pnpm, and Docker.

```bash
# 1. Install dependencies
pnpm install

# 2. Start local Postgres + Redis (docker-compose, repo root)
docker compose up -d

# 3. Configure env
cp apps/backend/.env.template apps/backend/.env
# fill in DATABASE_URL=postgres://medusa:medusa@localhost:5432/medusa
#         REDIS_URL=redis://localhost:6379
#         JWT_SECRET / COOKIE_SECRET (see table above)

# 4. Run migrations (also seeds sample product data automatically —
#    seeding is wired as a migration script, see src/migration-scripts)
cd apps/backend && pnpm exec medusa db:migrate && cd ../..

# 5. Create an admin user
cd apps/backend && pnpm exec medusa user -e you@example.com -p yourpassword && cd ../..

# 6. Start the dev server (backend + admin)
pnpm run backend:dev
```

Backend: http://localhost:9000 · Admin dashboard: http://localhost:9000/app ·
Health check: http://localhost:9000/health

To re-run migration scripts later (e.g. after adding a new one):
`cd apps/backend && pnpm run seed`

## Deploying to Railway

This repo deploys via the root [Dockerfile](Dockerfile) and
[railway.json](railway.json) (builder: `DOCKERFILE`, healthcheck: `/health`).

1. Create a new Railway project, attach the **Postgres** and **Redis**
   plugins.
2. Create a service from this GitHub repo. Railway will detect
   `railway.json` and build with the Dockerfile automatically.
3. Set the service's environment variables (Railway dashboard → Variables):
   reference the attached plugins as `${{Postgres.DATABASE_URL}}` and
   `${{Redis.REDIS_URL}}` rather than pasting values, plus every other
   variable from the table above (`MEDUSA_BACKEND_URL` should be the
   Railway-issued public domain once you have it).
4. Deploy. The container runs `medusa db:migrate` (schema + seed migration
   scripts) before `medusa start`, so the first deploy also provisions the
   database schema.
5. Confirm the healthcheck passes (`/health` → `200 OK`) and the admin
   dashboard loads at `<your-domain>/app`.

### Scaling beyond a single service

At low volume, `MEDUSA_WORKER_MODE=shared` runs the API, admin, and
background jobs (event subscribers, scheduled jobs) in one process. If order
volume grows enough that background work competes with request latency,
duplicate the Railway service — one with `MEDUSA_WORKER_MODE=server` (API
only), one with `MEDUSA_WORKER_MODE=worker` (background jobs only) — both
pointing at the same Postgres and Redis.

## Vendor registration (Phase 1.5)

A custom `marketplace` module (`src/modules/marketplace`) adds `Vendor` and
`VendorAdmin` data models, linked to products, orders, and stock locations
via module links (`src/links/vendor-*.ts`), plus a `vendor` auth actor type
alongside Medusa's built-in `user`/`customer` types. Registering a vendor is
a two-step flow:

```bash
# 1. Register an auth identity, get a registration JWT
curl -X POST http://localhost:9000/auth/vendor/emailpass/register \
  -H "Content-Type: application/json" \
  -d '{"email":"vendor@example.com","password":"..."}'
# -> { "token": "<registration JWT>" }

# 2. Create the vendor + vendor admin, authenticated with that JWT
curl -X POST http://localhost:9000/vendors \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <registration JWT>" \
  -d '{"name":"Acme Goods","handle":"acme-goods","admin":{"email":"vendor@example.com"}}'

# 3. Log in as the vendor going forward
curl -X POST http://localhost:9000/auth/vendor/emailpass \
  -H "Content-Type: application/json" \
  -d '{"email":"vendor@example.com","password":"..."}'
```

Every `/vendors/*` route requires a valid `vendor` bearer/session token
(`src/api/middlewares.ts`). Per-vendor scoping of product/order/inventory
routes (so a vendor only ever sees their own data) lands in Phase 2–3 as
those resources are built on top of this foundation.

## What's implemented so far

- **Phase 1 (project scaffolding)**: done.
- **Phase 1.5 (marketplace foundation)**: done — vendor/vendor-admin data
  model, vendor auth actor type, vendor registration API, and module links
  to products/orders/stock locations. See above.
- Product catalog, inventory/fulfillment, customers/discounts/orders, admin
  API/webhooks, and Stripe Connect payouts are planned in later phases and
  not yet built.

A running summary of what's implemented vs. what needs a custom module vs.
what Medusa doesn't support out of the box will be added as later phases
land.
