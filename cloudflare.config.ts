import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };
import type { ScrapeJob } from "./src/application/ports.ts";

export default defineConfig({
	worker: {
		name: "store2ucp",
		compatibilityDate: "2026-12-22",
		compatibilityFlags: ["nodejs_compat"],
		entrypoint,
		env: {
			DB: bindings.d1({ name: "store2ucp-db" }),
			SCRAPE_QUEUE: bindings.queue<ScrapeJob>({ name: "store2ucp-scrape" }),
			CONTEXT_DEV_API_KEY: bindings.secret(),
			ADMIN_TOKEN: bindings.secret(),
			STALE_AFTER_MINUTES: bindings.text("75"),
			REFRESH_MAX_PER_RUN: bindings.text("20"),
		},
		triggers: [
			triggers.scheduled({ schedule: "*/30 * * * *" }),
			triggers.queue({
				name: "store2ucp-scrape",
				maxBatchSize: 5,
				maxBatchTimeout: 5,
				maxRetries: 3,
				maxConcurrency: 2,
			}),
		],
		observability: { enabled: true, traces: { enabled: true } },
	},
});
