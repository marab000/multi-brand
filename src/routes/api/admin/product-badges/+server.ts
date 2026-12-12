import { json, error } from '@sveltejs/kit';
import { checkAdmin } from '$lib/server/adminAuth';
import { listProductsWithBadges, saveProductBadges } from '$lib/server/badges';
import type { RequestHandler } from './$types';

// PUT { productId, badges: [{key, value}] } — сохранить набор плашек товара.
// Пустой массив — снять все плашки (товар исчезает из списка)
export const PUT: RequestHandler = async ({ request, cookies, locals }) => {
	await checkAdmin(cookies, locals);
	const body = await request.json().catch(() => null);
	const productId = body?.productId;
	const badges = body?.badges;
	if (!productId || typeof productId !== 'string') {
		throw error(400, 'Нужен productId');
	}
	if (!Array.isArray(badges) || badges.length > 12) {
		throw error(400, 'badges должен быть массивом (до 12)');
	}
	for (const b of badges) {
		if (!b || typeof b.key !== 'string' || (b.value !== null && typeof b.value !== 'string')) {
			throw error(400, 'Формат плашки: { key: string, value: string|null }');
		}
	}
	await saveProductBadges(productId, badges);
	return json({ ok: true, items: await listProductsWithBadges() });
};
