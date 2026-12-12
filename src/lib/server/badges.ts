import { sql } from '$lib/db';
import { BADGE_BY_KEY } from '$lib/utils/badgeDefs';

/**
 * Ручные плашки на товаре (з.9 ТЗ 04.12.2026): включаются в /admin/badges
 * и ЗАМЕНЯЮТ все дефолтные бейджи карточки (АКЦИЯ/-%, «Хорошая цена»,
 * «Распродажа»). Статусные плашки («В наличии», «Под заказ», «Мало осталось»)
 * заменяют строку стока; остальные рисуются бейджами на фото.
 * Цену и перечёркнутую РРЦ плашки не трогают — это механика скидок.
 */

export { BADGE_DEFS, BADGE_BY_KEY } from '$lib/utils/badgeDefs';
export type { BadgeDef, BadgeTone } from '$lib/utils/badgeDefs';

export type ProductBadge = { key: string; value: string | null };

let tableReady = false;
async function ensureTable() {
	if (tableReady) return;
	await sql`
		CREATE TABLE IF NOT EXISTS product_badges (
			product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
			badge TEXT NOT NULL,
			value TEXT,
			created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
			PRIMARY KEY (product_id, badge)
		)
	`;
	tableReady = true;
}

const DEF_BY_KEY = BADGE_BY_KEY;

/** Плашки одного товара (в порядке добавления) */
export async function getProductBadges(productId: any): Promise<ProductBadge[]> {
	await ensureTable();
	const rows = await sql`
		SELECT badge, value FROM product_badges
		WHERE product_id = ${productId}
		ORDER BY created_at ASC
	`;
	return rows.map((r) => ({ key: String(r.badge), value: r.value == null ? null : String(r.value) }));
}

/** Плашки пачки товаров: Map<productId, ProductBadge[]> — для листингов */
export async function getBadgesMap(productIds: any[]): Promise<Map<any, ProductBadge[]>> {
	const map = new Map<any, ProductBadge[]>();
	if (!productIds.length) return map;
	await ensureTable();
	const rows = await sql`
		SELECT product_id, badge, value FROM product_badges
		WHERE product_id = ANY(${sql.array(productIds)}::uuid[])
		ORDER BY created_at ASC
	`;
	for (const r of rows) {
		const list = map.get(r.product_id) ?? [];
		list.push({ key: String(r.badge), value: r.value == null ? null : String(r.value) });
		map.set(r.product_id, list);
	}
	return map;
}

/** Прицепить плашки к выбранным товарам (мутирует массив rows: row.badges = [...]) */
export async function attachBadges(rows: any[]) {
	const ids = rows.map((r) => r.id).filter(Boolean);
	const map = await getBadgesMap(ids);
	for (const row of rows) {
		row.badges = map.get(row.id) ?? [];
	}
}

/** Сохранить набор плашек товара: старые стираются, новые вставляются */
export async function saveProductBadges(
	productId: any,
	badges: ProductBadge[]
): Promise<ProductBadge[]> {
	await ensureTable();
	const clean: ProductBadge[] = [];
	const seen = new Set<string>();
	for (const b of badges) {
		const def = DEF_BY_KEY.get(String(b.key));
		if (!def) continue;
		if (seen.has(def.key)) continue;
		seen.add(def.key);
		const value = def.needsValue && b.value != null && String(b.value).trim() !== ''
			? String(b.value).trim()
			: null;
		clean.push({ key: def.key, value });
	}
	await sql.begin(async (tx) => {
		await tx`DELETE FROM product_badges WHERE product_id = ${productId}`;
		for (const badge of clean) {
			await tx`
				INSERT INTO product_badges (product_id, badge, value)
				VALUES (${productId}, ${badge.key}, ${badge.value})
			`;
		}
	});
	return clean;
}

/** Список товаров с плашками для админки */
export async function listProductsWithBadges() {
	await ensureTable();
	return sql`
		SELECT pb.product_id AS id, p.name, p.product_type, p.price_rrc, p.brand,
			COALESCE(
				(SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.position ASC LIMIT 1),
				NULL
			) AS image_url,
			json_agg(json_build_object('key', pb.badge, 'value', pb.value) ORDER BY pb.created_at ASC) AS badges
		FROM product_badges pb
		JOIN products p ON p.id = pb.product_id
		GROUP BY p.id, pb.product_id, p.name, p.product_type, p.price_rrc, p.brand
		ORDER BY min(pb.created_at) DESC
	`;
}
