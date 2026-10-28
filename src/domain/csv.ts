export type CsvDelimiter = ',' | ';' | '\t';

/**
 * Minimal RFC 4180 CSV parser: quoted fields, doubled quotes, delimiters and line breaks inside
 * quotes, CRLF or LF, optional BOM. Blank lines are skipped. Throws on an unterminated quote.
 * The delimiter is a comma unless told otherwise (Indonesian spreadsheets often export semicolons).
 */
export function parseCsv(input: string, delimiter: CsvDelimiter = ','): string[][] {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let sawAny = false;

  const endField = () => {
    row.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    if (row.length > 1 || row[0] !== '') rows.push(row);
    row = [];
    sawAny = false;
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && field === '') {
      quoted = true;
      sawAny = true;
    } else if (ch === delimiter) {
      endField();
      sawAny = true;
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else {
      field += ch;
      sawAny = true;
    }
  }
  if (quoted) throw new RangeError('CSV has an unterminated quoted field');
  if (sawAny || field !== '' || row.length > 0) endRow();
  return rows;
}

/** Guesses the delimiter from the first line: whichever of comma, semicolon and tab is most common. */
export function detectDelimiter(input: string): CsvDelimiter {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const first = text.split(/\r?\n/, 1)[0] ?? '';
  const counts: Record<CsvDelimiter, number> = { ',': 0, ';': 0, '\t': 0 };
  let quoted = false;
  for (const ch of first) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === ',' || ch === ';' || ch === '\t')) counts[ch]++;
  }
  if (counts[';'] > counts[','] && counts[';'] >= counts['\t']) return ';';
  if (counts['\t'] > counts[',']) return '\t';
  return ',';
}

/** CSV text with a header row; cells containing a comma, quote or line break are quoted. */
export function toCsvText(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
): string {
  const cell = (text: string) => (/[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);
  return [headers, ...rows].map((row) => row.map(cell).join(',')).join('\n');
}
