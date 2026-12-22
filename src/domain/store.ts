export type Store = Readonly<{
	id: string;
	name: string;
	baseUrl: string;
	/** Merchant domain pointed at this service (CNAME). When set, the store is served at that host's root. */
	hostname: string | null;
	createdAt: Date;
}>;
