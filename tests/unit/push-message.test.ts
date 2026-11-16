import { describe, expect, it } from 'vitest';
import { parsePushData, safeTarget } from '@/lib/push-message';

const ORIGIN = 'https://tractivity.example';

describe('parsePushData', () => {
  it('reads a complete message', () => {
    expect(
      parsePushData({ title: 'A', body: 'B', url: '/ba/mulai', tag: 'shift-reminder' }),
    ).toEqual({ title: 'A', body: 'B', url: '/ba/mulai', tag: 'shift-reminder' });
  });

  it('falls back to the app name and the home page for anything unreadable', () => {
    for (const raw of [null, undefined, 'text', 42, [], {}]) {
      const data = parsePushData(raw);
      expect(data.title).toBe('Tractivity');
      expect(data.url).toBe('/');
    }
  });

  it('ignores fields of the wrong type and cuts very long text', () => {
    const data = parsePushData({ title: 7, body: 'x'.repeat(1000), url: { a: 1 } });
    expect(data.title).toBe('Tractivity');
    expect(data.body).toHaveLength(300);
    expect(data.url).toBe('/');
  });
});

describe('safeTarget', () => {
  it('keeps a page of this app', () => {
    expect(safeTarget('/dasbor/perhatian', ORIGIN)).toBe(`${ORIGIN}/dasbor/perhatian`);
    expect(safeTarget(`${ORIGIN}/ba`, ORIGIN)).toBe(`${ORIGIN}/ba`);
  });

  it('sends any other address to the home page', () => {
    expect(safeTarget('https://evil.example/phish', ORIGIN)).toBe(`${ORIGIN}/`);
    expect(safeTarget('//evil.example/x', ORIGIN)).toBe(`${ORIGIN}/`);
    expect(safeTarget('javascript:alert(1)', ORIGIN)).toBe(`${ORIGIN}/`);
    expect(safeTarget('http://tractivity.example/x', ORIGIN)).toBe(`${ORIGIN}/`);
  });
});
