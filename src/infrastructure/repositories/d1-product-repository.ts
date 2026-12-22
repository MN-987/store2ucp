import {
	and,
	asc,
	count,
	desc,
	eq,
	gte,
	inArray,
	isNull,
	like,
	lt,
	lte,
	ne,
	or,
	sql,
	type Column,
	type SQL,
} from "drizzle-orm";
import type {
	IdentifierMatch,
	ProductRepository,
	ProductSummary,
	ScrapeJob,
	SearchCriteria,
} from "../../application/ports.ts";
import { productIdFor } from "../../domain/ids.ts";
import type { Product } from "../../domain/product.ts";
import type { Database } from "../db/client.ts";
import { products, variants } from "../db/schema.ts";

type ProductRow = typeof products.$inferSelect;

/** Rows that may be shown to agents: scraped successfully and recently enough to trust the price. */
const visible = (storeId: string, freshSince: Date) =>
	and(
		eq(products.storeId, storeId),
		eq(products.status, "ok"),
		gte(products.verifiedAt, freshSince),
	);

const containsIgnoreCase = (column: SQL | Column, term: string) =>
	like(sql`lower(${column})`, `%${term.replace(/[%_]/g, "")}%`);

export class D1ProductRepository implements ProductRepository {
	constructor(private readonly db: Database) {}

	async registerUrls(storeId: string, urls: readonly string[], at: Date): Promise<void> {
		if (urls.length === 0) return;
		const rows = await Promise.all(
			urls.map(async (url) => ({
				id: await productIdFor(storeId, url),
				storeId,
				url,
				createdAt: at,
			})),
		);
		// D1 caps bound parameters per statement, so insert in chunks.
		for (let i = 0; i < rows.length; i += 16) {
			await this.db
				.insert(products)
				.values(rows.slice(i, i + 16))
				.onConflictDoNothing();
		}
	}

	async saveVerified(product: Product, at: Date): Promise<void> {
		const values = {
			status: "ok" as const,
			title: product.title,
			description: product.description,
			brand: product.brand,
			category: product.category,
			sku: product.sku,
			priceAmount: product.price.amount,
			listPriceAmount: product.listPrice?.amount ?? null,
			currency: product.price.currency,
			availability: product.availability,
			images: [...product.images],
			tags: [...product.tags],
			variants: [...product.variants],
			verifiedAt: product.verifiedAt,
			lastAttemptAt: at,
			lastError: null,
		};
		await this.db.batch([
			this.db
				.insert(products)
				.values({
					id: product.id,
					storeId: product.storeId,
					url: product.url,
					createdAt: at,
					...values,
				})
				.onConflictDoUpdate({ target: [products.storeId, products.url], set: values }),
			this.db.delete(variants).where(eq(variants.productId, product.id)),
			...product.variants.map((v) =>
				this.db
					.insert(variants)
					.values({ id: v.id, productId: product.id, storeId: product.storeId, sku: v.sku })
					.onConflictDoNothing(),
			),
		]);
	}

	async markNotProduct(productId: string, at: Date): Promise<void> {
		await this.db.batch([
			this.db
				.update(products)
				.set({ status: "not_product", lastAttemptAt: at, lastError: null })
				.where(eq(products.id, productId)),
			this.db.delete(variants).where(eq(variants.productId, productId)),
		]);
	}

	async markFailed(productId: string, at: Date, reason: string): Promise<void> {
		// A product that was ok keeps its data and status; it simply stops being refreshed and ages out.
		await this.db
			.update(products)
			.set({
				status: sql`CASE WHEN ${products.status} = 'ok' THEN 'ok' ELSE 'error' END`,
				lastAttemptAt: at,
				lastError: reason,
			})
			.where(eq(products.id, productId));
	}

