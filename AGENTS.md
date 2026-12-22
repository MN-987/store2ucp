# AGENTS.md

Instructions for coding agents working on store2ucp. Read `README.md` for what the project does.

## Golden rules

- **Never print, log, commit or paste secrets.** `.env` holds `CONTEXT_DEV_API_KEY` and `ADMIN_TOKEN` and is gitignored. Check that a value exists without showing it: `grep -q '^ADMIN_TOKEN=.' .env && echo set`.
- **Live Context.dev calls cost money.** `POST /admin/stores`, the queue consumer and the cron job call Context.dev (Map = 1 credit, product scrape = 2 credits). Get the user's approval and a page limit (`maxProducts`) before triggering them. Tests never call Context.dev.
- **Don't run `npm run deploy`, `cf d1 create`, `cf queues create` or `db:migrate:remote` without explicit user approval.** They change the user's Cloudflare account.
- Pin new dependencies to exact versions published at least 7 days ago (`npm i -E pkg@x.y.z`).
- Only stop processes you started.

## Setup (from a fresh clone)

```bash
nvm install && nvm use          # Node from .nvmrc; cf needs Node >= 24.22
npm install
cp .env.example .env            # only if .env is missing; ask the user for the real values
```

`npm install` may warn that install scripts for `workerd`, `esbuild` and `fsevents` were skipped. Tests and dev still work.

## Verify your changes

Run both before saying a change is done:

```bash
npm run check    # types, lint, formatting (npm run format fixes formatting)
npm test         # unit and integration tests in the Workers runtime
```

## Run locally

```bash
npm run dev                                          # http://localhost:8787 (run in background)
curl -s localhost:8787/stores/x/.well-known/ucp      # first request creates the local D1 file
npm run db:migrate:local                             # applies migrations/*.sql (needs sqlite3)
curl -s localhost:8787/                              # {"service":"store2ucp"}
```

The local database lives in `.cloudflare/state/`. After the remote D1 database exists and its `id` is set in `cloudflare.config.ts`, `npx cf d1 migrations apply <id> --local` also works.

Smoke test without credits:

```bash
source .env
curl -s -o /dev/null -w "%{http_code}\n" -X POST localhost:8787/admin/stores           # 401
curl -s -H "Authorization: Bearer $ADMIN_TOKEN" localhost:8787/admin/stores/st_none   # store not found
```

## Architecture rules

Layered, dependencies point inward. Keep it that way.

| Folder | May import | Must not import |
|---|---|---|
| `src/domain/` | other domain files | anything else (no Drizzle, Hono, Context.dev, Workers APIs except Web standards) |
| `src/application/` | domain, `ports.ts` | infrastructure, presentation |
| `src/infrastructure/` | domain, application ports | presentation |
| `src/presentation/` | application, domain types | infrastructure (get services from the container) |
| `src/container.ts` | everything | (it is the composition root) |

- New external dependency (API, storage)? Add a port interface in `src/application/ports.ts`, an adapter in `src/infrastructure/`, and wire it in `src/container.ts`.
- Database: use Drizzle query builders in repositories, not raw SQL strings. Change tables in `src/infrastructure/db/schema.ts`, then run `npm run db:generate` and commit the new file in `migrations/`. Never edit an applied migration.
- D1 allows at most 100 bound parameters per statement. Chunk bulk inserts and keep `IN (...)` lists small (lookup is capped at 40 IDs).
- UCP responses are built only in `src/presentation/ucp/mapper.ts`. Request validation lives in `src/presentation/ucp/requests.ts` and is shared by REST and MCP.
- Products are visible to agents only if `status = 'ok'` and `verified_at` is newer than `STALE_AFTER_MINUTES`. Don't weaken this: a wrong price is worse than no product.
- Prices are integers in ISO 4217 minor units everywhere.

## Tests

- `test/domain/`: pure unit tests.
- `test/application/`: services with real D1 repositories plus fake scraper, queue and clock.
- `test/presentation/`: HTTP and MCP through `createApp()`.
- Fakes and fixtures live in `test/support/` (`FakeScraper`, `RecordingQueue`, `fixedClock`, `seedShop`). Inject them with `createContainer(env, { scraper, queue, clock })`.
- Each test file gets its own D1 database with migrations applied by `test/setup.ts`.

## Deploy (only with user approval)

```bash
npx cf auth login                                   # the user completes this in their browser
npx cf d1 create --name store2ucp-db                # put the returned id into cloudflare.config.ts
npx cf queues create --queue-name store2ucp-scrape
D1_DATABASE_ID=<id> npm run db:migrate:remote
npm run deploy                                      # cf deploy --secrets-file .env
```

## Useful references

- UCP Catalog spec: https://ucp.dev/latest/specification/shopping/catalog/
- Context.dev docs index: https://docs.context.dev/llms.txt
- cf CLI: `npx cf cli search "<task>"`, then `npx cf <command> --help`
