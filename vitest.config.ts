import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
	plugins: [
		cloudflareTest(async () => ({
			config: true,
			miniflare: {
				bindings: {
					TEST_MIGRATIONS: await readD1Migrations("./migrations"),
					ADMIN_TOKEN: "test-admin-token",
					CONTEXT_DEV_API_KEY: "test-key",
				},
			},
		})),
	],
	test: { setupFiles: ["./test/setup.ts"] },
});
