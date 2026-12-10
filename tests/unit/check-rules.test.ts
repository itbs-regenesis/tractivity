import { describe, expect, it } from 'vitest';
import { findViolations } from '../../scripts/check-rules.ts';

const EM_DASH = String.fromCharCode(0x2014);

function rules(file: string, text: string): string[] {
  return findViolations(file, text).map((v) => v.rule);
}

describe('check-rules', () => {
  it('flags an em dash anywhere, including docs', () => {
    expect(rules('docs/x.md', `a ${EM_DASH} b`)).toEqual(['no-em-dash']);
    expect(rules('src/a.ts', `// a ${EM_DASH} b`)).toEqual(['no-em-dash']);
  });

  it('allows plain hyphens and en style ranges', () => {
    expect(rules('src/a.ts', 'const range = "1-5"; // well-known')).toEqual([]);
  });

  it('flags geolocation use in source but not in docs that forbid it', () => {
    expect(rules('src/a.ts', 'navigator.geolocation.getCurrentPosition(f)')).toContain(
      'no-geolocation',
    );
    expect(rules('CLAUDE.md', 'never use navigator.geolocation')).toEqual([]);
  });

  it('allows the Permissions-Policy value that denies geolocation', () => {
    expect(rules('next.config.ts', "value: 'camera=(self), geolocation=()'")).toEqual([]);
  });

  it('flags mutation of audit_log, sale_items and sales in SQL and in the ORM', () => {
    expect(rules('src/server/a.ts', 'UPDATE audit_log SET action = 1')).toEqual([
      'no-history-mutation',
    ]);
    expect(rules('src/server/a.ts', 'delete from sale_items')).toEqual(['no-history-mutation']);
    expect(rules('src/server/a.ts', 'delete from sales where id = 1')).toEqual([
      'no-history-mutation',
    ]);
    expect(rules('src/server/a.ts', 'db.update(auditLog).set({})')).toEqual([
      'no-history-mutation',
    ]);
    expect(rules('src/server/a.ts', 'db.delete(saleItems)')).toEqual(['no-history-mutation']);
    expect(rules('src/server/a.ts', 'INSERT INTO audit_log (id) VALUES (1)')).toEqual([]);
    expect(rules('src/server/a.ts', 'update sales set voided_at = now()')).toEqual([]);
    expect(rules('scripts/purge-dummy.ts', 'delete from sales')).toEqual([]);
  });

  it('keeps the removed order, price and promotion features out of src', () => {
    expect(rules('src/server/a.ts', 'applyPromotion(cart)')).toEqual(['no-order-features']);
    expect(rules('docs/SPEC.md', 'jangan membangun fitur promo, diskon, harga')).toEqual([]);
  });

  it('allows a price on a sale line only where the history import and its readers are (D180)', () => {
    const line = 'const unitPriceIdr = 1';
    expect(rules('src/server/a.ts', line)).toEqual(['no-sale-price']);
    // nothing a person sends may name a price
    expect(rules('src/lib/api-schemas-work.ts', line)).toEqual(['no-sale-price']);
    expect(rules('src/app/api/v1/sales/route.ts', line)).toEqual(['no-sale-price']);
    expect(rules('src/server/services/history-import.ts', line)).toEqual([]);
    // the exempt files are still held to the rest of the list
    expect(rules('src/server/services/sales.ts', 'applyDiscount(cart)')).toEqual([
      'no-order-features',
    ]);
  });

  it('keeps the browser select and date inputs out of the screens (D108)', () => {
    expect(rules('src/components/x.tsx', '<select value={a}>')).toEqual(['no-native-select']);
    expect(rules('src/components/x.tsx', '<input type="date" />')).toEqual([
      'no-native-date-input',
    ]);
    expect(rules('src/components/x.tsx', '<input type="month" />')).toEqual([
      'no-native-date-input',
    ]);
    // the controls that replace them, and text that merely mentions them, are fine
    expect(rules('src/components/x.tsx', '<Dropdown value={a} />')).toEqual([]);
    expect(rules('src/components/x.tsx', '<DateField value={a} />')).toEqual([]);
    expect(rules('docs/DECISIONS.md', 'ganti <select> dan type="date"')).toEqual([]);
  });

  it('flags third party hosts', () => {
    expect(rules('src/a.css', "@import url('https://fonts.googleapis.com/css2');")).toEqual([
      'no-external-saas',
    ]);
  });

  it('confines Intl and toLocale formatting to src/lib/format.ts', () => {
    expect(rules('src/app/x.tsx', 'n.toLocaleString("id-ID")')).toEqual(['no-adhoc-locale-format']);
    expect(rules('src/app/x.tsx', 'd.toLocaleDateString()')).toEqual(['no-adhoc-locale-format']);
    expect(rules('src/components/x.tsx', "new Intl.NumberFormat('id-ID')")).toEqual([
      'no-adhoc-locale-format',
    ]);
    expect(rules('src/domain/x.ts', "new Intl.DateTimeFormat('id-ID')")).toEqual([
      'no-adhoc-locale-format',
    ]);
    expect(rules('src/lib/format.ts', "new Intl.NumberFormat('id-ID')")).toEqual([]);
    // tests are allowed to use Intl as an independent reference
    expect(rules('tests/unit/dates.test.ts', "new Intl.DateTimeFormat('en-CA')")).toEqual([]);
  });

  it('flags dangerouslySetInnerHTML in source', () => {
    expect(rules('src/a.tsx', '<div dangerouslySetInnerHTML={{ __html: x }} />')).toEqual([
      'no-dangerous-html',
    ]);
  });

  it('reports the line number', () => {
    const [v] = findViolations('src/a.ts', 'ok\nok\nnavigator.geolocation');
    expect(v?.line).toBe(3);
  });
});

