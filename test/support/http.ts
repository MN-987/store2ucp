import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { createContainer } from "../../src/container.ts";
import { createApp } from "../../src/presentation/http/app.ts";
import { FakeScraper, RecordingQueue } from "./fakes.ts";

export const ORIGIN = "https://store2ucp.test";

export function testApp(scraper = new FakeScraper({}), queue = new RecordingQueue()) {
	const app = createApp(createContainer(env, { scraper, queue }));
	return {
		queue,
		fetch: (path: string, init: RequestInit = {}) =>
			app.fetch(new Request(`${ORIGIN}${path}`, init), env, createExecutionContext()),
		postJson: (path: string, body: unknown, headers: Record<string, string> = {}) =>
			app.fetch(
				new Request(`${ORIGIN}${path}`, {
					method: "POST",
					headers: { "content-type": "application/json", ...headers },
					body: JSON.stringify(body),
				}),
				env,
				createExecutionContext(),
			),
	};
}
