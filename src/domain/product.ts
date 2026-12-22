import { variantIdFor } from "./ids.ts";
import { moneyFromMajor, type Money } from "./money.ts";

export const AVAILABILITIES = [
	"in_stock",
	"out_of_stock",
	"limited_availability",
	"preorder",
	"backorder",
	"made_to_order",
	"discontinued",
] as const;
export type Availability = (typeof AVAILABILITIES)[number];

const PURCHASABLE: ReadonlySet<Availability> = new Set([
	"in_stock",
	"limited_availability",
	"preorder",
	"backorder",
	"made_to_order",
]);
export const isPurchasable = (a: Availability) => PURCHASABLE.has(a);

export type ProductStatus = "pending" | "ok" | "not_product" | "error";

export type VariantOption = Readonly<{ name: string; label: string }>;

export type Variant = Readonly<{
	id: string;
	sku: string | null;
	title: string;
	options: readonly VariantOption[];
	price: Money;
	availability: Availability | null;
	images: readonly string[];
	url: string | null;
}>;

export type Product = Readonly<{
	id: string;
	storeId: string;
	url: string;
	title: string;
	description: string | null;
	brand: string | null;
	category: string | null;
	sku: string | null;
	price: Money;
	listPrice: Money | null;
	availability: Availability | null;
	images: readonly string[];
	tags: readonly string[];
	variants: readonly Variant[];
	verifiedAt: Date;
}>;

/** What a scraper reads from a product page, before any validation. Prices are in major units. */
export type ProductListing = Readonly<{
	name: string;
	description: string | null;
	brand: string | null;
	category: string | null;
	sku: string | null;
	price: number | null;
	regularPrice: number | null;
	currency: string | null;
	availability: Availability | null;
	images: readonly string[];
	tags: readonly string[];
	variants: readonly {
		sku: string | null;
		attributes: Readonly<Record<string, string>>;
		images: readonly string[];
		url: string | null;
		price?: number | null;
		currency?: string | null;
		availability?: Availability | null;
	}[];
}>;

export function priceRange(product: Product): { min: Money; max: Money } {
	const amounts = product.variants.map((v) => v.price.amount);
	const currency = product.price.currency;
	return {
		min: { amount: Math.min(...amounts), currency },
		max: { amount: Math.max(...amounts), currency },
	};
}

export function optionValues(product: Product): { name: string; labels: string[] }[] {
	const byName = new Map<string, Set<string>>();
	for (const option of product.variants.flatMap((v) => v.options)) {
		byName.set(option.name, (byName.get(option.name) ?? new Set()).add(option.label));
	}
	return [...byName].map(([name, labels]) => ({ name, labels: [...labels] }));
}

/**
 * Builds a Product from a scraped listing.
 * Returns null when there is no trustworthy price: showing nothing beats showing a wrong price.
 * Variants without their own price (or in another currency) are dropped rather than guessed.
 */
export async function productFromListing(
	ids: { productId: string; storeId: string; url: string },
	listing: ProductListing,
	verifiedAt: Date,
): Promise<Product | null> {
	const title = listing.name?.trim();
	const price = moneyFromMajor(listing.price, listing.currency);
	if (!title || !price) return null;

	const variants: Variant[] = [];
	for (const [index, raw] of listing.variants.entries()) {
		const variantPrice = moneyFromMajor(raw.price, raw.currency ?? price.currency);
		if (!variantPrice || variantPrice.currency !== price.currency) continue;
		const options = Object.entries(raw.attributes).map(([name, label]) => ({
			name,
			label: String(label),
		}));
		variants.push({
			id: await variantIdFor(
				ids.productId,
				`${raw.sku ?? ""}|${JSON.stringify(raw.attributes)}|${index}`,
			),
			sku: raw.sku,
			title: options.map((o) => o.label).join(" / ") || title,
			options,
			price: variantPrice,
			availability: raw.availability ?? null,
			images: raw.images,
			url: raw.url,
		});
	}
	if (variants.length === 0) {
		variants.push({
			id: await variantIdFor(ids.productId, "default"),
			sku: listing.sku,
			title,
			options: [],
			price,
			availability: listing.availability,
			images: [],
			url: null,
		});
	}

	const regular = moneyFromMajor(listing.regularPrice, price.currency);
	return {
		id: ids.productId,
		storeId: ids.storeId,
		url: ids.url,
		title,
		description: listing.description,
		brand: listing.brand,
		category: listing.category,
		sku: listing.sku,
		price,
		listPrice: regular && regular.amount > price.amount ? regular : null,
		availability: listing.availability,
		images: listing.images,
		tags: listing.tags,
		variants,
		verifiedAt,
	};
}

/**
 * Narrows variants to the buyer's option selections. When nothing matches, selections are relaxed
 * from the end of the preference order until something does (UCP get_product semantics).
 */
export function selectVariants(
	product: Product,
	selected: readonly VariantOption[],
	preferences: readonly string[] = [],
): readonly Variant[] {
	if (selected.length === 0) return product.variants;
	const order = [
		...preferences,
		...selected.map((s) => s.name).filter((n) => !preferences.includes(n)),
	];
	for (let keep = order.length; keep > 0; keep--) {
		const kept = new Set(order.slice(0, keep));
		const wanted = selected.filter((s) => kept.has(s.name));
		const matches = product.variants.filter((v) =>
			wanted.every((s) => v.options.some((o) => o.name === s.name && o.label === s.label)),
		);
		if (matches.length) return matches;
	}
	return product.variants;
}
