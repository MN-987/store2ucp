import { env } from "cloudflare:workers";
import { describe, expect, it } from "vite-plus/test";
import { FakeScraper, productPage } from "../support/fakes.ts";
import { testApp } from "../support/http.ts";

const auth = { authorization: `Bearer ${env.ADMIN_TOKEN}` };

describe("admin API", () => {
	it("requires the admin token", async () => {
		const app = testApp();
		expect((await app.postJson("/admin/stores", { url: "https://x.test" })).status).toBe(401);
		expect(
			(
				await app.postJson(
					"/admin/stores",
					{ url: "https://x.test" },
					{ authorization: "Bearer wrong" },
				)
			).status,
		).toBe(401);
	});

	it("validates the request body", async () => {
		const app = testApp();
		expect((await app.postJson("/admin/stores", { url: 5 }, auth)).status).toBe(400);
		expect((await app.postJson("/admin/stores", { url: "ftp://x.test" }, auth)).status).toBe(400);
	});

	it("onboards a store and reports ingestion status", async () => {
		const page = "https://admin.test/products/lamp";
		const app = testApp(new FakeScraper({ [page]: productPage() }));
		const res = await app.postJson(
			"/admin/stores",
			{ url: "https://admin.test", name: "Lamp Shop" },
			auth,
		);
		const body: any = await res.json();
		expect(res.status).toBe(202);
		expect(body).toMatchObject({ queued: 1, urls: [page], store: { name: "Lamp Shop" } });
		expect(app.queue.jobs).toEqual([{ storeId: body.store.id, url: page }]);

		const status: any = await (
			await app.fetch(`/admin/stores/${body.store.id}`, { headers: auth })
		).json();
		expect(status.products).toMatchObject([{ url: page, status: "pending" }]);
	});
});
