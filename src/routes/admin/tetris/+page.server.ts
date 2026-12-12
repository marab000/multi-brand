import type { PageServerLoad } from './$types';
import { sql } from '$lib/db';
import { getBrandConfig, getSyncStateView, cleanBrandName, getExcludedRules, externalBrands } from '$lib/server/tetrasis';
import { getImagesSyncStateView } from '$lib/server/tetrasisImages';

export const load: PageServerLoad = async () => {
	const [cfg, view, excludedRules, imagesView, extBrands] = await Promise.all([
		getBrandConfig(),
		getSyncStateView(),
		getExcludedRules(),
		getImagesSyncStateView(),
		externalBrands()
	]);

	// сколько товаров каждого бренда в тетрис-синке и во внешних источниках
	// (rusklimat/grandex-aqua/комплекты — тумблер Тетриса ими не управляет)
	let counts: Record<string, number> = {};
	let extCounts: Record<string, number> = {};
	try {
		const rows = await sql`
			select brand->>'name' as name,
				count(*) filter (where source = 'tetrasis-api')::int as tetris,
				count(*) filter (where source <> 'tetrasis-api')::int as external
			from products
			group by 1
		`;
		for (const r of rows) {
			if (!r.name) continue;
			const key = cleanBrandName(r.name).toLowerCase();
			counts[key] = r.tetris;
			extCounts[key] = r.external;
		}
	} catch {
		// таблицы нет — не беда
	}

	// категории из живых данных + категории из правил исключений (даже если товаров
	// уже нет). Флаг excluded UI считает сам — по выбранному скоупу (все бренды/бренд)
	const knownCategories = new Set(excludedRules.map((r) => r.category.toLowerCase()));
	const byName = new Map<string, { name: string; products: number }>();
	try {
		const catRows = await sql`
			select TRIM(category) as name, count(*)::int as n
			from products
			where source = 'tetrasis-api' and category is not null and TRIM(category) <> ''
			group by 1
		`;
		for (const r of catRows) {
			const key = String(r.name).toLowerCase();
			knownCategories.add(key);
			byName.set(key, { name: r.name, products: r.n });
		}
	} catch {
		// таблицы нет — не беда
	}
	for (const key of knownCategories) {
		if (!byName.has(key)) byName.set(key, { name: key, products: 0 });
	}
	const categories = [...byName.values()].sort(
		(a, b) => b.products - a.products || a.name.localeCompare(b.name)
	);

	return {
		brands: cfg.all,
		enabled: cfg.enabled,
		externalBrands: extBrands,
		categories,
		excludedRules,
		sync: view,
		images: imagesView,
		counts,
		extCounts
	};
};
