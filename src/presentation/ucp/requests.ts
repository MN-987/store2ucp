import { z } from "zod";

/** Request schemas shared by the REST and MCP bindings. Unknown UCP fields (context, signals, ...) are accepted and ignored. */
const filters = z
	.object({
		categories: z.array(z.string()).optional(),
		price: z
			.object({
				min: z.number().int().nonnegative().optional(),
				max: z.number().int().nonnegative().optional(),
			})
			.loose()
			.optional(),
	})
	.loose()
	.optional();

const context = z.record(z.string(), z.unknown()).optional();

export const searchRequest = z
	.object({
		query: z.string().optional(),
		context,
		filters,
		pagination: z
			.object({ cursor: z.string().optional(), limit: z.number().int().positive().optional() })
			.loose()
			.optional(),
	})
	.loose();

export const lookupRequest = z.object({ ids: z.array(z.string()), context, filters }).loose();

export const getProductRequest = z
	.object({
		id: z.string(),
		selected: z.array(z.object({ name: z.string(), label: z.string() }).loose()).optional(),
		preferences: z.array(z.string()).optional(),
		context,
		filters,
	})
	.loose();

/** MCP tool arguments wrap the request in `catalog` and carry the agent profile in `meta`. */
export const mcpMeta = z
	.object({ "ucp-agent": z.object({ profile: z.string() }).loose() })
	.loose()
	.optional();

export type SearchRequest = z.infer<typeof searchRequest>;
export type LookupRequest = z.infer<typeof lookupRequest>;
export type GetProductRequest = z.infer<typeof getProductRequest>;
