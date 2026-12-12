/**
 * Определения ручных плашек (з.9 ТЗ 04.12.2026) — общий источник для сервера
 * (валидация сохранения) и админ-UI (кнопки-переключатели).
 */
export type BadgeTone = 'yellow' | 'green' | 'dark';

export type BadgeDef = {
	key: string;
	label: string;
	/** плашке нужно числовое значение (Скидка %, Экономия %, Выгода ₽) */
	needsValue: boolean;
	/** формат подписи: {v} — значение */
	format?: string;
	tone: BadgeTone;
	/** статусные заменяют строку стока, на фото не рисуются */
	status?: boolean;
};

export const BADGE_DEFS: BadgeDef[] = [
	{ key: 'sale', label: 'Акция', needsValue: false, tone: 'yellow' },
	{ key: 'best_price', label: 'Лучшая цена', needsValue: false, tone: 'green' },
	{ key: 'product_of_month', label: 'Товар месяца', needsValue: false, tone: 'green' },
	{
		key: 'economy_percent',
		label: 'Экономия %',
		needsValue: true,
		format: 'Экономия {v}%',
		tone: 'yellow'
	},
	{ key: 'out_of_stock', label: 'Под заказ', needsValue: false, tone: 'dark', status: true },
	{ key: 'low_stock', label: 'Мало осталось', needsValue: false, tone: 'dark', status: true },
	{ key: 'hit', label: 'Хит продаж', needsValue: false, tone: 'green' },
	{
		key: 'discount_percent',
		label: 'Скидка %',
		needsValue: true,
		format: 'Скидка {v}%',
		tone: 'yellow'
	},
	{
		key: 'benefit_rub',
		label: 'Выгода ₽',
		needsValue: true,
		format: 'Выгода {v} ₽',
		tone: 'yellow'
	},
	{ key: 'kit_gift', label: 'Подарок за комплект', needsValue: false, tone: 'green' },
	{ key: 'in_stock', label: 'В наличии', needsValue: false, tone: 'green', status: true },
	{ key: 'new', label: 'Новинка', needsValue: false, tone: 'green' }
];

export const BADGE_BY_KEY = new Map(BADGE_DEFS.map((d) => [d.key, d]));
