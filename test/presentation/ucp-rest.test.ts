import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { productIdFor } from "../../src/domain/ids.ts";
import type { Store } from "../../src/domain/store.ts";
import { ORIGIN, testApp } from "../support/http.ts";
import { seedShop, urls } from "../support/seed.ts";

let store: Store;
const app = testApp();
const catalog = async (op: string, body: unknown): Promise<any> =>
	(await app.postJson(`/stores/${store.id}/ucp/catalog/${op}`, body)).json();

beforeAll(async () => {
	store = await seedShop();
});

describe("GET /.well-known/ucp", () => {
	it("advertises catalog search and lookup over REST and MCP", async () => {
		const profile: any = await (await app.fetch(`/stores/${store.id}/.well-known/ucp`)).json();
		expect(profile.ucp.version).toBe("2026-08-25");
		expect(
			profile.ucp.services["dev.ucp.shopping"].map((s: any) => [s.transport, s.endpoint]),
		).toEqual([
			["rest", `${ORIGIN}/stores/${store.id}/ucp`],
			["mcp", `${ORIGIN}/stores/${store.id}/ucp/mcp`],
		]);
		expect(Object.keys(profile.ucp.capabilities)).toEqual([
			"dev.ucp.shopping.catalog.search",
			"dev.ucp.shopping.catalog.lookup",
		]);
	});

	it("answers on a merchant's own domain once its hostname is set", async () => {
		await env.DB.prepare("UPDATE stores SET hostname = 'store2ucp.test' WHERE id = ?")
			.bind(store.id)
			.run();
		const res = await app.fetch("/.well-known/ucp");
		expect(((await res.json()) as any).ucp.services["dev.ucp.shopping"][0].endpoint).toBe(
			`${ORIGIN}/ucp`,
		);
	});

	it("404s for unknown stores", async () => {
		expect((await app.fetch("/stores/st_missing/.well-known/ucp")).status).toBe(404);
	});
});

describe("POST /ucp/catalog/search", () => {
	it("returns only fresh, real products", async () => {
		const running = await catalog("search", { query: "running" });
		expect(running.products.map((p: any) => p.title)).toEqual(["Blue Runner Pro"]);

		const all = await catalog("search", {});
		expect(all.products.map((p: any) => p.title).sort()).toEqual(["Blue Runner Pro", "Travel Mug"]);
		expect(all.pagination).toMatchObject({ has_next_page: false, total_count: 2 });
	});

	it("maps products to UCP: minor-unit prices, availability and options", async () => {
		const [shoes] = (await catalog("search", { query: "runner" })).products;
		expect(shoes.price_range).toEqual({
			min: { amount: 12000, currency: "USD" },
			max: { amount: 12500, currency: "USD" },
		});
		expect(shoes.variants.map((v: any) => [v.sku, v.availability])).toEqual([
			["BRP-9", { available: true, status: "in_stock" }],
			["BRP-10", { available: false, status: "out_of_stock" }],
		]);
		expect(shoes.options).toEqual([{ name: "Size", values: [{ label: "9" }, { label: "10" }] }]);
	});

	it("filters by price and paginates with a cursor", async () => {
		expect(
			(await catalog("search", { filters: { price: { max: 5000 } } })).products.map(
				(p: any) => p.title,
			),
		).toEqual(["Travel Mug"]);
		const first = await catalog("search", { pagination: { limit: 1 } });
		const second = await catalog("search", {
			pagination: { limit: 1, cursor: first.pagination.cursor },
		});
		expect(first.pagination.has_next_page).toBe(true);
		expect(second.products[0].id).not.toBe(first.products[0].id);
	});

	it("rejects malformed requests", async () => {
		const res = await app.postJson(`/stores/${store.id}/ucp/catalog/search`, { query: 42 });
		expect(res.status).toBe(400);
	});
});

describe("POST /ucp/catalog/lookup", () => {
	it("resolves product IDs and SKUs, and reports unknown IDs", async () => {
		const mugId = await productIdFor(store.id, urls.mug);
		const body = await catalog("lookup", { ids: [mugId, "BRP-10", "nope"] });
		const byTitle = Object.fromEntries(body.products.map((p: any) => [p.title, p]));
		expect(byTitle["Travel Mug"].variants[0].inputs).toEqual([{ id: mugId, match: "featured" }]);
		expect(byTitle["Blue Runner Pro"].variants.map((v: any) => [v.sku, v.inputs])).toEqual([
			["BRP-10", [{ id: "BRP-10", match: "exact" }]],
		]);
		expect(body.messages).toEqual([{ type: "info", code: "not_found", content: "nope" }]);
	});

	it("never returns stale products", async () => {
		expect(
			(await catalog("lookup", { ids: [await productIdFor(store.id, urls.old)] })).products,
		).toEqual([]);
	});

	it("rejects oversized batches", async () => {
		const res = await app.postJson(`/stores/${store.id}/ucp/catalog/lookup`, {
			ids: Array.from({ length: 41 }, (_, i) => `id_${i}`),
		});
		expect(res.status).toBe(400);
		expect(((await res.json()) as any).error).toBe("request_too_large");
	});
});

describe("POST /ucp/catalog/product", () => {
	it("narrows variants by selected options", async () => {
		const body = await catalog("product", {
			id: await productIdFor(store.id, urls.shoes),
			selected: [{ name: "Size", label: "10" }],
		});
		expect(body.product.variants.map((v: any) => v.sku)).toEqual(["BRP-10"]);
	});

	it("reports a missing product as a UCP error, not an HTTP error", async () => {
		const res = await app.postJson(`/stores/${store.id}/ucp/catalog/product`, {
			id: "prod_missing",
		});
		const body: any = await res.json();
		expect(res.status).toBe(200);
		expect(body.ucp.status).toBe("error");
		expect(body.messages[0]).toMatchObject({ code: "not_found", severity: "unrecoverable" });
	});
});
