import { NotFoundError, RequestTooLargeError } from "../domain/errors.ts";
import {
	selectVariants,
	type Product,
	type Variant,
	type VariantOption,
} from "../domain/product.ts";
import type { Clock, IdentifierMatch, ProductRepository } from "./ports.ts";

export type CatalogConfig = Readonly<{
	staleAfterMs: number;
	maxPageSize: number;
	maxLookupIds: number;
}>;

export type SearchInput = Readonly<{
	storeId: string;
	query?: string;
	categories?: readonly string[];
	minPrice?: number;
	maxPrice?: number;
	limit?: number;
	offset?: number;
}>;

export type SearchResult = Readonly<{
	products: Product[];
	total: number;
	nextOffset: number | null;
}>;

export type LookupMatch = Readonly<{ id: string; match: "exact" | "featured" }>;
export type LookupResult = Readonly<{
	products: { product: Product; variants: { variant: Variant; inputs: LookupMatch[] }[] }[];
	notFound: string[];
}>;

export class CatalogService {
	constructor(
		private readonly products: ProductRepository,
		private readonly clock: Clock,
		private readonly config: CatalogConfig,
	) {}

	private freshSince(): Date {
		return new Date(this.clock.now().getTime() - this.config.staleAfterMs);
	}

	async search(input: SearchInput): Promise<SearchResult> {
		const limit = Math.min(Math.max(input.limit ?? 10, 1), this.config.maxPageSize);
		const offset = Math.max(input.offset ?? 0, 0);
		const terms = (input.query ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
		const { products, total } = await this.products.search({
			storeId: input.storeId,
			freshSince: this.freshSince(),
			terms,
			categories: input.categories ?? [],
			minPrice: input.minPrice,
			maxPrice: input.maxPrice,
			limit,
			offset,
		});
		return { products, total, nextOffset: offset + limit < total ? offset + limit : null };
	}

	/**
	 * Resolves product IDs, variant IDs, SKUs or product URLs.
	 * A product ID returns its featured (first) variant; a variant ID or SKU returns that exact variant.
	 */
	async lookup(storeId: string, ids: readonly string[]): Promise<LookupResult> {
		const inputs = [...new Set(ids)];
		if (inputs.length > this.config.maxLookupIds)
			throw new RequestTooLargeError(`At most ${this.config.maxLookupIds} ids per lookup`);
		if (inputs.length === 0) return { products: [], notFound: [] };

		const matches = await this.products.resolveIdentifiers(storeId, inputs);
		const products = await this.products.findFresh(
			storeId,
			[...new Set(matches.map((m) => m.productId))],
			this.freshSince(),
		);

		const found = new Set<string>();
		const result = products.map((product) => {
			const inputsByVariant = groupMatchesByVariant(product, matches);
			for (const list of inputsByVariant.values()) for (const m of list) found.add(m.id);
			return {
				product,
				variants: product.variants
					.filter((v) => inputsByVariant.has(v.id))
					.map((variant) => ({ variant, inputs: inputsByVariant.get(variant.id)! })),
			};
		});
		return { products: result, notFound: inputs.filter((i) => !found.has(i)) };
	}

	async getProduct(
		storeId: string,
		id: string,
		selected: readonly VariantOption[] = [],
		preferences: readonly string[] = [],
	): Promise<{ product: Product; variants: readonly Variant[] }> {
		const [match] = await this.products.resolveIdentifiers(storeId, [id]);
		const [product] = match
			? await this.products.findFresh(storeId, [match.productId], this.freshSince())
			: [];
		if (!product) throw new NotFoundError(`Product not found: ${id}`);
		return { product, variants: selectVariants(product, selected, preferences) };
	}
}

function groupMatchesByVariant(
	product: Product,
	matches: readonly IdentifierMatch[],
): Map<string, LookupMatch[]> {
	const featured = product.variants[0]!.id;
	const grouped = new Map<string, LookupMatch[]>();
	for (const m of matches.filter((m) => m.productId === product.id)) {
		const variantId = m.variantId ?? featured;
		const entry: LookupMatch = { id: m.input, match: m.variantId ? "exact" : "featured" };
		grouped.set(variantId, [...(grouped.get(variantId) ?? []), entry]);
	}
	return grouped;
}