describe('browser dialogs', () => {
  it('flags window.confirm, alert and prompt but not the app confirm function', () => {
    const ids = (text: string) => rules('src/x.tsx', text);
    expect(ids('if (window.confirm("x")) go();')).toContain('no-browser-dialogs');
    expect(ids('alert("hi");')).toContain('no-browser-dialogs');
    expect(ids('const name = prompt("name");')).toContain('no-browser-dialogs');
    expect(ids('globalThis.confirm("x")')).toContain('no-browser-dialogs');
    expect(ids('const ok = await confirm({ title: "x" });')).toEqual([]);
    expect(ids('toast({ title: "alerts are fine as a word" });')).toEqual([]);
  });
});

describe('the DA term (D150)', () => {
  it('flags Beauty Advisor and its relatives in source', () => {
    expect(rules('src/lib/i18n/id.ts', "role: 'Beauty Advisor'")).toContain('no-beauty-advisor');
    expect(rules('src/lib/i18n/id.ts', "role: 'Brand Ambassador'")).toContain('no-beauty-advisor');
    expect(rules('src/lib/i18n/id.ts', "role: 'Dermo Advisor'")).toContain('no-beauty-advisor');
    expect(rules('src/lib/i18n/id.ts', "role: 'Derma Advisor'")).toEqual([]);
  });

  it('flags the word BA inside text a person reads', () => {
    expect(rules('src/lib/i18n/id-dash.ts', "empty: 'Tidak ada BA yang cocok.',")).toContain(
      'no-standalone-ba',
    );
    expect(rules('src/components/x.tsx', '<p>Pilih BA dulu</p>')).toContain('no-standalone-ba');
    expect(rules('src/components/x.tsx', "header: 'BA',")).toContain('no-standalone-ba');
  });

  it('leaves the internal role code alone', () => {
    expect(rules('src/components/x.tsx', "if (user.role === 'BA') go();")).toEqual([]);
    expect(rules('src/app/ba/page.tsx', "await requireUser(['BA']);")).toEqual([]);
    expect(rules('src/components/x.tsx', "const scope = 'BA_OUTLET';")).toEqual([]);
    expect(rules('src/server/services/a.ts', "const text = 'ada BA di sini';")).toEqual([]);
    expect(rules('src/components/x.tsx', '// the BA sees only their own sales')).toEqual([]);
  });

  it('does not flag DA text', () => {
    expect(rules('src/lib/i18n/id-dash.ts', "empty: 'Tidak ada DA yang cocok.',")).toEqual([]);
  });
});
