import type { LayoutServerLoad } from './$types';
import { sql } from '$lib/db';
import { filterCatalogRootsByAvailability, getCatalogRoots } from '$lib/server/categories';
import { getContacts } from '$lib/server/contacts';
import { buildExclusionFilter, getExcludedRules } from '$lib/server/tetrasis';

export const load: LayoutServerLoad = async ({ locals }) => {
	// исключения «бренд × категория» (з.13 ТЗ) — предикат в счётчиках меню каталога
	const excluded = buildExclusionFilter(await getExcludedRules());
	const [availabilityRows, contacts, countRows] = await Promise.all([
    sql`
      SELECT DISTINCT
        catalog_root_slug AS root_slug,
        catalog_group_slug AS group_slug,
        catalog_leaf_slug AS leaf_slug
      FROM products
      WHERE catalog_root_slug IS NOT NULL
        AND price_rrc IS NOT NULL
    `,
    getContacts(),
    // счётчики товаров для меню каталога (в query нет своих $n — фрагмент нумеруется от 1)
    sql.unsafe(
      `SELECT LOWER(TRIM(catalog_root_slug)) AS root_slug, COUNT(*)::int AS count
       FROM products
       WHERE catalog_root_slug IS NOT NULL AND price_rrc IS NOT NULL${excluded.text}
       GROUP BY 1`,
      excluded.values
    )
  ]);

  const filteredRoots = filterCatalogRootsByAvailability(
    getCatalogRoots(),
    availabilityRows as any[]
  );

  const rootCounts: Record<string, number> = {};
  for (const row of countRows as unknown as { root_slug: string; count: number }[]) {
    rootCounts[row.root_slug] = row.count;
  }

	return {
		catalogRoots: filteredRoots,
		rootCounts,
		contacts,
		user: locals.user,
		// город поддомена и origin для канониклов (msk./ufa. каноникалят сами на себя)
		city: locals.city,
		siteOrigin: locals.siteOrigin
	};
};
