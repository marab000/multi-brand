import { json } from '@sveltejs/kit';
import { sql } from '$lib/db';
import { applyBrandDiscounts } from '$lib/server/brandDiscounts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
  const idsParam = url.searchParams.get('ids')?.trim();
  if (!idsParam) return json([]);

  const ids = idsParam
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  if (!ids.length) return json([]);

  try {
    const rows = await sql`
      select p.id, p.name, p.description, p.brand, p.specs,
             p.price_rrc, p.price_ric, p.external_id, p.raw,
             p.catalog_root_slug, p.catalog_group_slug,
             coalesce(
               json_agg(json_build_object('url', pi.url, 'position', pi.position) order by pi.position)
               filter (where pi.id is not null),
               '[]'
             ) as images
      from products p
      left join product_images pi on pi.product_id = p.id
      where p.id = ANY(${ids}::uuid[])
      group by p.id
    `;
    // матрица «бренд × категория» (з.8 ТЗ): корзина синкается через этот эндпоинт —
    // цены должны совпадать с витриной
    try {
      await applyBrandDiscounts(rows);
    } catch {
      // без матрицы — обычные цены
    }
    return json(rows);
  } catch (e) {
    console.error('BATCH ERROR:', e);
    return json([]);
  }
};
