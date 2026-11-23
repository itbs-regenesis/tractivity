/** API contracts for the monthly Guardian report import and the reconciliation. */
import { z } from 'zod';
import { ALIAS_KINDS, RECONCILIATION_STATUSES, REPORT_STATUSES } from '@/domain/enums';
import { iso, monthText, uuid } from './api-schemas';

export const mappingDto = z.object({
  headerRow: z.number().int().min(0).max(500),
  outlet: z.number().int().min(-1).max(200),
  product: z.number().int().min(-1).max(200),
  qty: z.number().int().min(-1).max(200),
  date: z.number().int().min(0).max(200).nullable(),
  fillDownOutlet: z.boolean().optional(),
});
export type MappingDto = z.infer<typeof mappingDto>;

export const reportDto = z.object({
  id: uuid(),
  month: monthText(),
  fileName: z.string(),
  status: z.enum(REPORT_STATUSES),
  rowCount: z.number().int(),
  uploadedByName: z.string(),
  createdAt: iso(),
  finalizedAt: iso().nullable(),
});
export type ReportDto = z.infer<typeof reportDto>;

export const templateDto = z.object({ id: uuid(), name: z.string(), mapping: mappingDto });

export const uploadQuery = z.object({
  month: monthText(),
  /** Which sheet of a workbook to read; the one with most rows when left out. */
  sheet: z.string().trim().min(1).max(100).optional(),
  /** Read the file again into this report (it has not been mapped to a final result yet). */
  replace: uuid().optional(),
});
export const uploadResultDto = z.object({
  report: reportDto,
  /** The first rows of the sheet, so the Manager can see which column is which. */
  preview: z.array(z.array(z.string())),
  columnCount: z.number().int(),
  suggestion: mappingDto,
  suggestionComplete: z.boolean(),
  templates: z.array(templateDto),
  /** Sheets of a workbook (empty for a CSV) and the one that was read. */
  sheets: z.array(z.string()),
  sheet: z.string().nullable(),
  /** The file looks like a pivot table (products down, outlets across), which is not read. */
  pivot: z.boolean(),
});
export type UploadResultDto = z.infer<typeof uploadResultDto>;

export const mappingBody = z.object({
  mapping: mappingDto,
  saveTemplateAs: z.string().trim().min(2).max(60).optional(),
});

export const nameMatchDto = z.object({
  kind: z.enum(ALIAS_KINDS),
  raw: z.string(),
  rows: z.number().int(),
  qty: z.number().int(),
  matched: z.boolean(),
  targetId: uuid().nullable(),
  targetName: z.string().nullable(),
  suggestions: z.array(
    z.object({
      id: uuid(),
      name: z.string(),
      score: z.number(),
      /** Words that set the report's name and this candidate apart, to highlight. */
      distinct: z.object({ report: z.array(z.string()), master: z.array(z.string()) }),
    }),
  ),
});
export type NameMatchDto = z.infer<typeof nameMatchDto>;

export const matchSummaryDto = z.object({
  report: reportDto,
  rowCount: z.number().int(),
  issues: z.array(z.object({ rowNo: z.number().int(), reason: z.string() })),
  issueCount: z.number().int(),
  /** What was set aside on purpose, so nothing disappears without a word. */
  setAside: z.object({
    subtotalRows: z.number().int(),
    outsideMonthRows: z.number().int(),
    returnRows: z.number().int(),
    filledDown: z.number().int(),
    months: z.array(z.string()),
  }),
  outlets: z.array(nameMatchDto),
  products: z.array(nameMatchDto),
  unmatchedRows: z.number().int(),
});
export type MatchSummaryDto = z.infer<typeof matchSummaryDto>;

export const confirmMatchBody = z.object({
  kind: z.enum(ALIAS_KINDS),
  raw: z.string().min(1).max(300),
  /** The master data record it is, or null to leave the name unmatched. */
  targetId: uuid().nullable(),
});

export const reconRowDto = z.object({
  outletId: uuid(),
  /** OUR name; the screen shows the Guardian name beside it (D149). */
  outletName: z.string(),
  outletGuardianName: z.string(),
  productId: uuid(),
  productName: z.string(),
  productGuardianName: z.string(),
  baId: uuid().nullable(),
  baName: z.string().nullable(),
  claimed: z.number().int(),
  guardianQty: z.number().int(),
  verified: z.number().int(),
  diff: z.number().int(),
  status: z.enum(RECONCILIATION_STATUSES),
});
export type ReconRowDto = z.infer<typeof reconRowDto>;

const summary = z.object({
  claimed: z.number().int(),
  verified: z.number().int(),
  /** Fraction verified (1 = all claims covered). Null when nothing was claimed. */
  ratio: z.number().nullable(),
});

export const reconciliationQuery = z.object({ month: monthText() });
export const reconciliationDto = z.object({
  month: monthText(),
  /** FINAL when a report was reconciled for the month, otherwise SEMENTARA. */
  status: z.enum(['FINAL', 'SEMENTARA']),
  report: reportDto.nullable(),
  rows: z.array(reconRowDto),
  perBa: z.array(summary.extend({ baId: uuid(), baName: z.string() })),
  overall: summary,
});
export type ReconciliationDto = z.infer<typeof reconciliationDto>;

export const ratioHistoryDto = z.object({
  items: z.array(summary.extend({ month: monthText(), baId: uuid(), baName: z.string() })),
});
export const reportListDto = z.object({ items: z.array(reportDto) });
