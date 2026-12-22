import type { ScrapeJob } from "./application/ports.ts";
import { createContainer } from "./container.ts";
import { createApp } from "./presentation/http/app.ts";

const app = createApp();

export default {
	fetch: (request, env, ctx) => app.fetch(request, env, ctx),

	async scheduled(_controller, env): Promise<void> {
		const queued = await createContainer(env).ingestion().scheduleRefresh();
		console.log(JSON.stringify({ msg: "refresh scheduled", queued }));
	},

	async queue(batch, env): Promise<void> {
		const ingestion = createContainer(env).ingestion();
		for (const message of batch.messages) {
			const outcome = await ingestion.processJob(message.body);
			console.log(
				JSON.stringify({
					msg: "scrape job",
					url: message.body.url,
					outcome,
					attempts: message.attempts,
				}),
			);
			if (outcome === "retry") message.retry({ delaySeconds: 30 * message.attempts });
			else message.ack();
		}
	},
} satisfies ExportedHandler<Env, ScrapeJob>;
