import { env } from "cloudflare:workers";
import { createContainer } from "../../src/container.ts";
import type { ScrapeResult } from "../../src/application/ports.ts";
import { FakeScraper, fixedClock, productPage, RecordingQueue } from "./fakes.ts";

export const SHOP = "https://shop.test";
export const urls = {
	shoes: `${SHOP}/products/blue-runner`,
	mug: `${SHOP}/products/mug`,
	about: `${SHOP}/products/about-us`,
	broken: `${SHOP}/products/broken`,
	old: `${SHOP}/products/old-sock`,
} as const;

export const pages: Record<string, ScrapeResult> = {
	[urls.shoes]: productPage({
		name: "Blue Runner Pro",
		description: "Lightweight running shoes",
		brand: "Acme",
		category: "Footwear > Running",
		price: 120,
		images: [`${SHOP}/shoe.jpg`],
		variants: [
			{
				sku: "BRP-9",
				attributes: { Size: "9" },
				images: [],
				url: null,
				price: 120,
				availability: "in_stock",
			},
			{
				sku: "BRP-10",
				attributes: { Size: "10" },
				images: [],
				url: null,
				price: 125,
				availability: "out_of_stock",
			},
		],
	}),
	[urls.mug]: productPage({ name: "Travel Mug", price: 24.99, sku: "MUG-1" }),
	[urls.about]: { kind: "not_product" },
	[urls.broken]: { kind: "failed", retryable: false, reason: "FETCH_FAILED" },
	[urls.old]: productPage({ name: "Old Running Sock", price: 5 }),
};

/** Onboards the fixture shop and runs every scrape job; the "old" product is scraped a day ago so it is stale. */
export async function seedShop() {
	const queue = new RecordingQueue();
	const scraper = new FakeScraper(pages);
	const { store } = await createContainer(env, { scraper, queue })
		.ingestion()
		.onboardStore({ url: SHOP, name: "Test Shop" });

	const now = createContainer(env, { scraper, queue }).ingestion();
	const yesterday = createContainer(env, {
		scraper,
		queue,
		clock: fixedClock(new Date(Date.now() - 24 * 3600_000)),
	}).ingestion();
	for (const job of queue.jobs) await (job.url === urls.old ? yesterday : now).processJob(job);
	return store;
}
