# store2ucp

**Make any online store shoppable by AI agents.**

store2ucp reads a merchant's product pages, turns them into clean structured data, and serves them through the [Universal Commerce Protocol (UCP)](https://ucp.dev) Catalog capability, over both REST and MCP. An AI shopping agent can then discover the store, search its products and look up exact variants, prices and stock, without the merchant changing their site.

> Status: early. Product discovery only (search and lookup). No cart, checkout or payments.

## How it works

```mermaid
flowchart LR
    A[Admin: POST /admin/stores] --> B[Context.dev Map<br/>find product URLs]
    B --> Q[(Cloudflare Queue)]
    C[Cron every 30 min<br/>stalest products first] --> Q
    Q --> D[Context.dev Scrape<br/>product extraction]
    D --> E[Domain rules<br/>validate price, currency, variants]
    E --> F[(D1 database)]
    F --> G[UCP REST<br/>/ucp/catalog/*]
    F --> H[UCP MCP<br/>/ucp/mcp]
    G --> I[AI agents]
    H --> I
```

1. **Onboard:** give it a store URL. It discovers product pages with [Context.dev](https://context.dev) Map and queues one scrape job per page.
2. **Scrape:** a queue consumer extracts title, price, currency, stock, images and variants with Context.dev product extraction.
3. **Validate:** prices are converted to ISO 4217 minor units. Products without a trustworthy price are rejected, and variants without their own price are dropped rather than guessed.
4. **Serve:** each store gets a UCP business profile at `/.well-known/ucp` and the Catalog Search and Lookup endpoints.
5. **Stay fresh:** a cron job re-scrapes the stalest products every 30 minutes. A product disappears from every response once its data is older than `STALE_AFTER_MINUTES`, because **showing nothing beats showing a wrong price**.

## Features

- UCP `2026-08-25` Catalog: `search`, `lookup` and `get_product`, with typed payloads from [`@ucp-js/sdk`](https://github.com/Universal-Commerce-Protocol/js-sdk)
- REST binding and MCP binding (the `search_catalog`, `lookup_catalog` and `get_product` tools defined by the spec)
- Lookup by product ID, variant ID, SKU or product URL, with `inputs` correlation (`exact` or `featured`)
- Option narrowing with preference-based relaxation (for example "Blue, size 11" falls back to "Blue" when size 11 is missing)
- Multi-tenant: `/stores/:storeId/...` on the shared domain, or a merchant's own domain at its root
- Freshness guard and per-run refresh cap to bound scraping cost
- Runs entirely on Cloudflare: Workers, D1, Queues and Cron Triggers

## Tech stack

| Concern | Choice |
|---|---|
| Runtime | Cloudflare Workers (TypeScript), `cf` CLI 1.x, Vite+ |
| HTTP | [Hono](https://hono.dev) with [zod](https://zod.dev) validation |
| Database | Cloudflare D1 with [Drizzle ORM](https://orm.drizzle.team) |
| Jobs | Cloudflare Queues and Cron Triggers |
| Scraping | [Context.dev](https://context.dev) Map and product extraction |
| MCP | `createMcpHandler` from the Cloudflare Agents SDK |
| Tests | Vitest inside the Workers runtime (`@cloudflare/vitest-plugin`) |

## Architecture

A layered (ports and adapters) design. Dependencies only point inward: the domain knows nothing about Cloudflare, Context.dev, HTTP or SQL.

```
src/
├── domain/            Pure business rules: Money, Product, variant selection, errors
├── application/       Use cases (CatalogService, IngestionService) and the ports they need
├── infrastructure/    Adapters: Drizzle/D1 repositories, Context.dev scraper, Queue, clock
├── presentation/      Hono routes, MCP server, UCP mapper, profile and request schemas
├── container.ts       Composition root: wires adapters to ports
└── index.ts           Worker entry: fetch, scheduled (cron) and queue handlers
```

| Layer | Depends on | Example |
|---|---|---|
| Domain | nothing | `productFromListing()` rejects a listing without a valid price |
| Application | domain and ports | `CatalogService.lookup()` resolves IDs and only returns fresh products |
| Infrastructure | application ports | `D1ProductRepository implements ProductRepository` |
| Presentation | application | `UcpCatalogHandlers`, shared by the REST routes and the MCP tools |

**Patterns used:** Repository, Adapter, Ports and Adapters, Dependency Injection through a single composition root, Mapper (domain → UCP DTO), and one transport-agnostic handler shared by REST and MCP. Tests swap the scraper, queue and clock through `createContainer(env, overrides)`, so they never call Context.dev.

## Quick start

### Prerequisites

- Node.js `24.22+` (see `.nvmrc`; run `nvm use`)
- `sqlite3` (preinstalled on macOS) for the local database script
- A [Context.dev API key](https://www.context.dev/dashboard/api-keys) (only needed to scrape real stores)

### Run locally

```bash
npm install
cp .env.example .env          # fill in CONTEXT_DEV_API_KEY and ADMIN_TOKEN
npm test                      # no API key or credits needed
npm run dev                   # http://localhost:8787
```

In a second terminal, create the local database tables once:

```bash
curl -s localhost:8787/stores/x/.well-known/ucp   # creates the local D1 file
npm run db:migrate:local
```

### Onboard a store

This calls Context.dev and **uses credits**: 1 for Map, plus 2 per product scraped.

```bash
source .env
curl -X POST localhost:8787/admin/stores \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "url": "https://shop.example.com", "maxProducts": 10 }'
```

The response includes the `storeId`. Scraping runs in the background; check progress with:

```bash
curl localhost:8787/admin/stores/<storeId> -H "Authorization: Bearer $ADMIN_TOKEN"
```

## API

All UCP endpoints exist both at `/stores/:storeId/...` and at the root of a merchant domain whose `hostname` is set on the store.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/.well-known/ucp` | UCP business profile (services, capabilities) |
| `POST` | `/ucp/catalog/search` | Free-text search, category and price filters, cursor pagination |
| `POST` | `/ucp/catalog/lookup` | Batch lookup by product ID, variant ID, SKU or URL (max 40) |
| `POST` | `/ucp/catalog/product` | Full product detail with option narrowing |
| `POST` | `/ucp/mcp` | MCP server: `search_catalog`, `lookup_catalog`, `get_product` |
| `POST` | `/admin/stores` | Onboard a store (Bearer `ADMIN_TOKEN`) |
| `GET` | `/admin/stores/:storeId` | Ingestion status per product (Bearer `ADMIN_TOKEN`) |

### Examples

```bash
BASE=localhost:8787/stores/<storeId>

curl $BASE/.well-known/ucp

curl -X POST $BASE/ucp/catalog/search -H "Content-Type: application/json" \
  -d '{ "query": "running shoes", "filters": { "price": { "max": 15000 } }, "pagination": { "limit": 5 } }'

curl -X POST $BASE/ucp/catalog/lookup -H "Content-Type: application/json" \
  -d '{ "ids": ["BRP-10", "prod_8f2c..."] }'

curl -X POST $BASE/ucp/catalog/product -H "Content-Type: application/json" \
  -d '{ "id": "prod_8f2c...", "selected": [{ "name": "Size", "label": "10" }] }'
```

Prices are integers in minor units (`12000` = 120.00 USD). Each product and variant carries `metadata.last_verified_at`.

To connect an MCP client, point it at `https://<host>/stores/<storeId>/ucp/mcp` (Streamable HTTP).

## Configuration

| Name | Kind | Default | Meaning |
|---|---|---|---|
| `CONTEXT_DEV_API_KEY` | secret | | Context.dev key used for Map and Scrape |
| `ADMIN_TOKEN` | secret | | Bearer token for `/admin/*` |
| `STALE_AFTER_MINUTES` | var | `75` | Products older than this are hidden from agents |
| `REFRESH_MAX_PER_RUN` | var | `20` | Max products re-scraped per 30-minute cron run |

Bindings, the cron schedule and the queue are declared in `cloudflare.config.ts`.

### Cost

Product extraction costs 2 Context.dev credits per page. Refreshing one product every 30 minutes costs about 96 credits a day. Use `REFRESH_MAX_PER_RUN` and the cron schedule to fit your plan.

## Deploy

```bash
npx cf auth login
npx cf d1 create --name store2ucp-db          # copy the returned id
# set `id` in bindings.d1({ name: "store2ucp-db", id: "<id>" }) in cloudflare.config.ts
npx cf queues create --queue-name store2ucp-scrape
D1_DATABASE_ID=<id> npm run db:migrate:remote
npm run deploy                                # uploads secrets from .env
```

## Development

| Command | What it does |
|---|---|
| `npm test` | Unit and integration tests in the Workers runtime |
| `npm run check` | Types, lint and formatting |
| `npm run format` | Format the code |
| `npm run db:generate` | Generate a migration after editing `src/infrastructure/db/schema.ts` |
| `npm run db:migrate:local` | Apply migrations to the local D1 database |
| `npm run build` | Production build |

## Roadmap

- Context.dev Monitors and webhooks for change-driven refresh instead of polling
- Custom merchant domains through Cloudflare for SaaS
- Request signing and agent identity (UCP `UCP-Agent`, HTTP Message Signatures)
- Cart and checkout capabilities

## Acknowledgements

- [Universal Commerce Protocol](https://ucp.dev) specification and SDK
- [Context.dev](https://context.dev) for web data extraction
