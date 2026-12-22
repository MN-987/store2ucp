import { Hono } from "hono";
import { cors } from "hono/cors";
import { createContainer } from "../../container.ts";
import { DomainError, NotFoundError } from "../../domain/errors.ts";
import { adminRoutes } from "./routes/admin.ts";
import { ucpRoutes } from "./routes/ucp.ts";
import type { AppEnv } from "./types.ts";

const statusFor = (error: DomainError) => (error instanceof NotFoundError ? 404 : 400);

export function createApp(container?: AppEnv["Variables"]["container"]): Hono<AppEnv> {
	return new Hono<AppEnv>()
		.use(cors())
		.use(async (c, next) => {
			c.set("container", container ?? createContainer(c.env));
			await next();
		})
		.get("/", (c) => c.json({ service: "store2ucp" }))
		.route("/admin", adminRoutes)
		.route("/stores/:storeId", ucpRoutes)
		.route("/", ucpRoutes)
		.onError((error, c) => {
			if (error instanceof DomainError)
				return c.json({ error: error.code, message: error.message }, statusFor(error));
			console.error(
				JSON.stringify({ msg: "unhandled error", path: c.req.path, error: error.message }),
			);
			return c.json({ error: "internal_error" }, 500);
		});
}
