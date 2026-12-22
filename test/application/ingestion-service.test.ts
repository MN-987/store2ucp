import { env } from "cloudflare:workers";
import { describe, expect, it } from "vite-plus/test";
import { createContainer } from "../../src/container.ts";
import { ValidationError } from "../../src/domain/errors.ts";
import { FakeScraper, fixedClock, productPage, RecordingQueue } from "../support/fakes.ts";

const SHOP = "https://ingest.test";
const mug = `${SHOP}/products/mug`;

describe("IngestionService", () => {
	it("onboards a store: discovers product URLs and queues one scrape job each", async () => {
		const queue = new RecordingQueue();
		const scraper = new FakeScraper({ [mug]: productPage() }, [mug, `${SHOP}/products/cap`]);
		const { store, queuedUrls } = await createContainer(env, { scraper, queue })
			.ingestion()
			.onboardStore({ url: `${SHOP}/some/page`, maxProducts: 1 });

		expect(store).toMatchObject({ name: "ingest.test", baseUrl: SHOP });
		expect(queuedUrls).toEqual([mug]);
		expect(queue.jobs).toEqual([{ storeId: store.id, url: mug }]);
	});

	it("rejects non-http store URLs", async () => {
		const ingestion = createContainer(env, {
			scraper: new FakeScraper({}),
			queue: new RecordingQueue(),
		}).ingestion();
		await expect(ingestion.onboardStore({ url: "ftp://shop.test" })).rejects.toBeInstanceOf(
			ValidationError,
		);
	});

	it("maps scrape results to job outcomes", async () => {
		const queue = new RecordingQueue();
		const pages = {
			[mug]: productPage({ price: 12 }),
			[`${SHOP}/products/no-price`]: productPage({ price: null }),
			[`${SHOP}/products/about`]: { kind: "not_product" as const },
			[`${SHOP}/products/rate-limited`]: {
				kind: "failed" as const,
				retryable: true,
				reason: "HTTP 429",
			},
		};
		const ingestion = createContainer(env, { scraper: new FakeScraper(pages), queue }).ingestion();
		const { store } = await ingestion.onboardStore({ url: SHOP });

		const outcomes = Object.fromEntries(
			await Promise.all(queue.jobs.map(async (job) => [job.url, await ingestion.processJob(job)])),
		);
		expect(outcomes).toEqual({
			[mug]: "saved",
			[`${SHOP}/products/no-price`]: "rejected",
			[`${SHOP}/products/about`]: "not_product",
			[`${SHOP}/products/rate-limited`]: "retry",
		});
		const status = await ingestion.status(store.id);
		expect(status?.products.find((p) => p.url === mug)).toMatchObject({
			status: "ok",
			title: "Item",
		});
	});

	it("refreshes products not attempted recently, never pages that are not products", async () => {
		const shop = "https://refresh.test";
		const pages = {
			[`${shop}/products/hat`]: productPage(),
			[`${shop}/products/faq`]: { kind: "not_product" as const },
		};
		const setupQueue = new RecordingQueue();
		const ingestion = createContainer(env, {
			scraper: new FakeScraper(pages),
			queue: setupQueue,
		}).ingestion();
		await ingestion.onboardStore({ url: shop });
		for (const job of setupQueue.jobs) await ingestion.processJob(job);

		const rightAway = new RecordingQueue();
		await createContainer(env, { scraper: new FakeScraper({}), queue: rightAway })
			.ingestion()
			.scheduleRefresh();
		expect(rightAway.jobs.map((j) => j.url)).not.toContain(`${shop}/products/hat`);

		const anHourLater = new RecordingQueue();
		const clock = fixedClock(new Date(Date.now() + 60 * 60_000));
		await createContainer(env, { scraper: new FakeScraper({}), queue: anHourLater, clock })
			.ingestion()
			.scheduleRefresh();
		expect(anHourLater.jobs.map((j) => j.url)).toContain(`${shop}/products/hat`);
		expect(anHourLater.jobs.map((j) => j.url)).not.toContain(`${shop}/products/faq`);
		expect(anHourLater.jobs.length).toBeLessThanOrEqual(Number(env.REFRESH_MAX_PER_RUN));
	});
});
