import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { AVAILABILITIES, type Variant } from "../../domain/product.ts";

export const stores = sqliteTable("stores", {
	id: text().primaryKey(),
	name: text().notNull(),
	baseUrl: text("base_url").notNull(),
	hostname: text().unique(),
	createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const products = sqliteTable(
	"products",
	{
		id: text().primaryKey(),
		storeId: text("store_id")
			.notNull()
			.references(() => stores.id, { onDelete: "cascade" }),
		url: text().notNull(),
		status: text({ enum: ["pending", "ok", "not_product", "error"] })
			.notNull()
			.default("pending"),
		title: text(),
		description: text(),
		brand: text(),
		category: text(),
		sku: text(),
		priceAmount: integer("price_amount"),
		listPriceAmount: integer("list_price_amount"),
		currency: text(),
		availability: text({ enum: AVAILABILITIES }),
		images: text({ mode: "json" }).$type<string[]>().notNull().default([]),
		tags: text({ mode: "json" }).$type<string[]>().notNull().default([]),
		variants: text({ mode: "json" }).$type<Variant[]>().notNull().default([]),
		verifiedAt: integer("verified_at", { mode: "timestamp_ms" }),
		lastAttemptAt: integer("last_attempt_at", { mode: "timestamp_ms" }),
		lastError: text("last_error"),
		createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
	},
	(t) => [
		uniqueIndex("products_store_url").on(t.storeId, t.url),
		index("products_store_visible").on(t.storeId, t.status, t.verifiedAt),
		index("products_refresh").on(t.status, t.lastAttemptAt),
	],
);

/** Lookup index so variant IDs and SKUs resolve without scanning the JSON column. */
export const variants = sqliteTable(
	"variants",
	{
		id: text().primaryKey(),
		productId: text("product_id")
			.notNull()
			.references(() => products.id, { onDelete: "cascade" }),
		storeId: text("store_id").notNull(),
		sku: text(),
	},
	(t) => [
		index("variants_product").on(t.productId),
		index("variants_store_sku").on(t.storeId, t.sku),
	],
);
