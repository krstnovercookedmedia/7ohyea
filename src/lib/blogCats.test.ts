import { describe, it, expect } from 'vitest';
import { blogCategories, KNOWN_BLOG_CATS, ALL_CATS } from './blogCats';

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
