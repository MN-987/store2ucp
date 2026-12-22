import type {
	Clock,
	ProductScraper,
	ScrapeJob,
	ScrapeQueue,
	ScrapeResult,
} from "../../src/application/ports.ts";
import type { ProductListing } from "../../src/domain/product.ts";

export const fixedClock = (at: Date | string): Clock => ({ now: () => new Date(at) });

export class FakeScraper implements ProductScraper {
	readonly scraped: string[] = [];

	constructor(
		private readonly pages: Record<string, ScrapeResult>,
		private readonly discovered: string[] = Object.keys(pages),
	) {}

	async discoverProductUrls(_baseUrl: string, { limit }: { limit: number }) {
		return this.discovered.slice(0, limit);
	}

	async scrape(url: string): Promise<ScrapeResult> {
		this.scraped.push(url);
		return this.pages[url] ?? { kind: "failed", retryable: false, reason: "no fixture" };
	}
}

export class RecordingQueue implements ScrapeQueue {
	readonly jobs: ScrapeJob[] = [];

	async enqueue(jobs: readonly ScrapeJob[]) {
		this.jobs.push(...jobs);
	}
}

export const listing = (overrides: Partial<ProductListing> = {}): ProductListing => ({
	name: "Item",
	description: null,
	brand: null,
	category: null,
	sku: null,
	price: 10,
	regularPrice: null,
	currency: "USD",
	availability: "in_stock",
	images: [],
	tags: [],
	variants: [],
	...overrides,
});

export const productPage = (overrides: Partial<ProductListing> = {}): ScrapeResult => ({
	kind: "product",
	listing: listing(overrides),
});
