import { Hono } from "hono";
import { z } from "zod";
import { adminAuth } from "../middleware/admin-auth.ts";
import { validateJson } from "../validate.ts";
import type { AppEnv } from "../types.ts";

const onboardStore = z.object({
	url: z.string(),
	name: z.string().optional(),
	hostname: z.string().optional(),
	maxProducts: z.number().int().positive().optional(),
	urlPattern: z.string().optional(),
});

export const adminRoutes = new Hono<AppEnv>()
	.use(adminAuth)
	.post("/stores", validateJson(onboardStore), async (c) => {
		const { store, queuedUrls } = await c
			.get("container")
			.ingestion()
			.onboardStore(c.req.valid("json"));
		return c.json(
			{
				store,
				queued: queuedUrls.length,
				urls: queuedUrls,
				profile: `/stores/${store.id}/.well-known/ucp`,
			},
			202,
		);
	})
	.get("/stores/:storeId", async (c) => {
		const status = await c.get("container").ingestion().status(c.req.param("storeId"));
		return status ? c.json(status) : c.json({ error: "store not found" }, 404);
	});
