import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../types.ts";

async function constantTimeEquals(a: string, b: string): Promise<boolean> {
	const encoder = new TextEncoder();
	const [hashA, hashB] = await Promise.all([
		crypto.subtle.digest("SHA-256", encoder.encode(a)),
		crypto.subtle.digest("SHA-256", encoder.encode(b)),
	]);
	return crypto.subtle.timingSafeEqual(hashA, hashB);
}

/** Requires `Authorization: Bearer <ADMIN_TOKEN>`. */
export const adminAuth = createMiddleware<AppEnv>(async (c, next) => {
	const token = c.req.header("authorization")?.replace(/^Bearer\s+/i, "");
	if (!c.env.ADMIN_TOKEN || !token || !(await constantTimeEquals(token, c.env.ADMIN_TOKEN))) {
		return c.json({ error: "unauthorized" }, 401);
	}
	await next();
});
