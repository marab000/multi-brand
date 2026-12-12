import { json, error } from '@sveltejs/kit';
import { checkAdmin } from '$lib/server/adminAuth';
import { saveBrandGroupDiscounts } from '$lib/server/brandDiscounts';
import type { RequestHandler } from './$types';

// PUT { rules: [{brand, group, percent}] } — сохранить матрицу и применить на сайте:
// цены витрины пересчитываются при следующем запросе (кэш правил сбрасывается)
export const PUT: RequestHandler = async ({ request, cookies, locals }) => {
	await checkAdmin(cookies, locals);
	const body = await request.json().catch(() => null);
	const rules = body?.rules;
	if (!Array.isArray(rules) || rules.length > 500) {
		throw error(400, 'rules должен быть массивом (до 500)');
	}
	for (const r of rules) {
		if (
			!r ||
			typeof r.brand !== 'string' ||
			typeof r.root !== 'string' ||
			typeof r.group !== 'string' ||
			!Number.isFinite(Number(r.percent)) ||
			Number(r.percent) <= 0 ||
			Number(r.percent) >= 100
		) {
			throw error(400, 'Формат правила: { brand: string, group: string, percent: 0-100 }');
		}
	}
	const saved = await saveBrandGroupDiscounts(rules);
	return json({ ok: true, rules: saved });
};
