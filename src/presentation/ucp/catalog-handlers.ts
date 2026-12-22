import type { CatalogService } from "../../application/catalog-service.ts";
import { NotFoundError } from "../../domain/errors.ts";
import {
	decodeCursor,
	toGetProductResponse,
	toLookupResponse,
	toNotFoundResponse,
	toSearchResponse,
} from "./mapper.ts";
import type { GetProductRequest, LookupRequest, SearchRequest } from "./requests.ts";

/** Transport-agnostic UCP catalog operations: validated request in, UCP response out. Used by both REST and MCP. */
export class UcpCatalogHandlers {
	constructor(
		private readonly catalog: CatalogService,
		private readonly storeId: string,
	) {}

	async search(req: SearchRequest) {
		const result = await this.catalog.search({
			storeId: this.storeId,
			query: req.query,
			categories: req.filters?.categories,
			minPrice: req.filters?.price?.min,
			maxPrice: req.filters?.price?.max,
			limit: req.pagination?.limit,
			offset: decodeCursor(req.pagination?.cursor),
		});
		return toSearchResponse(result);
	}

	async lookup(req: LookupRequest) {
		return toLookupResponse(await this.catalog.lookup(this.storeId, req.ids));
	}

	async getProduct(req: GetProductRequest) {
		try {
			const { product, variants } = await this.catalog.getProduct(
				this.storeId,
				req.id,
				req.selected,
				req.preferences,
			);
			return toGetProductResponse(product, variants);
		} catch (error) {
			if (error instanceof NotFoundError) return toNotFoundResponse(error.message);
			throw error;
		}
	}
}
