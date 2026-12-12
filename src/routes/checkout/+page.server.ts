import type { PageServerLoad } from './$types';

// Отдельной корзинской скидки больше нет: чекаут считает по ценам витрины
// (матрица «бренд × категория» уже в item.price), сервер заказов пересчитает так же.
export const load: PageServerLoad = async ({ locals }) => {
  return { user: locals.user, city: locals.city };
};
