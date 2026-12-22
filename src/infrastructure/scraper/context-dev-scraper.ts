import ContextDev, { APIError } from "context.dev";
import type { ProductScraper, ScrapeResult } from "../../application/ports.ts";

/** Paths that usually hold product pages on Shopify, WooCommerce and most custom shops. */
const DEFAULT_PRODUCT_URL_PATTERN = "/(products?|p|item|items|shop)/[^/?#]+";

const RETRYABLE_STATUS = new Set([408, 429]);

/** Adapter from Context.dev's Map and Scrape APIs to the ProductScraper port. */
export class ContextDevScraper implements ProductScraper {
	private readonly client: ContextDev;

	constructor(apiKey: string) {
		if (!apiKey) throw new Error("CONTEXT_DEV_API_KEY is not set");
		// The queue owns retries, so the SDK must not retry on its own.
		this.client = new ContextDev({ apiKey, maxRetries: 0, timeout: 90_000 });
	}

	async discoverProductUrls(
		baseUrl: string,
		{ urlPattern, limit }: { urlPattern?: string; limit: number },
	): Promise<string[]> {
		const site = await this.client.web.mapUrls({
			domain: new URL(baseUrl).hostname,
			urlRegex: urlPattern ?? DEFAULT_PRODUCT_URL_PATTERN,
			maxLinks: limit,
		});
		return [...new Set(site.urls.map((entry) => entry.url.split("#")[0]!))];
	}

	async scrape(url: string): Promise<ScrapeResult> {
		try {
			const page = await this.client.web.scrape({
				url,
				formats: { product: true },
				productParams: { dedupeImages: true },
				maxAgeMs: 0,
				timeoutOpts: { milliseconds: 60_000 },
			});
			const output = page.product;
			if (output.success !== true || !output.data) {
				return {
					kind: "failed",
					retryable: false,
					reason: `${output.error_code ?? "PRODUCT_FAILED"}: ${output.message ?? "no product output"}`,
				};
			}
			if (!output.data.isProductPage || !output.data.product) return { kind: "not_product" };
			return { kind: "product", listing: output.data.product };
		} catch (error) {
			if (error instanceof APIError) {
				const retryable =
					error.status === undefined || RETRYABLE_STATUS.has(error.status) || error.status >= 500;
				return { kind: "failed", retryable, reason: `HTTP ${error.status ?? "connection error"}` };
			}
			return {
				kind: "failed",
				retryable: true,
				reason: error instanceof Error ? error.name : "unknown error",
			};
		}
	}
}
