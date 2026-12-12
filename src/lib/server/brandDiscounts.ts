import { sql } from '$lib/db';

/**
 * Матрица скидок «бренд × категория» (з.8 ТЗ 04.12.2026): бренд + группа каталога
 * (catalog_group_slug) → процент скидки от РРЦ. На витрине: цена = РРЦ × (1 − p/100),
 * РРЦ зачёркивается, на карточке бейдж «-p%». Категория = группа каталога — покрывает
 * все её листья (например «Холодильники и морозильники» закрывает оба пункта ТЗ).
 *
 * Правила матрицы и корзинная скидка не стекаются: товар с матричной скидкой
 * корзинный процент не получает (правило согласовано в диско 10.12.2026).
 */

export const BRAND_GROUP_DISCOUNTS_KEY = 'brand_group_discounts';

export type BrandGroupDiscount = { brand: string; root: string; group: string; percent: number };

let cache: { at: number; rules: BrandGroupDiscount[] } | null = null;
const TTL_MS = 10_000;

async function getSetting(key: string): Promise<any | null> {
	const rows = await sql`select value from settings where key = ${key} limit 1`;
	if (!rows.length) return null;
	try {
		return JSON.parse(rows[0].value);
	} catch {
		return null;
	}
}

async function putSetting(key: string, value: any): Promise<void> {
	const json = JSON.stringify(value);
	await sql`
		insert into settings (key, value, updated_at)
		values (${key}, ${json}, now())
		on conflict (key) do update set value = ${json}, updated_at = now()
	`;
}

function parseRules(stored: any): BrandGroupDiscount[] {
	if (!Array.isArray(stored)) return [];
	const out: BrandGroupDiscount[] = [];
	for (const item of stored) {
		if (!item || typeof item !== 'object') continue;
		const brand = typeof item.brand === 'string' ? item.brand.trim() : '';
		const root = typeof item.root === 'string' ? item.root.trim().toLowerCase() : '';
		const group = typeof item.group === 'string' ? item.group.trim().toLowerCase() : '';
		const percent = Number(item.percent);
		if (brand && root && group && Number.isFinite(percent) && percent > 0 && percent < 100) {
			out.push({ brand, root, group, percent: Math.round(percent * 10) / 10 });
		}
	}
	return out;
}

export async function getBrandGroupDiscounts(): Promise<BrandGroupDiscount[]> {
	if (cache && Date.now() - cache.at < TTL_MS) return cache.rules;
	const stored = await getSetting(BRAND_GROUP_DISCOUNTS_KEY);
	const rules = parseRules(stored);
	cache = { at: Date.now(), rules };
	return rules;
}

export async function saveBrandGroupDiscounts(rules: BrandGroupDiscount[]): Promise<BrandGroupDiscount[]> {
	const clean = parseRules(rules);
	const seen = new Set<string>();
	const unique = clean.filter((r) => {
		const key = `${r.brand.toLowerCase()}|${r.root}|${r.group}`;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
	await putSetting(BRAND_GROUP_DISCOUNTS_KEY, unique);
	cache = { at: Date.now(), rules: unique };
	return unique;
}

/** Процент матрицы для бренда и пары корень×группа (нижний регистр), 0 — нет.
 *  root обязателен: slug группы не уникален между корнями («Стиральные и
 *  сушильные машины» есть и в КБТ, и во Встраиваемой — з.12.2026) */
export function matchBrandDiscount(
	discounts: BrandGroupDiscount[],
	brandLower: string | null | undefined,
	rootSlugLower: string | null | undefined,
	groupSlugLower: string | null | undefined
): number {
	if (!brandLower || !rootSlugLower || !groupSlugLower) return 0;
	const b = brandLower.toLowerCase();
	const r = rootSlugLower.toLowerCase();
	const g = groupSlugLower.toLowerCase();
	for (const rule of discounts) {
		if (rule.brand.toLowerCase() === b && rule.root === r && rule.group === g) return rule.percent;
	}
	return 0;
}

/** Цена по матрице от базовой (РРЦ) */
export function applyMatrixDiscount(basePrice: number, percent: number): number {
	return percent > 0 ? basePrice * (1 - percent / 100) : basePrice;
}

/** Навесить матричные скидки на выборку товаров: row.final_price / row.discount_percent */
export async function applyBrandDiscounts(rows: any[]): Promise<void> {
	if (!rows.length) return;
	const discounts = await getBrandGroupDiscounts();
	if (!discounts.length) return;
	for (const row of rows) {
		const brand = row.brand?.name ?? null;
		const base = Number(row.price_rrc ?? row.price_ric ?? 0);
		if (!brand || !base) continue;
		const percent = matchBrandDiscount(
			discounts,
			brand,
			row.catalog_root_slug,
			row.catalog_group_slug
		);
		if (percent > 0) {
			row.discount_percent = percent;
			row.final_price = base * (1 - percent / 100);
		}
	}
}
