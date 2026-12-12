import type { PageServerLoad } from './$types';
import { sql } from '$lib/db';
import { getBrandGroupDiscounts } from '$lib/server/brandDiscounts';
import { DEFAULT_CART_DISCOUNT_PERCENT, DEFAULT_EXCLUDED_BRANDS } from '$lib/utils/pricing';

export const load: PageServerLoad = async ({ locals }) => {
  let cartDiscountPercent = DEFAULT_CART_DISCOUNT_PERCENT;
  let excludedBrands: string[] = DEFAULT_EXCLUDED_BRANDS;
  try {
    const rows = await sql`SELECT key, value FROM settings WHERE key IN ('cart_discount_percent', 'excluded_brands')`;
    for (const row of rows) {
      if (row.key === 'cart_discount_percent') {
        cartDiscountPercent = Number(row.value) || 0;
      }
      if (row.key === 'excluded_brands') {
        try {
          excludedBrands = JSON.parse(row.value);
        } catch {
          // оставляем дефолт
        }
      }
    }
  } catch {
    // таблицы нет — дефолт
  }
  // матрица «бренд × категория» (з.8 ТЗ): матричные товары корзинный процент не получают
  let brandGroupDiscounts: { brand: string; group: string; percent: number }[] = [];
  try {
    brandGroupDiscounts = await getBrandGroupDiscounts();
  } catch {
    brandGroupDiscounts = [];
  }
  return { user: locals.user, cartDiscountPercent, excludedBrands, brandGroupDiscounts, city: locals.city };
};
