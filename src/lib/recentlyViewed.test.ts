import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  RECENTLY_VIEWED_KEY, RECENTLY_VIEWED_MAX,
  parseRecentlyViewed, withVisit, recordVisit,
} from './recentlyViewed';

describe('parseRecentlyViewed', () => {
  it('reads a normal list', () => {
    expect(parseRecentlyViewed('["a","b"]')).toEqual(['a', 'b']);
  });

  it('returns nothing rather than throwing on anything unparseable', () => {
    // The value comes out of the browser, so it can be whatever. JSON.parse
    // throwing here used to take the whole product page down.
    for (const junk of ['', 'not json', '{', '<html>', 'undefined']) {
      expect(() => parseRecentlyViewed(junk)).not.toThrow();
      expect(parseRecentlyViewed(junk)).toEqual([]);
    }
  });

  it('rejects a value that parses but is not an array', () => {
    // '5' parses fine and then `.filter` is not a function — the second way
    // the old code could throw.
    for (const v of ['5', '"a"', '{"a":1}', 'null', 'true']) {
      expect(parseRecentlyViewed(v)).toEqual([]);
    }
  });

  it('drops entries that are not usable ids', () => {
    expect(parseRecentlyViewed('["a",1,null,"","  ","b",{}]')).toEqual(['a', 'b']);
  });

  it('caps the list', () => {
    const many = JSON.stringify(Array.from({ length: 50 }, (_, i) => `p${i}`));
    expect(parseRecentlyViewed(many)).toHaveLength(RECENTLY_VIEWED_MAX);
  });

  it('handles a non-string input', () => {
    expect(parseRecentlyViewed(null)).toEqual([]);
    expect(parseRecentlyViewed(undefined)).toEqual([]);
    expect(parseRecentlyViewed(42)).toEqual([]);
  });
});

describe('withVisit', () => {
  it('moves the current product to the front', () => {
    expect(withVisit(['a', 'b', 'c'], 'c')).toEqual(['c', 'a', 'b']);
  });

  it('does not duplicate it', () => {
    expect(withVisit(['a', 'a', 'b'], 'a')).toEqual(['a', 'b']);
  });

  it('caps the stored history', () => {
    expect(withVisit(['a', 'b', 'c', 'd', 'e', 'f'], 'z')).toHaveLength(RECENTLY_VIEWED_MAX);
  });
});

describe('recordVisit survives a hostile localStorage', () => {
  afterEach(() => vi.unstubAllGlobals());

  const store = (impl: Partial<Storage>) => vi.stubGlobal('localStorage', impl as Storage);

  it('returns the others, most recent first, excluding the current product', () => {
    // A rail on the page you are looking at must not lead with that page.
    const data: Record<string, string> = { [RECENTLY_VIEWED_KEY]: '["b","c","d"]' };
    store({ getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => { data[k] = v; } });
    expect(recordVisit('c')).toEqual(['b', 'd']);
    expect(JSON.parse(data[RECENTLY_VIEWED_KEY])).toEqual(['c', 'b', 'd']);
  });

  it('does not throw when reading THROWS, which is the reported crash', () => {
    // Safari private browsing throws on the property access itself:
    // "SecurityError: Failed to read the 'localStorage' property from 'Window'".
    // Unguarded, this took the product page to the error screen while the home
    // and shop pages loaded fine — they don't write here.
    store({ getItem: () => { throw new DOMException('denied'); }, setItem: () => {} });
    expect(() => recordVisit('a')).not.toThrow();
    expect(recordVisit('a')).toEqual([]);
  });

  it('does not throw when writing throws', () => {
    store({ getItem: () => '["b"]', setItem: () => { throw new DOMException('quota'); } });
    expect(() => recordVisit('a')).not.toThrow();
  });

  it('still shows the rail when it can read but not write', () => {
    // Degrading to "no rail" would be needlessly harsh: the ids are already
    // there and rendering them costs nothing.
    store({ getItem: () => '["b","c"]', setItem: () => { throw new DOMException('quota'); } });
    expect(recordVisit('a')).toEqual(['b', 'c']);
  });

  it('does not throw where localStorage does not exist', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(() => recordVisit('a')).not.toThrow();
    expect(recordVisit('a')).toEqual([]);
  });

  it('does not throw on corrupt stored data', () => {
    store({ getItem: () => 'not json at all', setItem: () => {} });
    expect(recordVisit('a')).toEqual([]);
  });
});

describe('the product page uses the guarded helper', () => {
  const src = readFileSync(new URL('../app/product/[id]/page.tsx', import.meta.url), 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('has no bare localStorage call left on the page', () => {
    // The whole class of bug: one unguarded storage call in an effect takes a
    // client component down to the error screen.
    expect(code).not.toContain('localStorage');
  });

  it('calls recordVisit', () => {
    expect(code).toContain('recordVisit(id)');
  });
});
