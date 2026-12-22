import { eq } from "drizzle-orm";
import type { StoreRepository } from "../../application/ports.ts";
import type { Store } from "../../domain/store.ts";
import type { Database } from "../db/client.ts";
import { stores } from "../db/schema.ts";

export class D1StoreRepository implements StoreRepository {
	constructor(private readonly db: Database) {}

	async upsert(store: Store): Promise<void> {
		await this.db
			.insert(stores)
			.values(store)
			.onConflictDoUpdate({
				target: stores.id,
				set: {
					name: store.name,
					baseUrl: store.baseUrl,
					...(store.hostname ? { hostname: store.hostname } : {}),
				},
			});
	}

	async findById(id: string): Promise<Store | null> {
		return (await this.db.query.stores.findFirst({ where: eq(stores.id, id) })) ?? null;
	}

	async findByHostname(hostname: string): Promise<Store | null> {
		return (
			(await this.db.query.stores.findFirst({
				where: eq(stores.hostname, hostname.toLowerCase()),
			})) ?? null
		);
	}
}
