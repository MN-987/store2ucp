import { beforeAll, describe, expect, it } from "vite-plus/test";
import type { Store } from "../../src/domain/store.ts";
import { testApp } from "../support/http.ts";
import { seedShop } from "../support/seed.ts";

let store: Store;
const app = testApp();
const meta = { "ucp-agent": { profile: "https://agent.test/.well-known/ucp" } };

async function rpc(method: string, params: unknown): Promise<any> {
	const res = await app.postJson(
		`/stores/${store.id}/ucp/mcp`,
		{ jsonrpc: "2.0", id: 1, method, params },
		{
			host: "store2ucp.test",
			accept: "application/json, text/event-stream",
			"mcp-protocol-version": "2025-06-18",
		},
	);
	const text = await res.text();
	return JSON.parse(
		text.startsWith("{")
			? text
			: text
					.split("\n")
					.find((line) => line.startsWith("data:"))!
					.slice(5),
	);
}

const callTool = (name: string, catalog: unknown) =>
	rpc("tools/call", { name, arguments: { meta, catalog } });

beforeAll(async () => {
	store = await seedShop();
});

describe("UCP catalog over MCP", () => {
	it("exposes the three tools named by the UCP MCP binding", async () => {
		const { result } = await rpc("tools/list", {});
		expect(result.tools.map((t: any) => t.name).sort()).toEqual([
			"get_product",
			"lookup_catalog",
			"search_catalog",
		]);
	});

	it("search_catalog returns the UCP response as structuredContent", async () => {
		const { result } = await callTool("search_catalog", { query: "mug" });
		expect(result.structuredContent.products.map((p: any) => p.title)).toEqual(["Travel Mug"]);
	});

	it("lookup_catalog reports oversized batches as a tool error", async () => {
		const { result } = await callTool("lookup_catalog", {
			ids: Array.from({ length: 41 }, (_, i) => `id_${i}`),
		});
		expect(result.isError).toBe(true);
	});

	it("get_product returns a UCP not_found error for unknown IDs", async () => {
		const { result } = await callTool("get_product", { id: "prod_missing" });
		expect(result.structuredContent.ucp.status).toBe("error");
	});
});
