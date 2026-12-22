import { CatalogService } from "./application/catalog-service.ts";
import { IngestionService } from "./application/ingestion-service.ts";
import type { Clock, ProductScraper, ScrapeQueue, StoreRepository } from "./application/ports.ts";
import { createDatabase } from "./infrastructure/db/client.ts";
import { CloudflareScrapeQueue } from "./infrastructure/queue/cloudflare-scrape-queue.ts";
import { D1ProductRepository } from "./infrastructure/repositories/d1-product-repository.ts";
import { D1StoreRepository } from "./infrastructure/repositories/d1-store-repository.ts";
import { ContextDevScraper } from "./infrastructure/scraper/context-dev-scraper.ts";
import { systemClock } from "./infrastructure/system-clock.ts";

export type Container = Readonly<{
	stores: StoreRepository;
	catalog: CatalogService;
	/** Built lazily: only admin routes, the queue and cron need the scraper and its API key. */
	ingestion: () => IngestionService;
}>;

const MINUTE = 60_000;

/** Adapters that tests (or other runtimes) can swap out. */
export type ContainerOverrides = Partial<{
	clock: Clock;
	scraper: ProductScraper;
	queue: ScrapeQueue;
}>;

/** Composition root: the only place that knows which adapter implements which port. */
export function createContainer(env: Env, overrides: ContainerOverrides = {}): Container {
	const clock = overrides.clock ?? systemClock;
	const db = createDatabase(env.DB);
	const stores = new D1StoreRepository(db);
	const products = new D1ProductRepository(db);

	return {
		stores,
		catalog: new CatalogService(products, clock, {
			staleAfterMs: Number(env.STALE_AFTER_MINUTES) * MINUTE,
			maxPageSize: 50,
			maxLookupIds: 40,
		}),
		ingestion: () =>
			new IngestionService(
				stores,
				products,
				overrides.scraper ?? new ContextDevScraper(env.CONTEXT_DEV_API_KEY),
				overrides.queue ?? new CloudflareScrapeQueue(env.SCRAPE_QUEUE),
				clock,
				{
					maxProductsPerStore: 500,
					refreshBatchSize: Number(env.REFRESH_MAX_PER_RUN),
					minRefreshIntervalMs: 25 * MINUTE,
				},
			),
	};
}
