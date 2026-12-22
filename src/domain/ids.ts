async function shortHash(input: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
	return [...new Uint8Array(digest, 0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const storeIdFor = async (hostname: string) =>
	`st_${await shortHash(hostname.toLowerCase())}`;
export const productIdFor = async (storeId: string, url: string) =>
	`prod_${await shortHash(`${storeId}|${url}`)}`;
export const variantIdFor = async (productId: string, key: string) =>
	`var_${await shortHash(`${productId}|${key}`)}`;
