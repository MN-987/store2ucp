import { describe, expect, it } from "vite-plus/test";
import { moneyFromMajor } from "../../src/domain/money.ts";
import { productFromListing, selectVariants } from "../../src/domain/product.ts";
import { listing } from "../support/fakes.ts";

const ids = { productId: "prod_1", storeId: "st_1", url: "https://shop.test/products/mug" };
const now = new Date("2026-12-22T12:00:00Z");

describe("moneyFromMajor", () => {
	it("uses each currency's minor units", () => {
		expect(moneyFromMajor(24.99, "usd")).toEqual({ amount: 2499, currency: "USD" });
		expect(moneyFromMajor(1500, "JPY")).toEqual({ amount: 1500, currency: "JPY" });
		expect(moneyFromMajor(1.234, "KWD")).toEqual({ amount: 1234, currency: "KWD" });
	});

	it("rejects amounts it cannot trust", () => {
		expect(moneyFromMajor(null, "USD")).toBeNull();
		expect(moneyFromMajor(10, null)).toBeNull();
		expect(moneyFromMajor(10, "NOT_A_CURRENCY")).toBeNull();
		expect(moneyFromMajor(-1, "USD")).toBeNull();
	});
});

describe("productFromListing", () => {
	it("returns null when there is no trustworthy price", async () => {
		expect(await productFromListing(ids, listing({ price: null }), now)).toBeNull();
		expect(await productFromListing(ids, listing({ currency: null }), now)).toBeNull();
		expect(await productFromListing(ids, listing({ name: "  " }), now)).toBeNull();
	});

	it("creates a default variant when the page lists none", async () => {
		const product = await productFromListing(
			ids,
			listing({ name: "Mug", price: 24.99, regularPrice: 29.99, sku: "MUG-1" }),
			now,
		);
		expect(product).toMatchObject({
			price: { amount: 2499, currency: "USD" },
			listPrice: { amount: 2999, currency: "USD" },
			verifiedAt: now,
		});
		expect(product?.variants).toHaveLength(1);
		expect(product?.variants[0]).toMatchObject({ sku: "MUG-1", price: { amount: 2499 } });
	});

	it("drops variants without their own price instead of guessing", async () => {
		const product = await productFromListing(
			ids,
			listing({
				variants: [
					{ sku: "RED", attributes: { Color: "Red" }, images: [], url: null, price: 26 },
					{ sku: "BLUE", attributes: { Color: "Blue" }, images: [], url: null, price: null },
					{
						sku: "EUR",
						attributes: { Color: "Green" },
						images: [],
						url: null,
						price: 20,
						currency: "EUR",
					},
				],
			}),
			now,
		);
		expect(product?.variants.map((v) => v.sku)).toEqual(["RED"]);
		expect(product?.variants[0]).toMatchObject({
			title: "Red",
			options: [{ name: "Color", label: "Red" }],
		});
	});
});

describe("selectVariants", () => {
	const shirt = async () =>
		(await productFromListing(
			ids,
			listing({
				variants: [
					{
						sku: "B-M",
						attributes: { Color: "Blue", Size: "M" },
						images: [],
						url: null,
						price: 10,
					},
					{
						sku: "B-L",
						attributes: { Color: "Blue", Size: "L" },
						images: [],
						url: null,
						price: 10,
					},
					{
						sku: "G-M",
						attributes: { Color: "Green", Size: "M" },
						images: [],
						url: null,
						price: 10,
					},
				],
			}),
			now,
		))!;

	it("narrows to the selected options", async () => {
		const selected = selectVariants(await shirt(), [
			{ name: "Color", label: "Blue" },
			{ name: "Size", label: "L" },
		]);
		expect(selected.map((v) => v.sku)).toEqual(["B-L"]);
	});

	it("relaxes the least preferred option when nothing matches", async () => {
		const selected = selectVariants(
			await shirt(),
			[
				{ name: "Color", label: "Green" },
				{ name: "Size", label: "L" },
			],
			["Color", "Size"],
		);
		expect(selected.map((v) => v.sku)).toEqual(["G-M"]);
	});
});
