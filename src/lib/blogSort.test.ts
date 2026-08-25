import { describe, it, expect } from 'vitest';
import { postTime, readMinutes, sortPosts, BLOG_SORTS } from './blogSort';

const post = (title: string, date: string, read = '5 min') => ({ title, date, read });

describe('postTime', () => {
  it('reads the labels the site actually uses', () => {
    expect(postTime('May 2026')).toBe(Date.UTC(2026, 4, 1));
    expect(postTime('Apr 2026')).toBe(Date.UTC(2026, 3, 1));
  });

  it('crosses a year boundary correctly', () => {
    // The whole reason this function exists: as text, "Apr 2026" sorts BEFORE
    // "Dec 2025", so a January post would appear older than the December one
    // before it.
    expect(postTime('Apr 2026')).toBeGreaterThan(postTime('Dec 2025'));
    expect(postTime('Jan 2026')).toBeGreaterThan(postTime('Dec 2025'));
  });

  it('accepts the other shapes an imported post might carry', () => {
    expect(postTime('2026-05-12')).toBe(Date.UTC(2026, 4, 12));
    expect(postTime('2026-05')).toBe(Date.UTC(2026, 4, 1));
    expect(postTime('12 May 2026')).toBe(Date.UTC(2026, 4, 12));
    expect(postTime('May 12, 2026')).toBe(Date.UTC(2026, 4, 12));
    expect(postTime('September 2026')).toBe(Date.UTC(2026, 8, 1));
    expect(postTime('  may 2026 ')).toBe(Date.UTC(2026, 4, 1));
  });

  it('keeps day precision so two posts in one month still order', () => {
    expect(postTime('20 May 2026')).toBeGreaterThan(postTime('3 May 2026'));
  });

  it('returns NaN rather than guessing', () => {
    for (const bad of ['', null, undefined, 'soon', 'Smarch 2026', '2026']) {
      expect(postTime(bad as string), String(bad)).toBeNaN();
    }
  });
});

describe('readMinutes', () => {
  it('takes the number, not the first character', () => {
    // As text "10 min" sorts before "4 min".
    expect(readMinutes('10 min')).toBe(10);
    expect(readMinutes('4 min')).toBe(4);
    expect(readMinutes('10 min')).toBeGreaterThan(readMinutes('4 min'));
  });

  it('returns NaN for an unreadable label', () => {
    expect(readMinutes('a quick read')).toBeNaN();
    expect(readMinutes('')).toBeNaN();
  });
});

describe('sortPosts', () => {
  const posts = [
    post('Banana', 'Mar 2026', '3 min'),
    post('Apple',  'Dec 2025', '10 min'),
    post('Cherry', 'Jan 2026', '4 min'),
  ];

  it('leaves the curated order alone for "featured"', () => {
    // The default. Adding a sort control must not silently rearrange a page the
    // owner ordered by hand in the admin.
    expect(sortPosts(posts, 'featured')).toBe(posts);
  });

  it('never mutates the input', () => {
    const before = posts.map(p => p.title);
    sortPosts(posts, 'newest');
    expect(posts.map(p => p.title)).toEqual(before);
  });

  it('sorts newest and oldest across a year boundary', () => {
    expect(sortPosts(posts, 'newest').map(p => p.title)).toEqual(['Banana', 'Cherry', 'Apple']);
    expect(sortPosts(posts, 'oldest').map(p => p.title)).toEqual(['Apple', 'Cherry', 'Banana']);
  });

  it('sorts by reading time numerically', () => {
    expect(sortPosts(posts, 'quickest').map(p => p.read)).toEqual(['3 min', '4 min', '10 min']);
  });

  it('sorts A–Z', () => {
    expect(sortPosts(posts, 'az').map(p => p.title)).toEqual(['Apple', 'Banana', 'Cherry']);
  });

  it('pushes unreadable dates to the END in both directions', () => {
    // Treating NaN as 0 would date the post to 1970: top of "oldest", bottom of
    // "newest". Either way it looks like the page is broken rather than the
    // label being wrong.
    const withBad = [...posts, post('Zebra', 'coming soon')];
    expect(sortPosts(withBad, 'newest').at(-1)!.title).toBe('Zebra');
    expect(sortPosts(withBad, 'oldest').at(-1)!.title).toBe('Zebra');
  });

  it('offers Featured first, so the default is the curated order', () => {
    expect(BLOG_SORTS[0].value).toBe('featured');
  });
});
