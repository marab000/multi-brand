import type { PageServerLoad } from './$types';
import { getBrandConfig } from '$lib/server/tetrasis';
import { getBrandGroupDiscounts } from '$lib/server/brandDiscounts';
import { getCatalogRoots, getCatalogShowcase } from '$lib/server/categories';

export const load: PageServerLoad = async () => {
	const cfg = await getBrandConfig();
	const rules = await getBrandGroupDiscounts();

	// дерево категорий как в меню (з.12.2026): секции витрины → корни → группы.
	// Матрица бренится на группы (slug уникален), отображение — дерево меню
	const roots = getCatalogRoots();
	const groupsByRoot = new Map<string, { slug: string; name: string }[]>();
	for (const root of roots) {
		groupsByRoot.set(
			root.slug,
			root.groups.map((g) => ({ slug: g.slug, name: g.name }))
		);
	}
	const sections = getCatalogShowcase(roots).map((section) => ({
		name: section.name,
		roots: section.items.map((item) => ({
			name: item.name,
			slug: item.slug,
			groups: groupsByRoot.get(item.slug) ?? []
		}))
	}));

	return {
		brands: cfg.all,
		sections,
		rules
	};
};
