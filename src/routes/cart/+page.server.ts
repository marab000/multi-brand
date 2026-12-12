import type { PageServerLoad } from './$types';

// Отдельной корзинской скидки больше нет: цены в корзине = цены витрины
// (матрица «бренд × категория» приходит в item.price через cart.sync()).
export const load: PageServerLoad = async ({ locals }) => {
  return { user: locals.user };
};
