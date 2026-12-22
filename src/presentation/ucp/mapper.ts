import type {
	CatalogGetProductResponse,
	CatalogLookupResponse,
	CatalogSearchResponse,
	ErrorResponse,
	LookupVariant,
	Product as UcpProduct,
	Variant as UcpVariant,
} from "@ucp-js/sdk";
import type { LookupResult, SearchResult } from "../../application/catalog-service.ts";
import {
	isPurchasable,
	optionValues,
	priceRange,
	type Product,
	type Variant,
} from "../../domain/product.ts";
import { UCP_VERSION } from "./profile.ts";

const envelope = (capability: "search" | "lookup") => ({
	version: UCP_VERSION,
	capabilities: { [`dev.ucp.shopping.catalog.${capability}`]: [{ version: UCP_VERSION }] },
});

const image = (url: string, alt?: string) => ({
	type: "image" as const,
	url,
	...(alt ? { alt_text: alt } : {}),
});

export function toUcpVariant(product: Product, variant: Variant): UcpVariant {
	return {
		id: variant.id,
		...(variant.sku ? { sku: variant.sku } : {}),
		title: variant.title,
		description: { plain: product.description ?? "" },
		url: variant.url ?? product.url,
		price: { ...variant.price },
		...(variant.availability
			? {
					availability: {
						available: isPurchasable(variant.availability),
						status: variant.availability,
					},
				}
			: {}),
		...(variant.options.length ? { options: variant.options.map((o) => ({ ...o })) } : {}),
		...(variant.images.length ? { media: variant.images.map((url) => image(url)) } : {}),
		metadata: { last_verified_at: product.verifiedAt.toISOString() },
	};
}

export function toUcpProduct(
	product: Product,
	variants: readonly Variant[] = product.variants,
): UcpProduct {
	const options = optionValues(product);
	const list = product.listPrice;
	return {
		id: product.id,
		title: product.title,
		description: { plain: product.description ?? "" },
		url: product.url,
		...(product.category
			? { categories: [{ value: product.category, taxonomy: "merchant" }] }
			: {}),
		price_range: priceRange(product),
		...(list ? { list_price_range: { min: { ...list }, max: { ...list } } } : {}),
		...(product.images.length
			? { media: product.images.map((url) => image(url, product.title)) }
			: {}),
		...(options.length
			? {
					options: options.map(({ name, labels }) => ({
						name,
						values: labels.map((label) => ({ label })),
					})),
				}
			: {}),
		variants: variants.map((v) => toUcpVariant(product, v)),
		...(product.tags.length ? { tags: [...product.tags] } : {}),
		metadata: {
			...(product.brand ? { brand: product.brand } : {}),
			last_verified_at: product.verifiedAt.toISOString(),
		},
	};
}

const encodeCursor = (offset: number) => btoa(JSON.stringify({ offset }));

export function decodeCursor(cursor: string | undefined): number {
	if (!cursor) return 0;
	try {
		const { offset } = JSON.parse(atob(cursor)) as { offset?: unknown };
		return typeof offset === "number" && offset >= 0 ? Math.floor(offset) : 0;
	} catch {
		return 0;
	}
}

export const toSearchResponse = (result: SearchResult): CatalogSearchResponse => ({
	ucp: envelope("search"),
	products: result.products.map((p) => toUcpProduct(p)),
	pagination: {
		has_next_page: result.nextOffset !== null,
		total_count: result.total,
		...(result.nextOffset !== null ? { cursor: encodeCursor(result.nextOffset) } : {}),
	},
});

export const toLookupResponse = (result: LookupResult): CatalogLookupResponse => ({
	ucp: envelope("lookup"),
	products: result.products.map(({ product, variants }) => ({
		...toUcpProduct(product, []),
		variants: variants.map(({ variant, inputs }): LookupVariant => ({
			...toUcpVariant(product, variant),
			inputs,
		})),
	})),
	...(result.notFound.length
		? {
				messages: result.notFound.map((id) => ({
					type: "info" as const,
					code: "not_found",
					content: id,
				})),
			}
		: {}),
});

export const toGetProductResponse = (
	product: Product,
	variants: readonly Variant[],
): CatalogGetProductResponse => ({
	ucp: envelope("lookup"),
	product: toUcpProduct(product, variants),
});

/** UCP reports "not found" as an application outcome (HTTP 200 with ucp.status = error), not a transport error. */
export const toNotFoundResponse = (message: string): ErrorResponse => ({
	ucp: { ...envelope("lookup"), status: "error" },
	messages: [{ type: "error", code: "not_found", content: message, severity: "unrecoverable" }],
});
