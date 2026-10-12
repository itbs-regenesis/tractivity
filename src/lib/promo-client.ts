import type { Promotion } from '@/domain/promo/types';
import type { PromotionDto } from './api-schemas-sales';

/**
 * Turns the promotions the server sent for the sell screen back into the engine's shape. The
 * server already validated their parameters when it loaded them, so no schema (and no Zod)
 * ships to the phone for this.
 */
export function hydratePromotions(dtos: readonly PromotionDto[]): Promotion[] {
  return dtos.map(
    (dto) =>
      ({
        ...dto,
        startsAt: new Date(dto.startsAt),
        endsAt: new Date(dto.endsAt),
        createdAt: new Date(dto.createdAt),
      }) as unknown as Promotion,
  );
}
