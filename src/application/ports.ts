import type { Product, ProductListing, ProductStatus } from "../domain/product.ts";
import type { Store } from "../domain/store.ts";

export type ScrapeJob = Readonly<{ storeId: string; url: string }>;

export interface Clock {
	now(): Date;
}

export interface StoreRepository {
	upsert(store: Store): Promise<void>;
	findById(id: string): Promise<Store | null>;
	findByHostname(hostname: string): Promise<Store | null>;
}

export type SearchCriteria = Readonly<{
	storeId: string;
	freshSince: Date;
	terms: readonly string[];
	categories: readonly string[];
	minPrice?: number;
	maxPrice?: number;
	limit: number;
	offset: number;
}>;

/** An identifier from a lookup request resolved to where it points. */
export type IdentifierMatch = Readonly<{
	input: string;
	productId: string;
	variantId: string | null;
}>;

export type ProductSummary = Readonly<{
	url: string;
	status: ProductStatus;
	title: string | null;
	verifiedAt: Date | null;
	lastError: string | null;
}>;

export interface ProductRepository {
	registerUrls(storeId: string, urls: readonly string[], at: Date): Promise<void>;
	saveVerified(product: Product, at: Date): Promise<void>;
	markNotProduct(productId: string, at: Date): Promise<void>;
	markFailed(productId: string, at: Date, reason: string): Promise<void>;

	/** Only products with status ok, verified after `freshSince`, are ever returned by the read methods below. */
	search(criteria: SearchCriteria): Promise<{ products: Product[]; total: number }>;
	findFresh(storeId: string, productIds: readonly string[], freshSince: Date): Promise<Product[]>;
	resolveIdentifiers(storeId: string, inputs: readonly string[]): Promise<IdentifierMatch[]>;

	findDueForRefresh(attemptedBefore: Date, limit: number): Promise<ScrapeJob[]>;
	summarize(storeId: string): Promise<ProductSummary[]>;
}

export type ScrapeResult =
	| { kind: "product"; listing: ProductListing }
	| { kind: "not_product" }
	| { kind: "failed"; retryable: boolean; reason: string };

export interface ProductScraper {
	discoverProductUrls(
		baseUrl: string,
		options: { urlPattern?: string; limit: number },
	): Promise<string[]>;
	scrape(url: string): Promise<ScrapeResult>;
}

export interface ScrapeQueue {
	enqueue(jobs: readonly ScrapeJob[]): Promise<void>;
}
