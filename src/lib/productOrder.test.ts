import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { inStoredOrder, reorderedIds, reorderVisible, canMove } from './productOrder';

const ROUTE = readFileSync(
  join(__dirname, '..', 'app', 'api', 'admin', 'products', 'route.ts'), 'utf8');
const PANEL = readFileSync(join(__dirname, '..', 'app', 'admin', 'page.tsx'), 'utf8');
/** Comments first — this file's prose describes the bugs it is guarding against. */
const strip = (s: string) =>
  s.replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
const routeCode = strip(ROUTE);
const panelCode = strip(PANEL);

const p = (id: string, sort_order: number) => ({ id, sort_order });

describe('stored order', () => {
  it('sorts by sort_order', () => {
    expect(inStoredOrder([p('c', 2), p('a', 0), p('b', 1)]).map(x => x.id)).toEqual(['a', 'b', 'c']);
  });

  it('🔴 resolves ties the same way whatever order they arrive in', () => {
    // THE case that matters: nothing could set sort_order, so every product in
    // the live catalogue sits on 0 — and `.order('sort_order')` over an all-
    // equal column lets Postgres hand them back in a different order on each
    // fetch. A stable sort preserves that arbitrariness rather than removing
    // it, so the list would reshuffle on reload and an arrow would move a
    // different product than the one under the cursor.
    const all = [p('a', 0), p('b', 0), p('c', 0), p('d', 0)];
    const expected = ['a', 'b', 'c', 'd'];
    expect(inStoredOrder(all).map(x => x.id)).toEqual(expected);
    expect(inStoredOrder([...all].reverse()).map(x => x.id)).toEqual(expected);
    expect(inStoredOrder([p('c', 0), p('a', 0), p('d', 0), p('b', 0)]).map(x => x.id)).toEqual(expected);
  });

  it('does not mutate the array it is given', () => {
    // It is handed React state. Sorting in place would mutate `products`
    // without a setState — the list would be right after the next unrelated
    // render and wrong until then.
    const all = [p('c', 2), p('a', 0)];
    inStoredOrder(all);
    expect(all.map(x => x.id)).toEqual(['c', 'a']);
  });
});

