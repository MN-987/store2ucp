# store2ucp

Cloudflare Worker (TypeScript, `cf` CLI 1.x, D1, Queues, Cron) that scrapes stores with Context.dev and serves them over UCP Catalog (REST + MCP).

## Setup
- Node: `nvm use` (see `.nvmrc`, cf needs Node >= 24.22).
- Secrets live in `.env` (gitignored): `CONTEXT_DEV_API_KEY`, `ADMIN_TOKEN`. Never print or commit them.
- Pin new dependencies to versions published at least 7 days ago (`npm i -E`).

## Commands
- `npm test` — Vitest in the Workers runtime (Context.dev and the queue are faked; no credits used).
- `npm run check` — types, lint, formatting.
- `npm run db:generate` — generate a migration in `migrations/` after editing `src/infrastructure/db/schema.ts` (Drizzle).
- `npm run dev` — local server. Until the remote D1 database exists and its `id` is in `cloudflare.config.ts`, apply `migrations/*.sql` to the sqlite file in `.cloudflare/state/v3/d1/miniflare-D1DatabaseObject/` with `sqlite3` (hit any DB route once first so the file exists).

## Architecture (layered, dependencies point inward)
- `src/domain/` — pure types and rules (Money, Product, pricing/variant rules, errors). No I/O, no framework imports.
- `src/application/` — use cases (`CatalogService`, `IngestionService`) and the ports they need (`ports.ts`). Depends only on domain.
- `src/infrastructure/` — adapters implementing the ports: Drizzle/D1 repositories, Context.dev scraper, Cloudflare Queue, system clock.
- `src/presentation/` — Hono HTTP routes (admin, UCP REST), MCP server, UCP mapper/profile/request schemas. Talks to application services only.
- `src/container.ts` — composition root; the only place that wires adapters to ports. Tests pass overrides (fake scraper, queue, clock).
- Products are hidden unless `status = 'ok'` and `verified_at` is within `STALE_AFTER_MINUTES`.

## Cost
Each product refresh is a Context.dev scrape with product output = 2 credits. Cron runs every 30 min and refreshes at most `REFRESH_MAX_PER_RUN` products.
