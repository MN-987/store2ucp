import type { Container } from "../../container.ts";
import type { Store } from "../../domain/store.ts";

export type AppEnv = {
	Bindings: Env;
	Variables: { container: Container; store: Store; storeBaseUrl: string };
};
