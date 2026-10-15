import { businessDateOf } from '@/domain/dates';
import { analyticsQuery, restockSuggestionsDto } from '@/lib/api-schemas-analytics';
import { route } from '@/server/http/api';
import { restockSuggestions } from '@/server/services/analytics';

export const GET = route(
  {
    method: 'GET',
    path: '/analytics/restock',
    access: 'spv',
    tag: 'Analytics',
    summary: 'Restock suggestions: low cover or low stock, quantity to reach 10 days of cover',
    query: analyticsQuery.pick({ outletId: true }),
    response: restockSuggestionsDto,
  },
  async ({ db, now, query }) => ({
    data: await restockSuggestions(db, businessDateOf(now), query.outletId),
  }),
);
