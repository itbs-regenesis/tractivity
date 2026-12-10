/**
 * Enforces the "never do" list from CLAUDE.md as a fast text scan. Runs in `pnpm verify`.
 * Pure `findViolations` is unit tested; the runner below only gathers files and prints.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

export type Violation = { file: string; line: number; rule: string; message: string };

type Rule = {
  id: string;
  message: string;
  /** A line matches when the pattern matches or the test returns true. */
  pattern: RegExp;
  test?: (line: string) => boolean;
  /** Path prefixes the rule applies to. Omitted means every scanned file. */
  scope?: string[];
  /** Exact paths the rule skips (the one module that is allowed to do the thing). */
  exclude?: string[];
};

// Built from a code point so this file does not contain the character it forbids.
const EM_DASH = String.fromCharCode(0x2014);

const EXTERNAL_HOSTS = [
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'googletagmanager.com',
  'google-analytics.com',
  'firebaseio.com',
  'supabase.co',
  'sentry.io',
  'segment.io',
  'mixpanel.com',
  'vitals.vercel-insights.com',
];

/** The text a person can read in the UI: string literals and JSX text on one line. */
export function userFacingSegments(line: string): string[] {
  const trimmed = line.trimStart();
  if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return [];
  const segments: string[] = [];
  for (const m of line.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) segments.push(m[2] ?? '');
  for (const m of line.matchAll(/>([^<>{}\n]+)</g)) segments.push(m[1] ?? '');
  return segments;
}

/**
 * The role is called DA (Derma Advisor) wherever a person can read it (D150). The internal role
 * code stays `BA`, so only text with other words around the code is caught here: an exact string
 * 'BA' is the code, and the display uses of it are reviewed by hand and by the rule below.
 */
export function usesOldRoleTerm(line: string): boolean {
  return userFacingSegments(line).some(
    (text) =>
      /\bBAs?\b/.test(text) &&
      text.trim() !== 'BA' &&
      /[A-Za-z]{2,}/.test(text.replace(/\bBAs?\b/g, '')),
  );
}

