/**
 * Reads a request body but stops as soon as it passes `maxBytes`, so a client cannot make the
 * server hold gigabytes in memory before the size is checked. Returns null when the limit was hit.
 */
export async function readBounded(request: Request, maxBytes: number): Promise<Uint8Array | null> {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > maxBytes) return null;
  if (!request.body) return new Uint8Array(0);

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return bytes;
}

const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Names of fields the client sent that the schema did not keep (mass assignment attempts such as
 * "role" or "passwordHash" on a form that has no such field). Walks objects and arrays together
 * with the parsed result; a schema that stores free form keys (a record) keeps them all and so
 * reports nothing.
 */
export function unknownKeys(sent: unknown, kept: unknown, path = ''): string[] {
  if (Array.isArray(sent)) {
    if (!Array.isArray(kept)) return [];
    return sent.flatMap((item, index) => unknownKeys(item, kept[index], `${path}[${index}]`));
  }
  if (!isPlain(sent) || !isPlain(kept)) return [];
  const found: string[] = [];
  for (const [key, value] of Object.entries(sent)) {
    const here = path ? `${path}.${key}` : key;
    if (!(key in kept)) found.push(here);
    else found.push(...unknownKeys(value, kept[key], here));
  }
  return found;
}

/**
 * A file name safe to store and show: no folders, no control or direction-changing characters, no
 * leading dots, at most 120 characters. The name is only a label; the type comes from the bytes.
 */
export function safeFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? '';
  const cleaned = base
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what is removed
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[<>"|?*]/g, '')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 120);
  return cleaned || 'unggahan';
}

/**
 * True when any text in the value (a string, or a key or value inside an object or array) holds the
 * NUL character. PostgreSQL cannot store it and answers with an error, which would surface as a 500
 * on a route anyone can call (found by Schemathesis on the sign in form). It is refused up front, for
 * every route, as an invalid input.
 */
export function containsNul(value: unknown): boolean {
  if (typeof value === 'string') return value.includes(String.fromCharCode(0));
  if (Array.isArray(value)) return value.some(containsNul);
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).some(([key, item]) => containsNul(key) || containsNul(item));
  }
  return false;
}
