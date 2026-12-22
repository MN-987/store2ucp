export type Money = Readonly<{ amount: number; currency: string }>;

/** Number of minor units for an ISO 4217 currency, e.g. USD → 2, JPY → 0. Null if unknown. */
export function minorUnitDigits(currency: string): number | null {
	try {
		return (
			new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
				.maximumFractionDigits ?? 2
		);
	} catch {
		return null;
	}
}

/** Converts a major-unit amount (e.g. 24.99) to Money in minor units (2499). Null when it cannot be trusted. */
export function moneyFromMajor(
	amount: number | null | undefined,
	currency: string | null | undefined,
): Money | null {
	if (amount == null || !Number.isFinite(amount) || amount < 0 || !currency) return null;
	const code = currency.toUpperCase();
	const digits = minorUnitDigits(code);
	return digits == null ? null : { amount: Math.round(amount * 10 ** digits), currency: code };
}
