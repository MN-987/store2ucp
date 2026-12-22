import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../types.ts";

/**
 * Finds the store for a request: `/stores/:storeId/...` on the shared domain,
 * or the merchant's own domain (CNAME) at the root.
 */
export const resolveStore = createMiddleware<AppEnv>(async (c, next) => {
	const { stores } = c.get("container");
	const url = new URL(c.req.url);
	const storeId = c.req.param("storeId");
	const store = storeId
		? await stores.findById(storeId)
		: await stores.findByHostname(url.hostname);
	if (!store) return c.json({ error: "store not found" }, 404);

	c.set("store", store);
	c.set("storeBaseUrl", storeId ? `${url.origin}/stores/${store.id}` : url.origin);
	await next();
});
