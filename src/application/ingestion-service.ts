import { ValidationError } from "../domain/errors.ts";
import { productIdFor, storeIdFor } from "../domain/ids.ts";
import { productFromListing } from "../domain/product.ts";
import type { Store } from "../domain/store.ts";
import type {
	Clock,
	ProductRepository,
	ProductScraper,
	ProductSummary,
	ScrapeJob,
	ScrapeQueue,
	StoreRepository,
} from "./ports.ts";

export type OnboardStoreInput = Readonly<{
	url: string;
	name?: string;
	hostname?: string;
	maxProducts?: number;
	urlPattern?: string;
}>;

export type IngestionConfig = Readonly<{
	maxProductsPerStore: number;
	refreshBatchSize: number;
	minRefreshIntervalMs: number;
}>;

export type JobOutcome = "saved" | "not_product" | "rejected" | "retry" | "failed";

export class IngestionService {
	constructor(
		private readonly stores: StoreRepository,
		private readonly products: ProductRepository,
		private readonly scraper: ProductScraper,
		private readonly queue: ScrapeQueue,
		private readonly clock: Clock,
		private readonly config: IngestionConfig,
	) {}

	async onboardStore(input: OnboardStoreInput): Promise<{ store: Store; queuedUrls: string[] }> {
		const base = parseHttpUrl(input.url);
		const store: Store = {
			id: await storeIdFor(base.hostname),
			name: input.name?.trim() || base.hostname,
			baseUrl: base.origin,
			hostname: input.hostname?.toLowerCase() ?? null,
			createdAt: this.clock.now(),
		};
		await this.stores.upsert(store);

		const limit = Math.min(
			Math.max(Math.floor(input.maxProducts ?? 25), 1),
			this.config.maxProductsPerStore,
		);
		const urls = (
			await this.scraper.discoverProductUrls(store.baseUrl, { urlPattern: input.urlPattern, limit })
		).slice(0, limit);
		await this.products.registerUrls(store.id, urls, this.clock.now());
		await this.queue.enqueue(urls.map((url) => ({ storeId: store.id, url })));
		return { store, queuedUrls: urls };
	}

	async status(storeId: string): Promise<{ store: Store; products: ProductSummary[] } | null> {
		const store = await this.stores.findById(storeId);
		return store ? { store, products: await this.products.summarize(storeId) } : null;
	}

	/** Scrapes one product page and stores the result. Failed scrapes keep old data, which then goes stale and is hidden. */
	async processJob(job: ScrapeJob): Promise<JobOutcome> {
		const now = this.clock.now();
		const productId = await productIdFor(job.storeId, job.url);
		const result = await this.scraper.scrape(job.url);

		switch (result.kind) {
			case "failed":
				await this.products.markFailed(productId, now, result.reason);
				return result.retryable ? "retry" : "failed";
			case "not_product":
				await this.products.markNotProduct(productId, now);
				return "not_product";
			case "product": {
				const product = await productFromListing(
					{ productId, storeId: job.storeId, url: job.url },
					result.listing,
					now,
				);
				if (!product) {
					await this.products.markFailed(productId, now, "missing name, price or currency");
					return "rejected";
				}
				await this.products.saveVerified(product, now);
				return "saved";
			}
		}
	}

	/** Queues the stalest products, capped per run so a single run cannot burn through scrape credits. */
	async scheduleRefresh(): Promise<number> {
		const attemptedBefore = new Date(this.clock.now().getTime() - this.config.minRefreshIntervalMs);
		const jobs = await this.products.findDueForRefresh(
			attemptedBefore,
			this.config.refreshBatchSize,
		);
		await this.queue.enqueue(jobs);
		return jobs.length;
	}
}

function parseHttpUrl(value: string): URL {
	try {
		const url = new URL(value);
		if (url.protocol === "http:" || url.protocol === "https:") return url;
	} catch {}
	throw new ValidationError("url must be an http(s) URL");
}
