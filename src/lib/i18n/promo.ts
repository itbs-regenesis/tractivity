import type { Explanation } from '@/domain/promo/types';
import { formatRupiah } from '../format';
import { id } from './id';

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));

/** The Indonesian sentence for one line of the cart's "promo yang berlaku" list. */
export function explain(item: Explanation): string {
  switch (item.kind) {
    case 'line':
      return fill(item.units > 1 ? id.promo.lineUnits : id.promo.line, {
        name: item.name,
        amount: formatRupiah(item.amount),
        product: item.productName,
        units: item.units,
      });
    case 'basket':
      return fill(id.promo.basket, { name: item.name, amount: formatRupiah(item.amount) });
    case 'gift':
      return fill(id.promo.gift, { name: item.name, qty: item.qty, product: item.productName });
    case 'gift_skipped':
      return fill(id.promo.giftSkipped, { name: item.name, product: item.productName });
  }
}