	async search(c: SearchCriteria): Promise<{ products: Product[]; total: number }> {
		const searchable: (SQL | Column)[] = [
			products.title,
			sql`coalesce(${products.description}, '')`,
			sql`coalesce(${products.brand}, '')`,
			sql`coalesce(${products.category}, '')`,
			products.tags,
		];
		const where = and(
			visible(c.storeId, c.freshSince),
			...c.terms.map((term) => or(...searchable.map((column) => containsIgnoreCase(column, term)))),
			c.categories.length
				? or(
						...c.categories.map((category) =>
							containsIgnoreCase(sql`coalesce(${products.category}, '')`, category.toLowerCase()),
						),
					)
				: undefined,
			c.minPrice != null ? gte(products.priceAmount, c.minPrice) : undefined,
			c.maxPrice != null ? lte(products.priceAmount, c.maxPrice) : undefined,
		);
		const [[totals], rows] = await this.db.batch([
			this.db.select({ total: count() }).from(products).where(where),
			this.db
				.select()
				.from(products)
				.where(where)
				.orderBy(desc(products.verifiedAt), asc(products.id))
				.limit(c.limit)
				.offset(c.offset),
		]);
		return { products: rows.map(toDomain), total: totals?.total ?? 0 };
	}

	async findFresh(
		storeId: string,
		productIds: readonly string[],
		freshSince: Date,
	): Promise<Product[]> {
		if (productIds.length === 0) return [];
		const rows = await this.db
			.select()
			.from(products)
			.where(and(visible(storeId, freshSince), inArray(products.id, [...productIds])));
		return rows.map(toDomain);
	}

	async resolveIdentifiers(storeId: string, inputs: readonly string[]): Promise<IdentifierMatch[]> {
		const ids = [...inputs];
		const [productRows, variantRows] = await this.db.batch([
			this.db
				.select({ id: products.id, url: products.url })
				.from(products)
				.where(
					and(
						eq(products.storeId, storeId),
						or(inArray(products.id, ids), inArray(products.url, ids)),
					),
				),
			this.db
				.select({ id: variants.id, productId: variants.productId, sku: variants.sku })
				.from(variants)
				.where(
					and(
						eq(variants.storeId, storeId),
						or(inArray(variants.id, ids), inArray(variants.sku, ids)),
					),
				),
		]);
		return inputs.flatMap((input): IdentifierMatch[] => [
			...productRows
				.filter((p) => p.id === input || p.url === input)
				.map((p) => ({ input, productId: p.id, variantId: null })),
			...variantRows
				.filter((v) => v.id === input || v.sku === input)
				.map((v) => ({ input, productId: v.productId, variantId: v.id })),
		]);
	}

	async findDueForRefresh(attemptedBefore: Date, limit: number): Promise<ScrapeJob[]> {
		return this.db
			.select({ storeId: products.storeId, url: products.url })
			.from(products)
			.where(
				and(
					ne(products.status, "not_product"),
					or(isNull(products.lastAttemptAt), lt(products.lastAttemptAt, attemptedBefore)),
				),
			)
			.orderBy(sql`coalesce(${products.verifiedAt}, 0)`)
			.limit(limit);
	}

	async summarize(storeId: string): Promise<ProductSummary[]> {
		return this.db
			.select({
				url: products.url,
				status: products.status,
				title: products.title,
				verifiedAt: products.verifiedAt,
				lastError: products.lastError,
			})
			.from(products)
			.where(eq(products.storeId, storeId))
			.orderBy(asc(products.url));
	}
}

/** Maps a row that passed the `visible` filter (so price, currency and title are present) to a domain Product. */
function toDomain(row: ProductRow): Product {
	const currency = row.currency!;
	return {
		id: row.id,
		storeId: row.storeId,
		url: row.url,
		title: row.title!,
		description: row.description,
		brand: row.brand,
		category: row.category,
		sku: row.sku,
		price: { amount: row.priceAmount!, currency },
		listPrice: row.listPriceAmount != null ? { amount: row.listPriceAmount, currency } : null,
		availability: row.availability,
		images: row.images,
		tags: row.tags,
		variants: row.variants,
		verifiedAt: row.verifiedAt!,
	};
}
