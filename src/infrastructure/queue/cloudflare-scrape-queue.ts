import type { ScrapeJob, ScrapeQueue } from "../../application/ports.ts";

const MAX_BATCH = 100;

export class CloudflareScrapeQueue implements ScrapeQueue {
	constructor(private readonly queue: Queue<ScrapeJob>) {}

	async enqueue(jobs: readonly ScrapeJob[]): Promise<void> {
		for (let i = 0; i < jobs.length; i += MAX_BATCH) {
			await this.queue.sendBatch(jobs.slice(i, i + MAX_BATCH).map((body) => ({ body })));
		}
	}
}