const RULES: Rule[] = [
  {
    id: 'no-em-dash',
    message: 'Em dash character is not allowed. Use a comma, colon or parentheses.',
    pattern: new RegExp(EM_DASH),
  },
  {
    id: 'no-geolocation',
    message: 'Geolocation must never be used (privacy rule).',
    pattern: /navigator\s*\.\s*geolocation|getCurrentPosition|watchPosition/,
    scope: ['src/', 'scripts/'],
  },
  {
    id: 'no-dangerous-html',
    message: 'dangerouslySetInnerHTML is not allowed without a reviewed sanitizer.',
    pattern: /dangerouslySetInnerHTML/,
    scope: ['src/'],
  },
  {
    id: 'no-history-mutation',
    message:
      'audit_log and sale_items are append only and sales are never deleted (void instead). Never UPDATE or DELETE them.',
    pattern:
      /(update|delete\s+from)\s+["']?(audit_log|sale_items)|delete\s+from\s+["']?sales|\.(update|delete)\(\s*(auditLog|saleItems)|\.delete\(\s*sales/i,
    scope: ['src/', 'scripts/'],
    // the purge of demo data is the one place allowed to delete (it runs as the schema owner)
    exclude: ['scripts/purge-dummy.ts', 'src/server/seed/purge.ts'],
  },
  {
    id: 'no-browser-dialogs',
    message:
      'No window.confirm, alert or prompt: use useConfirm() and useToast() from components/feedback (animated, themed, says what will happen).',
    pattern:
      /(?<![\w$])window\s*\.\s*(confirm|alert|prompt)\s*\(|(?<![\w$])globalThis\s*\.\s*(confirm|alert|prompt)\s*\(|(^|[^.\w$])(alert|prompt)\s*\(/,
    scope: ['src/'],
  },
  {
    id: 'client-ip-in-one-place',
    message:
      'The client address comes from src/server/security/client-ip.ts only (it knows which header the configured proxy can be trusted for). Do not read forwarding headers anywhere else.',
    pattern: /x-forwarded-for|x-real-ip|cf-connecting-ip/i,
    scope: ['src/'],
    exclude: ['src/server/security/client-ip.ts'],
  },
  {
    id: 'old-app-name',
    message:
      'The product is called "Tractivity", subtitle "Regenesis Retail Productivity Tracker" (D95), written once in src/lib/brand.ts. Do not bring back the old names.',
    pattern:
      /Uriage BA(?![A-Za-z])|Uriage Sales|Produktivitas BA Uriage|Retail Tracker|Uriage Retail|retail-tracker/,
    scope: ['src/', 'tests/'],
  },
  {
    id: 'no-sale-price',
    message:
      'A sale line has no price of its own, except the one the history import stores from a file (D180). Never take a price from a screen or a request.',
    pattern: /unitPrice/i,
    scope: ['src/'],
    exclude: [
      // the file reader, the importer, the value expression, the column, and the Manager correction
      // that carries an imported price to the replacement sale
      'src/domain/history/da.ts',
      'src/domain/history/sales-report.ts',
      'src/server/db/price.ts',
      'src/server/db/schema/work.ts',
      'src/server/services/history-import.ts',
      'src/server/services/sales.ts',
    ],
  },
  {
    id: 'no-order-features',
    message:
      'Orders, prices, promotions, restock, returns and approvals are deliberately not part of this product (spec section 1).',
    // stock_movements was on this list until the owner approved recording deliveries and transfers
    // (D139): units and places only, no price, order or approval
    pattern: /(promotion|discount|sales_orders)/i,
    scope: ['src/'],
    // the owner asked for an event calendar that records promotions and discount percentages for
    // analysis only (D173): it prices nothing and orders nothing, and only these files name them
    exclude: [
      'src/app/api/v1/events/route.ts',
      'src/components/events/event-calendar.tsx',
      'src/components/events/event-dialogs.tsx',
      'src/components/events/event-form-dialog.tsx',
      'src/domain/events.ts',
      'src/lib/api-schemas-events.ts',
      'src/lib/i18n/id-events.ts',
      'src/lib/i18n/id-export.ts',
      'src/lib/i18n/id-help-staff.ts',
      'src/lib/i18n/id-help.ts',
      'src/server/db/schema/events.ts',
      // removes the demo rows of the calendar tables
      'src/server/seed/purge.ts',
      'src/server/services/events.ts',
      'src/server/services/exports-events.ts',
      // only lists the discount download of the calendar among the export kinds
      'src/server/services/exports.ts',
    ],
  },
  {
    id: 'no-adhoc-locale-format',
    message:
      'Format numbers and dates through src/lib/format.ts so Indonesian formats stay consistent.',
    pattern: /\.toLocale(?:Date|Time)?String\s*\(|new\s+Intl\.(?:NumberFormat|DateTimeFormat)\s*\(/,
    scope: ['src/'],
    exclude: ['src/lib/format.ts'],
  },
  {
    id: 'no-native-select',
    message:
      'No browser <select>: use Dropdown (components/ui/dropdown) so every list looks and behaves the same, with a sheet on phones (D108).',
    pattern: /<select[\s>]/,
    scope: ['src/'],
  },
  {
    id: 'no-native-date-input',
    message:
      'No browser date input: use DateField (components/ui/date-field), the calendar that matches the app and the Asia/Jakarta business date (D108).',
    pattern: /type=["'](date|month|datetime-local|week)["']/,
    scope: ['src/'],
  },
  {
    id: 'no-beauty-advisor',
    message:
      'The role is called DA (Derma Advisor). Never write Beauty Advisor, Dermo Advisor or Brand Ambassador in user facing text (D150).',
    pattern: /^(?!\s*(\/\/|\*|\/\*)).*(Beauty Advisor|Dermo Advisor|Brand Ambassador)/i,
    scope: ['src/'],
  },
  {
    id: 'no-standalone-ba',
    message:
      'Say DA (Derma Advisor), not BA, in text a person reads. The internal role code BA stays (D150).',
    pattern: /\b(header|label|title|text)\s*:\s*['"]BA['"]/,
    test: usesOldRoleTerm,
    scope: ['src/lib/i18n/', 'src/components/', 'src/app/'],
  },
  {
    id: 'no-external-saas',
    message: 'Data stays on the company server. No third party hosts, fonts or analytics.',
    pattern: new RegExp(EXTERNAL_HOSTS.map((host) => host.replaceAll('.', '\\.')).join('|')),
    scope: ['src/', 'scripts/'],
  },
];

/** Files that legitimately mention the forbidden text (this file defines the rules). */
const SELF = 'scripts/check-rules.ts';

export function findViolations(file: string, text: string): Violation[] {
  const path = file.replaceAll('\\', '/');
  const found: Violation[] = [];
  const lines = text.split('\n');

  for (const rule of RULES) {
    if (path === SELF && rule.id !== 'no-em-dash') continue;
    if (rule.scope && !rule.scope.some((prefix) => path.startsWith(prefix))) continue;
    if (rule.exclude?.includes(path)) continue;
    lines.forEach((content, index) => {
      if (rule.pattern.test(content) || rule.test?.(content)) {
        found.push({ file: path, line: index + 1, rule: rule.id, message: rule.message });
      }
    });
  }
  return found;
}

const SKIP_EXTENSIONS = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|xlsx|pdf|dump|gz|zip|lock)$/i;
const SKIP_FILES = new Set(['pnpm-lock.yaml']);

function listFiles(): string[] {
  const out = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  return out
    .split('\0')
    .filter(Boolean)
    .filter((file) => !SKIP_EXTENSIONS.test(file) && !SKIP_FILES.has(file));
}

function main(): void {
  const violations: Violation[] = [];
  for (const file of listFiles()) {
    let text: string;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue; // deleted in the working tree but still listed by git
    }
    violations.push(...findViolations(file, text));
  }

  if (violations.length === 0) {
    process.stdout.write('check-rules: ok\n');
    return;
  }
  for (const v of violations) {
    process.stderr.write(`${v.file}:${v.line}: [${v.rule}] ${v.message}\n`);
  }
  process.stderr.write(`check-rules: ${violations.length} violation(s)\n`);
  process.exit(1);
}

if (import.meta.main) main();
