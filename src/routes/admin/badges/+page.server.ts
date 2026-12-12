import type { PageServerLoad } from './$types';
import { listProductsWithBadges } from '$lib/server/badges';

export const load: PageServerLoad = async () => {
	return { items: await listProductsWithBadges() };
};
