import { sql } from '$lib/db';
import { TETRAIS_API_KEY } from '$env/static/private';

// Управление синком Тетриса из админки: список брендов (settings.tetrasis_brands)
// и состояние последнего запуска (settings.tetrasis_sync_state).
// Сам скрипт синка — scripts/sync-tetrasis-products/sync.js, он читает те же настройки.

const API_BASE = 'https://tetrasis-bt.ru';
export const SYNC_COOLDOWN_MS = 15 * 60 * 1000;
// если статус running висит дольше — считаем запуск зависшим и разрешаем новый
const STALE_RUNNING_MS = 3 * 60 * 60 * 1000;

export const BRANDS_KEY = 'tetrasis_brands';
export const STATE_KEY = 'tetrasis_sync_state';
export const EXCLUDED_CATEGORIES_KEY = 'tetrasis_excluded_categories';

export type BrandConfig = { all: string[]; enabled: string[] };
export type SyncState = {
	status: 'idle' | 'running' | 'done' | 'failed';
	startedAt: string | null;
	finishedAt: string | null;
	source: 'admin' | 'cli' | null;
	error: string | null;
	unmatched: string[];
};

const DEFAULT_STATE: SyncState = {
	status: 'idle',
	startedAt: null,
	finishedAt: null,
	source: null,
	error: null,
	unmatched: []
};

