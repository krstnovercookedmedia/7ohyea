import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { BLOG_VIEWS, BLOG_VIEW_KEY, parseBlogView, readBlogView, writeBlogView } from './blogView';

describe('parseBlogView', () => {
  it('accepts every value the toggle can produce', () => {
    for (const v of BLOG_VIEWS) expect(parseBlogView(v.value)).toBe(v.value);
  });

  it('returns null for an absent preference rather than a default', () => {
    // The component depends on this: a null means "never chose", so it can skip
    // the setState and avoid a needless re-render on every first paint.
    expect(parseBlogView(null)).toBeNull();
    expect(parseBlogView(undefined)).toBeNull();
    expect(parseBlogView('')).toBeNull();
  });

  it('rejects a value that is not a view we render', () => {
    // localStorage is reader-writable. A stale key from an older build, or a
    // hand-edited one, must not reach the className.
    expect(parseBlogView('grid')).toBeNull();
    expect(parseBlogView('TILES')).toBeNull();
    expect(parseBlogView('__proto__')).toBeNull();
    expect(parseBlogView('{"a":1}')).toBeNull();
  });

  it('tolerates surrounding whitespace', () => {
    expect(parseBlogView(' list ')).toBe('list');
  });
});

describe('readBlogView / writeBlogView', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const fakeStorage = (impl: Partial<Storage>) => vi.stubGlobal('localStorage', impl as Storage);

  it('round-trips a choice', () => {
    const store: Record<string, string> = {};
    fakeStorage({
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => { store[k] = v; },
    });
    writeBlogView('list');
    expect(store[BLOG_VIEW_KEY]).toBe('list');
    expect(readBlogView()).toBe('list');
  });

  it('returns null when nothing was stored', () => {
    fakeStorage({ getItem: () => null, setItem: () => {} });
    expect(readBlogView()).toBeNull();
  });

  it('survives a browser that throws on read', () => {
    // Blocking site data makes getItem itself throw, not just return null. This
    // used to be the classic way a "harmless" preference took down a page.
    fakeStorage({
      getItem: () => { throw new DOMException('denied'); },
      setItem: () => {},
    });
    expect(() => readBlogView()).not.toThrow();
    expect(readBlogView()).toBeNull();
  });

  it('survives a browser that throws on write', () => {
    fakeStorage({
      getItem: () => null,
      setItem: () => { throw new DOMException('quota'); },
    });
    expect(() => writeBlogView('tiles')).not.toThrow();
  });

  it('does not throw where there is no localStorage at all', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(readBlogView()).toBeNull();
    expect(() => writeBlogView('list')).not.toThrow();
  });
});

describe('the index renders both views', () => {
  const src = readFileSync(new URL('../components/BlogIndex.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  // Comments stripped before any "must not contain" check, so prose explaining
  // why a thing is forbidden isn't mistaken for the thing. Same reason
  // cron.test.ts does it — a comment describing the old bug read as the bug.
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('has a branch for each view', () => {
    expect(src).toContain('blog-list');
    expect(src).toContain('grid-blog-posts');
  });

  it('gives every layout class a rule', () => {
    // A className with no stylesheet behind it renders as an unstyled stack of
    // divs, which looks like the feature half-shipped.
    for (const cls of ['.blog-list', '.blog-list-row', '.blog-list-thumb', '.blog-list-body', '.blog-list-title', '.blog-list-excerpt']) {
      expect(css, `${cls} has no rule`).toContain(`${cls} `);
    }
  });

  it('gives the text column an explicit zero minimum', () => {
    // A bare 1fr resolves to min-content and overflows the card's `overflow:
    // hidden`, clipping long titles with nothing to scroll. Documented in
    // CLAUDE.md as the trap the mobile grid and admin tables both hit.
    const row = css.slice(css.indexOf('.blog-list-row'));
    expect(row.slice(0, 400)).toContain('minmax(0, 1fr)');
  });

  it('labels the toggle for assistive tech', () => {
    expect(src).toContain('aria-pressed');
    expect(src).toContain('aria-label="Article layout"');
  });

  it('does not read localStorage during render', () => {
    // Doing so returns a different layout on the client than the server sent,
    // which React 19 reports as a hydration error. The read belongs in an
    // effect, and readBlogView is the only door to it.
    expect(code).not.toContain('localStorage');
  });
});
