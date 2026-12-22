import type { ProfileBusinessSchema } from "@ucp-js/sdk";

export const UCP_VERSION = "2026-08-25";
const SPEC = `https://ucp.dev/${UCP_VERSION}`;

const catalogCapability = (name: "search" | "lookup") => [
	{
		version: UCP_VERSION,
		spec: `${SPEC}/specification/shopping/catalog/${name}`,
		schema: `${SPEC}/schemas/shopping/catalog_${name}.json`,
	},
];

/** The business profile served at /.well-known/ucp. */
export function businessProfile(storeBaseUrl: string): ProfileBusinessSchema {
	return {
		ucp: {
			version: UCP_VERSION,
			services: {
				"dev.ucp.shopping": [
					{
						version: UCP_VERSION,
						spec: `${SPEC}/specification/overview`,
						transport: "rest",
						schema: `${SPEC}/services/shopping/rest.openapi.json`,
						endpoint: `${storeBaseUrl}/ucp`,
					},
					{
						version: UCP_VERSION,
						spec: `${SPEC}/specification/overview`,
						transport: "mcp",
						schema: `${SPEC}/services/shopping/mcp.openrpc.json`,
						endpoint: `${storeBaseUrl}/ucp/mcp`,
					},
				],
			},
			capabilities: {
				"dev.ucp.shopping.catalog.search": catalogCapability("search"),
				"dev.ucp.shopping.catalog.lookup": catalogCapability("lookup"),
			},
			payment_handlers: {},
		},
	};
}
