/**
 * AnimateIn must fail VISIBLE, and the class that reveals it must be React's.
 *
 * Client, 2026-09-10 (Signal, after changing Top Picks in /admin): *"I can
 * actually click on the missing items but they arent showing"* / *"they show
 * for a sec when refreshing the page"*. The cards were real, laid out and
 * hit-testable at `opacity: 0` — see `scratchpad/verify-picks-visible.js`,
 * which reproduces it.
 *
 * The cause was `el.classList.add('visible')`: a class React does not know it
 * is holding, on an element React also writes `className` to. The home page
 * renders the seeded catalogue, reveals, then swaps in the owner's real Top
 * Picks when /api/products lands; a product that survives at a different index
 * gets a new `delay-N`, React rewrites the whole attribute, and `visible` goes
 * with it. The effect's `[]` deps mean nothing puts it back.
 *
 * There is no DOM test setup in this project (vitest is `environment: 'node'`),
 * so these are static assertions — the same route `blogSeo.test.ts` and
 * `dbFallback.test.ts` take for things only the real page can execute.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';

const read = (...p: string[]) => readFileSync(join(__dirname, '..', ...p), 'utf8');
/** Comments first — this file's own prose, and the component's, name the bug. */
const strip = (s: string) =>
  s.replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

const SRC = strip(read('components', 'AnimateIn.tsx'));
const CSS = read('app', 'globals.css');

describe('AnimateIn', () => {
  it('🔴 never touches classList — React owns className on this element', () => {
    // The whole bug in one line. `classList.add('visible')` survives exactly
    // until React writes className for any other reason, and then the content
    // is invisible for the life of the page while still catching clicks.
    expect(SRC).not.toMatch(/classList/);
    expect(SRC).not.toMatch(/\.className\s*=/);
  });

  it('🔴 renders `visible` from state', () => {
    // Held by React, so a re-render for any other prop re-emits it.
    expect(SRC).toMatch(/useState\(false\)/);
    expect(SRC).toMatch(/\$\{shown \? 'visible' : ''\}/);
  });

  it('reveals through a guarded setter, so the scroll backstop cannot loop', () => {
    // The passive scroll listener calls reveal() on every rAF until it stops
    // itself; without the ref guard each of those is a setState.
    expect(SRC).toMatch(/if \(shownRef\.current\) return;/);
  });

  it('🔴 keeps all three reveal paths', () => {
    // An IntersectionObserver callback is not guaranteed to arrive, so the
    // mount-time geometry check and the scroll backstop are not redundancy —
    // each is the only path in cases the others miss.
    expect(SRC).toMatch(/prefers-reduced-motion/);
    expect(SRC).toMatch(/getBoundingClientRect/);
    expect(SRC).toMatch(/new IntersectionObserver/);
    expect(SRC).toMatch(/addEventListener\('scroll'/);
  });

  it('⚠️ the backstop is geometry, not a timer', () => {
    // A timed unconditional reveal guarantees the content and silently turns
    // the whole scroll animation off — measured at 19 of 19 wrappers revealed
    // while 4 were more than two screens down.
    expect(SRC).not.toMatch(/setTimeout/);
  });

  it('the hidden state really is invisible-but-laid-out', () => {
    // This is why the rules above matter rather than being tidiness: the
    // failure mode of a missing `visible` is not a missing animation, it is
    // full-height content at opacity 0 that still takes clicks.
    const rule = CSS.slice(CSS.indexOf('.animate-in {'), CSS.indexOf('}', CSS.indexOf('.animate-in {')));
    expect(rule).toMatch(/opacity:\s*0/);
    expect(CSS).toMatch(/\.animate-in\.visible\s*\{/);
  });
});