export function cleanBrandName(s: string): string {
	return String(s || '')
		.replace(/['"]/g, '')
		.trim();
}

// слияние списков брендов без дублей по нижнему регистру (наши канонические имена приоритетнее)
function mergeBrandLists(primary: string[], secondary: string[]): string[] {
	const byKey = new Map<string, string>();
	for (const b of [...primary, ...secondary]) {
		const clean = cleanBrandName(b);
		if (!clean) continue;
		const key = clean.toLowerCase();
		if (!byKey.has(key)) byKey.set(key, clean);
	}
	return [...byKey.values()];
}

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

export function hasApiKey(): boolean {
	return Boolean(TETRAIS_API_KEY);
}

async function fetchApiBrands(): Promise<string[] | null> {
	if (!TETRAIS_API_KEY) return null;
	try {
		const res = await fetch(`${API_BASE}/exch_api.php?CODE=${TETRAIS_API_KEY}`, {
			signal: AbortSignal.timeout(20000)
		});
		if (!res.ok) return null;
		const list = await res.json();
		if (!Array.isArray(list)) return null;
		return list.map((b: any) => String(b?.NAME || '')).filter(Boolean);
	} catch {
		return null;
	}
}

// бренды чужих конвейеров из brands.json (source !== 'tetrasis'): в админке
// показываются, но тумблер синка для них заблокирован — АПИ тетриса их не имеет
export async function externalBrands(): Promise<string[]> {
	const fs = await import('node:fs/promises');
	const path = await import('node:path');
	try {
		const file = path.resolve('scripts/sync-tetrasis-products/brands.json');
		const raw = JSON.parse(await fs.readFile(file, 'utf8'));
		if (Array.isArray(raw)) {
			return raw
				.filter((b: any) => typeof b !== 'string' && b?.source && b.source !== 'tetrasis')
				.map((b: any) => cleanBrandName(b?.name))
				.filter(Boolean);
		}
	} catch {
		// файла нет — внешних брендов не знаем
	}
	return [];
}

// brands.json — справочник: канонические имена + источник конвейера ({name, source}).
// В синк по умолчанию годятся только tetrasis-бренды — у остальных на АПИ тетриса пусто.
async function defaultBrands(source?: 'tetrasis'): Promise<string[]> {
	const fs = await import('node:fs/promises');
	const path = await import('node:path');
	try {
		const file = path.resolve('scripts/sync-tetrasis-products/brands.json');
		const raw = JSON.parse(await fs.readFile(file, 'utf8'));
		if (Array.isArray(raw)) {
			return raw
				.filter((b: any) => !source || typeof b === 'string' || b?.source === source)
				.map((b: any) => cleanBrandName(typeof b === 'string' ? b : b?.name))
				.filter(Boolean);
		}
	} catch {
		// файла нет (например, на проде после переезда) — не беда
	}
	return [];
}

/** Читает конфиг брендов; при первом обращении досевает список из АПИ Тетриса. */
export async function getBrandConfig(): Promise<BrandConfig> {
	const stored = await getSetting(BRANDS_KEY);
	const fallback = await defaultBrands();
	// дефолтный enabled — только тетрисовые бренды, иначе при первом засеве
	// в синк попадает климат/чужие конвейеры и висит мёртвым грузом
	const enabledFallback = await defaultBrands('tetrasis');
	const allBase = mergeBrandLists(Array.isArray(stored?.all) ? stored.all : [], fallback);
	const enabled = Array.isArray(stored?.enabled)
		? stored.enabled.map(cleanBrandName).filter(Boolean)
		: enabledFallback;

	let all = allBase;
	// первый запуск: тянем полный список брендов из АПИ
	if (!stored) {
		const apiBrands = await fetchApiBrands();
		if (apiBrands) all = mergeBrandLists(all, apiBrands);
	}
	if (!Array.isArray(stored)) await putSetting(BRANDS_KEY, { all, enabled });
	return { all, enabled };
}

export async function saveEnabledBrands(enabled: string[]): Promise<BrandConfig> {
	const cfg = await getBrandConfig();
	const clean = mergeBrandLists(enabled, []);
	await putSetting(BRANDS_KEY, { all: cfg.all, enabled: clean });
	return { all: cfg.all, enabled: clean };
}

export async function getSyncState(): Promise<SyncState> {
	const stored = await getSetting(STATE_KEY);
	return { ...DEFAULT_STATE, ...(stored && typeof stored === 'object' ? stored : {}) };
}

// excluded-categories.json — бутстрап-список на самый первый запуск, дальше
// источник правды — settings.tetrasis_excluded_categories (управляется в админке)
async function bootstrapExcludedCategories(): Promise<string[]> {
	const fs = await import('node:fs/promises');
	const path = await import('node:path');
	try {
		const file = path.resolve('scripts/sync-tetrasis-products/excluded-categories.json');
		const raw = JSON.parse(await fs.readFile(file, 'utf8'));
		if (Array.isArray(raw?.categories)) return raw.categories.map((c: any) => String(c).trim()).filter(Boolean);
	} catch {
		// файла нет — считаем, что исключений нет
	}
	return [];
}

/**
 * Исключения синка — один механизм для всего: ключ хранит смешанный массив,
 * строка = глобальное исключение категории, объект { brand, category } =
 * исключение категории внутри конкретного бренда (ТЗ 10.12.2026, з.13).
 * Правила аддитивные и только выключающие: совпало любое — товар скрыт.
 */
export type ExcludedRule = { brand: string | null; category: string };

let excludedRulesCache: { at: number; rules: ExcludedRule[] } | null = null;
const EXCLUDED_RULES_TTL_MS = 10_000;

async function bootstrapExcludedRules(): Promise<ExcludedRule[]> {
	return (await bootstrapExcludedCategories()).map((category) => ({ brand: null, category }));
}

function parseExcludedRules(stored: any): ExcludedRule[] {
	if (!Array.isArray(stored)) return [];
	const rules: ExcludedRule[] = [];
	for (const item of stored) {
		if (typeof item === 'string') {
			const category = item.trim();
			// «[object Object]» — след склейки объекта со строкой, такого правила быть не может
			if (category && category !== '[object Object]') rules.push({ brand: null, category });
		} else if (item && typeof item === 'object' && typeof item.category === 'string') {
			const category = item.category.trim();
			const brand = typeof item.brand === 'string' ? item.brand.trim() : '';
			// brand: null — глобальное правило, brand: «…» — правило внутри бренда
			if (category && category !== '[object Object]') rules.push({ brand: brand || null, category });
		}
	}
	return rules;
}

/** Все правила исключений (глобальные + брендовые); 10с кэш, сброс при сохранении. */
export async function getExcludedRules(): Promise<ExcludedRule[]> {
	if (excludedRulesCache && Date.now() - excludedRulesCache.at < EXCLUDED_RULES_TTL_MS) {
		return excludedRulesCache.rules;
	}
	const stored = await getSetting(EXCLUDED_CATEGORIES_KEY);
	const rules = stored !== null ? parseExcludedRules(stored) : await bootstrapExcludedRules();
	if (stored === null) await putSetting(EXCLUDED_CATEGORIES_KEY, rules);
	excludedRulesCache = { at: Date.now(), rules };
	return rules;
}

export async function saveExcludedRules(rules: ExcludedRule[]): Promise<ExcludedRule[]> {
	const seen = new Set<string>();
	const clean: ExcludedRule[] = [];
	for (const rule of rules) {
		const brand = typeof rule.brand === 'string' ? rule.brand.trim() : '';
		const category = typeof rule.category === 'string' ? rule.category.trim() : '';
		if (!category) continue;
		if (brand) {
			const key = `${brand.toLowerCase()}|${category.toLowerCase()}`;
			if (seen.has(key)) continue;
			seen.add(key);
			clean.push({ brand, category });
		} else {
			const key = `|${category.toLowerCase()}`;
			if (seen.has(key)) continue;
			seen.add(key);
			clean.push({ brand: null, category });
		}
	}
	await putSetting(EXCLUDED_CATEGORIES_KEY, clean);
	excludedRulesCache = { at: Date.now(), rules: clean };
	return clean;
}

/**
 * Условие исключений «бренд × категория» (з.13 ТЗ) как чистый SQL-текст + значения:
 * { text: ' AND (not (...) or not (...))', values: [категория, бренды, ...] }.
 * alias — 'p.' внутри catalogApi либо '' для products. Плейсхолдеры $n нумеруются
 * с 1 — вызывающий смещает индексы сам (как в buildWhere) или конкатенирует значения.
 * Глобальные правила (brand: null) пропускаются — их снимает чистящая проводка синка.
 */
export function buildExclusionFilter(
	rules: ExcludedRule[],
	alias: '' | 'p.' = '',
	paramOffset = 0
): { text: string; values: any[] } {
	const byCategory = new Map<string, string[]>();
	for (const rule of rules) {
		if (!rule.brand) continue;
		const cat = rule.category.toLowerCase();
		const brands = byCategory.get(cat) ?? [];
		const brand = rule.brand.toLowerCase();
		if (!brands.includes(brand)) brands.push(brand);
		if (brands.length) byCategory.set(cat, brands);
	}
	if (!byCategory.size) return { text: '', values: [] };
	const values: any[] = [];
	const conditions: string[] = [];
	for (const [cat, brands] of byCategory) {
		values.push(cat);
		const catIdx = paramOffset + values.length;
		values.push(brands);
		const brandsIdx = paramOffset + values.length;
		conditions.push(
			`LOWER(TRIM(COALESCE(${alias}category, ''))) = $${catIdx} and lower(${alias}brand->>'name') = ANY($${brandsIdx})`
		);
	}
	const text = ` AND (${conditions.map((c) => `not (${c})`).join(' and ')})`;
	return { text, values };
}

export async function setSyncState(patch: Partial<SyncState>): Promise<SyncState> {
	const next = { ...(await getSyncState()), ...patch };
	await putSetting(STATE_KEY, next);
	return next;
}

export async function getSyncStateView() {
	const state = await getSyncState();
	const now = Date.now();
	const started = state.startedAt ? Date.parse(state.startedAt) : 0;
	const running = state.status === 'running' && now - started < STALE_RUNNING_MS;
	const cooldownMs = running ? 0 : Math.max(0, SYNC_COOLDOWN_MS - (now - started));
	return { state, running, cooldownMs, canRun: !running && cooldownMs === 0 };
}

export function cooldownError(cooldownMs: number): string {
	const min = Math.ceil(cooldownMs / 60000);
	return `Синхронизацию можно запускать не чаще, чем раз в 15 минут. Подождите ещё ${min} мин.`;
}
