import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { STORE_RATING_SOURCE, storeRatingFrom, storeRatingLabel } from './storeRating';

const src = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('cart rating line', () => {
  it('computes from the rows, one decimal', () => {
    const r = storeRatingFrom({ reviews: [{ rating: 5 }, { rating: 5 }, { rating: 4 }] })!;
    expect(r).toEqual({ count: 3, average: 4.7 });
    expect(storeRatingLabel(r)).toBe('4.7 from 3 reviews');
    expect(storeRatingLabel({ count: 2, average: 5 })).toBe('5.0 from 2 reviews');
    expect(storeRatingLabel({ count: 1, average: 4 })).toBe('4.0 from 1 review');
  });

  it('shows nothing for zero reviews or a failed payload', () => {
    expect(storeRatingFrom({ reviews: [] })).toBeNull();
    expect(storeRatingFrom(null)).toBeNull();
    expect(storeRatingFrom({ error: 'x' })).toBeNull();
  });

  it('reads the endpoint /reviews reads', () => {
    expect(src('app/reviews/page.tsx')).toContain(`fetch('${STORE_RATING_SOURCE}')`);
    expect(noComments(src('components/CartRating.tsx'))).toContain('fetchWithTimeout(STORE_RATING_SOURCE)');
  });

  it('hard-codes no figures and links to /reviews', () => {
    const c = noComments(src('components/CartRating.tsx'));
    expect(c).toContain('href="/reviews"');
    // No literal rating ("4.9") or count beside "review" in the rendered code.
    expect(c).not.toMatch(/\d\.\d\s*from|\d+\s+(verified\s+)?reviews?/);
    expect(noComments(src('lib/storeRating.ts'))).not.toMatch(/verified/i);
    // The ONLY way a figure reaches state is the fetched payload. A literal
    // `setRating({ count: 136, average: 4.9 })` passed every check above.
    const sets = c.match(/setRating\([^;]*\)/g) ?? [];
    expect(sets).toEqual(['setRating(storeRatingFrom(d))']);
    expect(c).toMatch(/useState<ReviewAggregate \| null>\(null\)/);
  });

  it('is rendered in the cart step', () => {
    const cart = noComments(src('app/cart/page.tsx'));
    expect(cart).toMatch(/step === 'cart' && <CartRating \/>/);
  });
});
