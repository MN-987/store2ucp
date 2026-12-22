import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { DomainError } from "../../domain/errors.ts";
import type { UcpCatalogHandlers } from "../ucp/catalog-handlers.ts";
import { getProductRequest, lookupRequest, mcpMeta, searchRequest } from "../ucp/requests.ts";

const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;

/** Wraps a UCP response the way the UCP MCP binding expects: the payload goes in structuredContent. */
async function asToolResult(run: () => Promise<object>) {
	try {
		const data = await run();
		return {
			content: [{ type: "text" as const, text: JSON.stringify(data) }],
			structuredContent: data as Record<string, unknown>,
		};
	} catch (error) {
		if (error instanceof DomainError)
			return { content: [{ type: "text" as const, text: error.message }], isError: true };
		throw error;
	}
}

/** UCP Catalog over MCP: the three tools named by the spec (search_catalog, lookup_catalog, get_product). */
export function createCatalogMcpServer(handlers: UcpCatalogHandlers, storeName: string): McpServer {
	const server = new McpServer({ name: `${storeName} catalog (UCP)`, version: "0.1.0" });

	server.registerTool(
		"search_catalog",
		{
			description: `Search products sold by ${storeName}. Prices are integers in ISO 4217 minor units (e.g. 1299 = 12.99 USD).`,
			inputSchema: z.object({ meta: mcpMeta, catalog: searchRequest }),
			annotations: READ_ONLY,
		},
		({ catalog }) => asToolResult(() => handlers.search(catalog)),
	);

	server.registerTool(
		"lookup_catalog",
		{
			description: `Look up ${storeName} products or variants by product ID, variant ID, SKU or product URL.`,
			inputSchema: z.object({ meta: mcpMeta, catalog: lookupRequest }),
			annotations: READ_ONLY,
		},
		({ catalog }) => asToolResult(() => handlers.lookup(catalog)),
	);

	server.registerTool(
		"get_product",
		{
			description: `Get full detail for one ${storeName} product, optionally narrowing variants by selected options.`,
			inputSchema: z.object({ meta: mcpMeta, catalog: getProductRequest }),
			annotations: READ_ONLY,
		},
		({ catalog }) => asToolResult(() => handlers.getProduct(catalog)),
	);

	return server;
}
