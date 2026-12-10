import type { BusinessDate } from '../dates';
import type { KpiMetric, KpiPeriod, TargetScope } from '../enums';

/** One version of a KPI. The versions of one series share seriesId. */
export type KpiVersion = {
  id: string;
  seriesId: string;
  name: string;
  metric: KpiMetric;
  period: KpiPeriod;
  productId: string | null;
  productRange: string | null;
  validFrom: BusinessDate;
  /** Exclusive end of the version (it no longer applies from this date), or null while open ended. */
  validTo: BusinessDate | null;
};

/** One version of a target value for a KPI series. */
export type TargetVersion = {
  id: string;
  seriesId: string;
  scope: TargetScope;
  baId: string | null;
  outletId: string | null;
  value: number;
  weight: number;
  capPct: number;
  proportional: boolean;
  rangeStart: BusinessDate | null;
  rangeEnd: BusinessDate | null;
  validFrom: BusinessDate;
  validTo: BusinessDate | null;
};

/** Units sold by one DA at one outlet of one product on one day (voided sales left out). */
export type UnitFact = {
  date: BusinessDate;
  baId: string;
  outletId: string;
  productId: string;
  productRange: string;
  qty: number;
  /** Rupiah at the list price of that day (D172). */
  value: number;
};

/** Number of sales (customers) of one DA at one outlet on one day (voided sales left out). */
export type TransactionFact = {
  date: BusinessDate;
  baId: string;
  outletId: string;
  transactions: number;
};

/** A work day that was opened with opening stock. */
export type ShiftFact = { date: BusinessDate; baId: string; outletId: string };

export type NonWorkingFact = { baId: string; date: BusinessDate };

export type Facts = {
  units: UnitFact[];
  transactions: TransactionFact[];
  shifts: ShiftFact[];
  nonWorking: NonWorkingFact[];
};

export const emptyFacts = (): Facts => ({
  units: [],
  transactions: [],
  shifts: [],
  nonWorking: [],
});

export type StatusColor = 'red' | 'yellow' | 'green';

/** Percentages: below redBelow is red, from greenFrom is green, in between yellow. */
export type Thresholds = { redBelow: number; greenFrom: number };

export type DateWindow = { start: BusinessDate; end: BusinessDate };
