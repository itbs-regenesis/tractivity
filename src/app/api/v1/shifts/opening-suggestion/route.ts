import { openingSuggestionDto, openingSuggestionQuery } from '@/lib/api-schemas-work';
import { route } from '@/server/http/api';
import { BA_ONLY } from '@/server/http/roles';
import { suggestOpening } from '@/server/services/shifts';

export const GET = route(
  {
    method: 'GET',
    path: '/shifts/opening-suggestion',
    access: BA_ONLY,
    tag: 'Work day',
    summary: 'The last closing count at an outlet, to start the opening count from',
    query: openingSuggestionQuery,
    response: openingSuggestionDto,
  },
  async ({ db, query }) => ({ data: await suggestOpening(db, query.outletId) }),
);
