import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { blogCategories, categoriesAreUseful, KNOWN_BLOG_CATS, ALL_CATS } from './blogCats';

const post = (cat?: string | null) => ({ cat });

describe('blogCategories', () => {
  it('always starts with All', () => {
    expect(blogCategories([])).toEqual([ALL_CATS]);
    expect(blogCategories([post('Science')])[0]).toBe(ALL_CATS);
  });

  it('keeps the shipped categories in their familiar order, not alphabetical', () => {
    // Reversed on the way in; the row should not reshuffle for the reader.
    const posts = [...KNOWN_BLOG_CATS].reverse().map(post);
    expect(blogCategories(posts)).toEqual([ALL_CATS, ...KNOWN_BLOG_CATS]);
  });

  it('omits a shipped category that no post uses', () => {
    expect(blogCategories([post('Science'), post('Practical')]))
      .toEqual([ALL_CATS, 'Science', 'Practical']);
  });

  it('gives a chip to a category the admin invented', () => {
    // This is the bug it exists for: the new-article form defaults to
    // "General", which was not in the hardcoded list, so a post created with
    // the defaults could be seen under All and never filtered to.
    expect(blogCategories([post('General')])).toEqual([ALL_CATS, 'General']);
  });

  it('puts invented categories after the shipped ones, in post order', () => {
    const posts = [post('Shipping'), post('Science'), post('General')];
    expect(blogCategories(posts)).toEqual([ALL_CATS, 'Science', 'Shipping', 'General']);
  });

  it('does not repeat a category shared by several posts', () => {
    const posts = [post('General'), post('General'), post('Science'), post('Science')];
    expect(blogCategories(posts)).toEqual([ALL_CATS, 'Science', 'General']);
  });

  it('ignores a post with no usable category rather than making a blank chip', () => {
    // cat is nullable in the database and the admin field can be cleared.
    const posts = [post(undefined), post(null), post(''), post('   '), post('Science')];
    expect(blogCategories(posts)).toEqual([ALL_CATS, 'Science']);
  });

  it('trims, so a stray space cannot split one category into two chips', () => {
    expect(blogCategories([post('General'), post(' General ')])).toEqual([ALL_CATS, 'General']);
  });

  it('covers every category the six built-in posts use', () => {
    // If a built-in post's category ever drifts out of KNOWN_BLOG_CATS it still
    // gets a chip, but it lands in the appended group and the row order changes
    // silently. This catches that.
    const builtIn = ['Science', 'Responsible use', 'Transparency', 'Wellness', 'Practical'];
    for (const c of builtIn) {
      expect(KNOWN_BLOG_CATS as readonly string[], c).toContain(c);
    }
  });
});

describe('categoriesAreUseful', () => {
  it('is false while every post shares one category', () => {
    // The state the blog is in today: all 39 imported Wix articles came in as
    // "General", the admin form's default. That row was two chips selecting the
    // same 38 posts, and a badge on every card that told the reader nothing.
    expect(categoriesAreUseful(Array.from({ length: 39 }, () => post('General')))).toBe(false);
    expect(categoriesAreUseful([post('Science')])).toBe(false);
  });

  it('is false when nothing is categorised at all', () => {
    expect(categoriesAreUseful([])).toBe(false);
    expect(categoriesAreUseful([post(null), post(undefined), post(''), post('  ')])).toBe(false);
  });

  it('turns back on as soon as one post gets a different category', () => {
    // This is the whole design: nothing to switch on later. Setting a category
    // in /admin brings the chips and the badges back by itself.
    const imported = Array.from({ length: 39 }, () => post('General'));
    expect(categoriesAreUseful([...imported, post('Science')])).toBe(true);
  });

  it('does not count a blank as a second category', () => {
    // Otherwise clearing one post's category would light up a filter row whose
    // only two options are "All" and "General".
    expect(categoriesAreUseful([post('General'), post(''), post(null)])).toBe(false);
  });

  it('ignores whitespace, like the chips do', () => {
    // A stray space must not split one category in two and switch the row on.
    expect(categoriesAreUseful([post('General'), post(' General ')])).toBe(false);
  });
});

describe('where the category badges are drawn', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

  it('gates every badge on the index', () => {
    // Three of them — the featured card, the tiles and the list rows. Missing
    // one leaves a lone "General" chip on a page that hides it everywhere else.
    const src = read('../components/BlogIndex.tsx');
    const badges = src.match(/<span className="tag tag-lab"/g) ?? [];
    const gated = src.match(/\{showCats && <span className="tag tag-lab"/g) ?? [];
    expect(badges.length).toBeGreaterThan(0);
    expect(gated.length).toBe(badges.length);
  });

  it('gates both badges on the article page', () => {
    const src = read('../app/blog/[slug]/page.tsx');
    const badges = src.match(/<span className="tag tag-lab"/g) ?? [];
    const gated = src.match(/\{showCats && <span className="tag tag-lab"/g) ?? [];
    expect(badges.length).toBe(2);
    expect(gated.length).toBe(badges.length);
  });

  it('judges the article page against the whole blog, not the three neighbours', () => {
    // categoriesAreUseful(more) would hide a badge the index is showing
    // whenever the three "Keep reading" cards happened to match.
    expect(read('../app/blog/[slug]/page.tsx')).toContain('categoriesAreUseful(all)');
  });

  it('keeps the chip row wrapper so the controls stay right-aligned', () => {
    // The row is space-between; dropping the first child pulls the count, the
    // layout toggle and the sort control over to the left.
    expect(read('../components/BlogIndex.tsx')).toContain('{showCats && cats.map(');
  });

  it('does not leave an empty meta row on a phone', () => {
    // The mobile rule hides the date/read-time in favour of the tag. With the
    // tag gone that emptied the row while it kept its own margin.
    expect(read('../app/globals.css')).toContain('.blog-list-meta:has(.tag) .mono');
  });
});
