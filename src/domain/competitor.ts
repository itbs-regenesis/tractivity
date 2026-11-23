/**
 * What a competitor is doing at a shop, as tags the DA taps (D138), next to the free text of D130.
 * A tag is "BRAND:TYPE". Counting tags per month tells the Manager which brand pushes which kind of
 * activity, which free text cannot do.
 */
export const COMPETITOR_BRANDS = [
  'LRP',
  'BIODERMA',
  'CETAPHIL',
  'LABORE',
  'ERHA',
  'LAINNYA',
] as const;
export const COMPETITOR_ACTIVITY_TYPES = ['PROMO', 'GWP', 'DISKON', 'DISPLAY', 'SPG'] as const;
export type CompetitorBrand = (typeof COMPETITOR_BRANDS)[number];
export type CompetitorActivityType = (typeof COMPETITOR_ACTIVITY_TYPES)[number];

export const COMPETITOR_TYPE_LABEL: Record<CompetitorActivityType, string> = {
  PROMO: 'Promo',
  GWP: 'GWP',
  DISKON: 'Diskon',
  DISPLAY: 'Display baru',
  SPG: 'Tenaga promosi',
};

export const COMPETITOR_TAGS: string[] = COMPETITOR_BRANDS.flatMap((brand) =>
  COMPETITOR_ACTIVITY_TYPES.map((type) => `${brand}:${type}`),
);

export function isCompetitorTag(value: string): boolean {
  return COMPETITOR_TAGS.includes(value);
}

/** "LRP:PROMO" -> "LRP, Promo" */
export function competitorTagText(tag: string): string {
  const [brand, type] = tag.split(':');
  const label = COMPETITOR_TYPE_LABEL[type as CompetitorActivityType] ?? type;
  return `${brand}, ${label}`;
}
