import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { POSTS_PER_PAGE, clampPage, pageCount, pageHref, pageNumbers, pageSlice } from './blogPaging';

describe('pageCount', () => {
  it('counts whole and partial pages', () => {
    expect(pageCount(0)).toBe(1);
    expect(pageCount(1)).toBe(1);
    expect(pageCount(10)).toBe(1);
    expect(pageCount(11)).toBe(2);
    expect(pageCount(38)).toBe(4); // 39 posts minus the featured hero
    expect(pageCount(40)).toBe(4);
    expect(pageCount(41)).toBe(5);
  });

  it('calls an empty list one page, not zero', () => {
    // clampPage divides the range 1..pageCount. A zero-page range contains no
    // valid page, so every caller would need its own special case.
    expect(pageCount(0)).toBe(1);
    expect(pageCount(-5)).toBe(1);
    expect(pageCount(NaN)).toBe(1);
  });

  it('never divides by zero', () => {
    expect(pageCount(10, 0)).toBe(10);
  });
});

describe('clampPage', () => {
  it('keeps a page that exists', () => {
    expect(clampPage('3', 38)).toBe(3);
    expect(clampPage(1, 38)).toBe(1);
    expect(clampPage(4, 38)).toBe(4);
  });

  it('pulls a page past the end back to the last one', () => {
    // A shared /blog?page=4 link after two posts are unpublished. An empty grid
    // there reads as a broken blog rather than a stale link.
    expect(clampPage('99', 38)).toBe(4);
    expect(clampPage('4', 12)).toBe(2);
  });

  it('treats every kind of junk as page 1', () => {
    // ?page= is in the URL, so the input is whatever anyone types.
    for (const junk of ['', 'abc', '0', '-3', 'null', '{}', '1e999', 'Infinity', '  ']) {
      expect(clampPage(junk, 38), `page=${junk}`).toBe(1);
    }
    expect(clampPage(undefined, 38)).toBe(1);
    expect(clampPage(null, 38)).toBe(1);
  });

  it('takes the first value when a param repeats', () => {
    // ?page=2&page=3 reaches a Next page component as an array.
    expect(clampPage(['2', '3'], 38)).toBe(2);
    expect(clampPage([], 38)).toBe(1);
  });

  it('floors a fractional page rather than slicing at a fraction', () => {
    // pageSlice multiplies by the page number; 2.5 would slice at index 15.
    expect(clampPage('2.9', 38)).toBe(2);
  });

  it('is 1 when there is nothing to page', () => {
    expect(clampPage('5', 0)).toBe(1);
  });
});

describe('pageSlice', () => {
  const items = Array.from({ length: 38 }, (_, i) => i + 1);

  it('cuts pages of the right size with no gaps or repeats', () => {
    const pages = [1, 2, 3, 4].map(p => pageSlice(items, p));
    expect(pages.map(p => p.length)).toEqual([10, 10, 10, 8]);
    expect(pages.flat()).toEqual(items);
  });

  it('starts each page where the last one ended', () => {
    expect(pageSlice(items, 1)[0]).toBe(1);
    expect(pageSlice(items, 2)[0]).toBe(11);
    expect(pageSlice(items, 4)[0]).toBe(31);
  });

  it('clamps rather than returning nothing', () => {
    expect(pageSlice(items, 99)).toEqual(pageSlice(items, 4));
    expect(pageSlice(items, 0)).toEqual(pageSlice(items, 1));
  });

  it('does not mutate the input', () => {
    const copy = [...items];
    pageSlice(items, 2);
    expect(items).toEqual(copy);
  });

  it('handles an empty list', () => {
    expect(pageSlice([], 1)).toEqual([]);
  });
});

describe('pageHref', () => {
  it('leaves page 1 on the bare /blog', () => {
    // /blog and /blog?page=1 serving identical content is the ordinary way a
    // paginated listing ends up competing with itself in search results — and
    // this listing is the site's main internal route to all 39 articles.
    expect(pageHref(1)).toBe('/blog');
    expect(pageHref(0)).toBe('/blog');
  });

  it('gives later pages their own URL', () => {
    expect(pageHref(2)).toBe('/blog?page=2');
    expect(pageHref(4)).toBe('/blog?page=4');
  });
});