describe('moving a product', () => {
  const all = [p('a', 0), p('b', 1), p('c', 2), p('d', 3)];
  const every = ['a', 'b', 'c', 'd'];

  it('swaps with the row above', () => {
    expect(reorderedIds(all, every, 'c', -1)).toEqual(['a', 'c', 'b', 'd']);
  });

  it('swaps with the row below', () => {
    expect(reorderedIds(all, every, 'b', 1)).toEqual(['a', 'c', 'b', 'd']);
  });

  it('refuses to move past either end', () => {
    expect(reorderedIds(all, every, 'a', -1)).toBeNull();
    expect(reorderedIds(all, every, 'd', 1)).toBeNull();
    expect(canMove(all, every, 'a', -1)).toBe(false);
    expect(canMove(all, every, 'a', 1)).toBe(true);
  });

  it('refuses a product that is not on screen', () => {
    expect(reorderedIds(all, ['a', 'b'], 'd', -1)).toBeNull();
  });

  it('🔴 swaps with the VISIBLE neighbour, not the globally adjacent row', () => {
    // The case the feature was asked for: filtered to 15 mg, the owner moves a
    // product up expecting it to pass the one above it ON SCREEN. Swapping
    // against a hidden row instead looks exactly like the button doing nothing
    // — which is the complaint being fixed.
    // Visible: a, d. Moving d up must put it above a, jumping the hidden b, c.
    expect(reorderedIds(all, ['a', 'd'], 'd', -1)).toEqual(['d', 'b', 'c', 'a']);
  });

  it('🔴 returns EVERY product, not just the visible ones', () => {
    // sort_order is global. Renumbering only the filtered rows 0..n would drag
    // all of them to the front of /shop and silently reorder the catalogue
    // behind a filter the owner took for a view.
    const out = reorderedIds(all, ['b', 'c'], 'c', -1);
    expect(out).toHaveLength(all.length);
    expect([...(out as string[])].sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('is reversible', () => {
    const up = reorderedIds(all, every, 'c', -1) as string[];
    const moved = up.map((id, i) => p(id, i));
    expect(reorderedIds(moved, up, 'c', 1)).toEqual(every);
  });

  it('works from the all-zero state the live catalogue is in', () => {
    const flat = [p('a', 0), p('b', 0), p('c', 0)];
    expect(reorderedIds(flat, ['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b']);
  });
});

describe('dragging to a position', () => {
  const all = [p('a', 0), p('b', 1), p('c', 2), p('d', 3)];
  const every = ['a', 'b', 'c', 'd'];

  it('moves a row down to an arbitrary position', () => {
    expect(reorderVisible(all, every, 'a', 2)).toEqual(['b', 'c', 'a', 'd']);
  });

  it('moves a row up to an arbitrary position', () => {
    expect(reorderVisible(all, every, 'd', 0)).toEqual(['d', 'a', 'b', 'c']);
  });

  it('refuses a move that changes nothing', () => {
    expect(reorderVisible(all, every, 'b', 1)).toBeNull();
  });

  it('refuses an out-of-range target', () => {
    expect(reorderVisible(all, every, 'a', -1)).toBeNull();
    expect(reorderVisible(all, every, 'a', 4)).toBeNull();
  });

  it('refuses an id that is not on screen', () => {
    expect(reorderVisible(all, ['a', 'b'], 'd', 0)).toBeNull();
  });

  it('🔴 leaves hidden products in exactly the slots they occupied', () => {
    // THE property. Filtered to a and d, with b and c hidden between them:
    // dragging d to the top must not disturb b or c. Renumbering only the
    // visible rows 0..n would put a and d at the front of the shop and shove
    // every hidden product behind them — reordering the whole catalogue behind
    // a filter the owner took for a view of it.
    const out = reorderVisible(all, ['a', 'd'], 'd', 0) as string[];
    expect(out).toEqual(['d', 'b', 'c', 'a']);
    expect(out[1], 'hidden b moved').toBe('b');
    expect(out[2], 'hidden c moved').toBe('c');
  });

  it('returns every product, never just the visible ones', () => {
    const out = reorderVisible(all, ['b', 'd'], 'd', 0) as string[];
    expect(out).toHaveLength(4);
    expect([...out].sort()).toEqual(every);
  });

  it('agrees with the arrows, because they are the same operation', () => {
    // The arrow is a one-step drag. If these ever diverged, the same visible
    // move would produce two different shop orders depending on which control
    // was used.
    for (const id of every) {
      for (const dir of [-1, 1] as const) {
        const shown = ['a', 'b', 'c', 'd'];
        const at = shown.indexOf(id);
        expect(reorderedIds(all, shown, id, dir)).toEqual(reorderVisible(all, shown, id, at + dir));
      }
    }
  });

  it('works from the all-zero state', () => {
    const flat = [p('a', 0), p('b', 0), p('c', 0)];
    expect(reorderVisible(flat, ['a', 'b', 'c'], 'a', 2)).toEqual(['b', 'c', 'a']);
  });
});

describe('drag and drop in the panel', () => {
  const drag = panelCode.slice(
    panelCode.indexOf('const endDrag = ()'),
    panelCode.indexOf('const set = ('));

  it('🔴 converts a gap to an index, because they are not the same number', () => {
    // Removing the dragged row shifts everything below it up one, so a gap
    // below the row's own position is one lower once the splice has happened.
    // `gap` alone is an off-by-one that only appears when dragging downwards —
    // the row lands one place short of where the line was drawn.
    expect(drag).toMatch(/gap > from \? gap - 1 : gap/);
    expect(panelCode).toMatch(/dropAt\(id, gapToIndex\(gap, shownIds\.indexOf\(id\)\), shownIds\)/);
  });

  it('🔴 draws no indicator where a drop would change nothing', () => {
    // The two gaps either side of the row's own position. A line drawn there
    // reads as a drop target and then does nothing when released.
    expect(drag).toMatch(/gap === from \|\| gap === from \+ 1 \? null : gap/);
  });

  it('🔴 the row is draggable only once the grip is pressed', () => {
    // The row carries Edit, Delete and an end-sale button. Always-draggable
    // turns a click that slid two pixels into a reorder of the shop.
    expect(panelCode).toMatch(/draggable=\{armed === p\.id && !moving\}/);
    expect(panelCode).toMatch(/onMouseDown=\{\(\) => !moving && setArmed\(p\.id\)\}/);
  });

  it('calls preventDefault on dragover, or nothing is droppable', () => {
    // Without it the browser refuses the drop and the drag snaps back — which
    // reads as the feature not working rather than as a missing call.
    expect(drag).toMatch(/e\.preventDefault\(\)/);
    expect(drag).toMatch(/dropEffect = 'move'/);
  });

  it('clears its state however the drag ends', () => {
    // Escape, or a release outside the list, fires dragend and nothing else.
    // Without it the row stays greyed with an indicator drawn and no drag.
    expect(drag).toMatch(/const endDrag = \(\) => \{[^}]*setArmed\(null\)[^}]*setDragId\(null\)[^}]*setDropGap\(null\)/);
    expect(panelCode).toMatch(/onDragEnd=\{endDrag\}/);
  });

  it('sets drag data, which Firefox requires to start a drag at all', () => {
    expect(panelCode).toMatch(/dataTransfer\.setData\('text\/plain'/);
  });

  it('🔴 the drop indicator is a box-shadow, not a border', () => {
    // The row's `borderTop` is an INLINE style, which outranks any class — the
    // trap this codebase has hit on .buy-row, .nl-copy, .ship-countdown, the
    // pack tiles and these very arrows. Only a property the inline style does
    // not set can win.
    const css = strip(readFileSync(join(__dirname, '..', 'app', 'globals.css'), 'utf8'));
    expect(css).toMatch(/\.admin-prod-row\.drop-before\s*\{[^}]*box-shadow/);
    expect(css).toMatch(/\.admin-prod-row\.drop-after\s*\{[^}]*box-shadow/);
    expect(css).not.toMatch(/\.admin-prod-row\.drop-before\s*\{[^}]*border-top/);
  });

  it('🔴 hides the handle on a phone, where dragging cannot work', () => {
    // HTML5 drag-and-drop does not fire for touch. A visible handle that does
    // nothing is worse than no handle; the arrows are the path that works.
    const css = strip(readFileSync(join(__dirname, '..', 'app', 'globals.css'), 'utf8'));
    const phone = css.slice(css.indexOf('@media (max-width: 640px)'));
    expect(phone.slice(0, phone.indexOf('}\n}'))).toMatch(/\.admin-prod-grip\s*\{[^}]*display:\s*none/);
  });

  it('the drag and the arrows are the same operation', () => {
    // Both go through reorderVisible. Two code paths would eventually disagree
    // about where a filtered move puts a product, and one of them would be wrong.
    expect(panelCode).toMatch(/commitOrder\(reorderVisible\(products, shownIds, id, toIndex\)\)/);
    expect(panelCode).toMatch(/commitOrder\(reorderedIds\(products, shownIds, p\.id, dir\)\)/);
  });

  it('does not offer dragging under a price or name sort', () => {
    expect(panelCode).toMatch(/onDragOver=\{reorderable \?/);
    expect(panelCode).toMatch(/onDrop=\{reorderable \?/);
  });
});

describe('the reorder endpoint', () => {
  it('writes the position from the list order', () => {
    expect(routeCode).toMatch(/update\(\{\s*sort_order:\s*i\s*\}\)/);
  });

  it('refuses a repeated id', () => {
    // Two products on one position drops one out of the order that was arranged.
    expect(routeCode).toMatch(/new Set\(clean\)\.size\s*!==\s*clean\.length/);
  });

  it('is bounded', () => {
    expect(routeCode).toMatch(/clean\.length\s*>\s*\d+/);
  });

  it('reports how far it got when a write fails', () => {
    // Applied row by row, so a failure leaves a partly-renumbered catalogue.
    // Saying so beats a bare 500 over an order that is now half-applied.
    expect(routeCode).toMatch(/updated:\s*i/);
  });
});

describe('the product ID is fixed after creation', () => {
  it('🔴 PATCH distinguishes "no such product" from "the database failed"', () => {
    // single() reports no-rows AS an error, so renaming a product came back as
    // the raw PostgREST string "JSON object requested, multiple (or no) rows
    // returned" with a 500 — which the owner read as "it won't let me save".
    // Same rule as /api/blog/[slug]: empty and broken are different answers.
    expect(routeCode).toContain('.maybeSingle()');
    expect(routeCode).not.toMatch(/update\(fields\)[\s\S]{0,80}\.single\(\)/);
    const notFound = routeCode.slice(routeCode.indexOf('if (!data)'));
    expect(notFound).toMatch(/404/);
    expect(notFound).toMatch(/nothing was saved/i);
  });

  it('🔴 the editor makes the field read-only on an existing product', () => {
    // Renaming could never work — PATCH uses id as its WHERE key and never
    // writes it — and making it work would be worse: the id is the product's
    // URL and the key its reviews, saved lists, past orders and redirects are
    // filed under, none of which follow a rename.
    const field = panelCode.slice(
      panelCode.indexOf('Product ID (slug, no spaces)'),
      panelCode.indexOf('placeholder="30 mg 7OH Tablet'),
    );
    expect(field, 'product ID field not found').toBeTruthy();
    expect(field).toContain('readOnly');
    // 🔴 Assert the CONDITION, not just the source order. `{!isNew ? (` would
    // lock the field on creation and free it on edit — exactly backwards, and
    // it renders as a form that looks entirely right. An earlier version of
    // this test compared the positions of `set('id'` and `readOnly`, which an
    // inverted ternary does not change, so it could not have caught that.
    expect(field).toMatch(/\{isNew \? \(/);
    const split = field.indexOf(') : (');
    expect(split, 'no two-branch ternary found').toBeGreaterThan(-1);
    expect(field.indexOf("set('id'"), 'editable branch is not the isNew one').toBeLessThan(split);
    expect(field.indexOf('readOnly'), 'read-only branch is not the else one').toBeGreaterThan(split);
  });
});

describe('the shop reflects the order', () => {
  it('getProducts orders by sort_order', () => {
    // The reason any of this works: the arrows write the column the storefront
    // already sorts by. If this read changed, the admin would reorder a list
    // nothing renders.
    const server = readFileSync(join(__dirname, 'productsServer.ts'), 'utf8');
    expect(strip(server)).toMatch(/\.order\('sort_order'\)/);
  });

  it('the arrows and the rows sort the same list once', () => {
    // Two independent sorts of the same data is how "the row above" comes to
    // mean different things to the buttons and to the render.
    expect(panelCode).toMatch(/const rows = psort === 'default'\s*\?\s*inStoredOrder\(vProducts\)/);
    expect(panelCode).toMatch(/const shownIds = rows\.map/);
  });

  it('reordering is off under a price or name sort', () => {
    // An arrow under "Price: high→low" moves a row that springs straight back.
    expect(panelCode).toMatch(/const reorderable = psort === 'default'/);
    expect(panelCode).toMatch(/psort !== 'default' \|\| moving/);
  });

  it('checks the response instead of assuming the write landed', () => {
    // aFetch does not throw on a 4xx. The row would otherwise sit in its new
    // place looking saved and revert on the next reload with no explanation.
    const mv = panelCode.slice(panelCode.indexOf('const move = async'), panelCode.indexOf('const set = ('));
    expect(mv).toMatch(/!res\.ok \|\| d\.error/);
    expect(mv).toMatch(/setNotice\('Error: '/);
  });
});
