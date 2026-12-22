import { createMcpHandler } from "agents/mcp/server";
import { Hono } from "hono";
import { createCatalogMcpServer } from "../../mcp/catalog-mcp-server.ts";
import { UcpCatalogHandlers } from "../../ucp/catalog-handlers.ts";
import { businessProfile } from "../../ucp/profile.ts";
import { getProductRequest, lookupRequest, searchRequest } from "../../ucp/requests.ts";
import { resolveStore } from "../middleware/resolve-store.ts";
import type { AppEnv } from "../types.ts";
import { validateJson } from "../validate.ts";

const handlersFor = (c: {
	get: <K extends "container" | "store">(key: K) => AppEnv["Variables"][K];
}) => new UcpCatalogHandlers(c.get("container").catalog, c.get("store").id);

/** UCP endpoints for one store. Mounted under /stores/:storeId and at the root of merchant domains. */
export const ucpRoutes = new Hono<AppEnv>()
	.use(resolveStore)
	.get("/.well-known/ucp", (c) => c.json(businessProfile(c.get("storeBaseUrl"))))
	.post("/ucp/catalog/search", validateJson(searchRequest), async (c) =>
		c.json(await handlersFor(c).search(c.req.valid("json"))),
	)
	.post("/ucp/catalog/lookup", validateJson(lookupRequest), async (c) =>
		c.json(await handlersFor(c).lookup(c.req.valid("json"))),
	)
	.post("/ucp/catalog/product", validateJson(getProductRequest), async (c) =>
		c.json(await handlersFor(c).getProduct(c.req.valid("json"))),
	)
	.all("/ucp/mcp", (c) => {
		const url = new URL(c.req.url);
		const handler = createMcpHandler(
			() => createCatalogMcpServer(handlersFor(c), c.get("store").name),
			{
				route: url.pathname,
				// Read-only public catalog data on many merchant domains, so any host and origin may call it.
				allowedHostnames: [url.hostname],
				allowedOriginHostnames: "*",
			},
		);
		// Hono types its context as a subset of the Workers ExecutionContext; at runtime it is the real one.
		return handler(c.req.raw, c.env, c.executionCtx as ExecutionContext);
	});