describe('pageNumbers', () => {
  it('lists every page while they fit', () => {
    expect(pageNumbers(1, 4)).toEqual([1, 2, 3, 4]);
    expect(pageNumbers(3, 4)).toEqual([1, 2, 3, 4]);
  });

  it('keeps the first and last page once the middle is elided', () => {
    // 0 stands for a gap. The ends stay reachable in one click however long the
    // blog gets.
    const n = pageNumbers(10, 20);
    expect(n[0]).toBe(1);
    expect(n[n.length - 1]).toBe(20);
    expect(n).toContain(10);
    expect(n).toEqual([1, 0, 9, 10, 11, 0, 20]);
  });

  it('never elides a single page', () => {
    // A gap standing for one page costs the same width and can't be clicked.
    // The first version did exactly this: on page 1 of 4 it rendered 1 2 … 4.
    expect(pageNumbers(1, 4)).toEqual([1, 2, 3, 4]);
    // Two pages behind it, so the gap earns its place here.
    expect(pageNumbers(1, 5)).toEqual([1, 2, 0, 5]);
  });

  it('never emits two gaps in a row', () => {
    for (let cur = 1; cur <= 30; cur++) {
      const n = pageNumbers(cur, 30);
      for (let i = 1; i < n.length; i++) {
        expect(n[i] === 0 && n[i - 1] === 0, `page ${cur} has a doubled gap`).toBe(false);
      }
    }
  });

  it('lists the real pages in order, with no repeats', () => {
    for (let cur = 1; cur <= 12; cur++) {
      const real = pageNumbers(cur, 12).filter(n => n !== 0);
      expect(new Set(real).size).toBe(real.length);
      expect([...real].sort((a, b) => a - b)).toEqual(real);
    }
  });

  it('copes with a single page', () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
  });
});

describe('how the index wires it up', () => {
  const src = readFileSync(new URL('../components/BlogIndex.tsx', import.meta.url), 'utf8');
  const page = readFileSync(new URL('../app/blog/page.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('renders the page slice, not the whole list', () => {
    // `rest` is every matching post; `shown` is the ten on this page. Mapping
    // `rest` in either layout is the bug this whole change exists to avoid.
    expect(code).toContain('shown.map');
    expect(code).not.toContain('rest.map');
  });

  it('shows ten at a time', () => {
    expect(POSTS_PER_PAGE).toBe(10);
  });

  it('gives the pager real hrefs', () => {
    // A pager built from <button onClick> is invisible to a crawler, and the
    // 28 articles on pages 2–4 would lose their only internal link from here.
    expect(code).toContain('href={pageHref(');
    expect(code).toContain('blog-pager');
  });

  it('lets a modified click open a page normally', () => {
    for (const key of ['metaKey', 'ctrlKey', 'shiftKey']) expect(code).toContain(key);
  });

  it('self-canonicalises each page', () => {
    // Pointing pages 2–4 back at /blog tells Google they are duplicates, which
    // is how the articles listed only there stop being crawled from here.
    expect(page).toContain('canonical: url');
    expect(page).toContain('pageHref(page)');
  });

  it('discounts the featured post from the count on both sides', () => {
    // It is the hero above the grid on every page, not one of the ten cards.
    // Counting it would put an eleventh slot on page 1 and leave the last page
    // one short of what the pager promises.
    expect(page).toContain('posts.length - 1');
    expect(code).toContain('clampPage(page, rest.length)');
  });

  it('styles every class the pager uses', () => {
    for (const cls of ['.blog-pager', '.blog-pager-btn', '.blog-pager-gap']) {
      expect(css, `${cls} has no rule`).toContain(`${cls} `);
    }
    // Links have no `disabled` attribute, and dropping the href would take the
    // crawlable URL with it.
    expect(css).toContain("aria-disabled='true'");
  });

  it('marks the current page for assistive tech', () => {
    expect(code).toContain("aria-current={n === current ? 'page' : undefined}");
    expect(code).toContain('aria-label="Article pages"');
  });
});
