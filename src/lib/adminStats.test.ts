import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * The stat cards above every admin table sit TWO-UP on a phone.
 *
 * Owner, 2026-09-24, from five photographs of the live admin: "It should look
 * like overview". Orders, Customers, Subscribers and Reports each stacked one
 * full-width ~200px card per row, so the table itself began four screens down.
 *
 * Every way this breaks is silent, and it broke two different ways at once:
 * `auto-fit` collapsing to a single column (a property of the container, which
 * a desktop never has), and the storefront's `.grid-4col-gap16` going to `1fr`
 * at ≤480px — right for /about's feature blocks, wrong for a counter. Neither
 * is visible where the panel is always looked at.
 */
const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
const page = readFileSync(new URL('../app/admin/page.tsx', import.meta.url), 'utf8');

/** Comments quote the very shapes these checks forbid. */
const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
const cssCode = noComments(css);
const pageCode = noComments(page);

/**
 * A media block found by its CONTENT, never by position.
 *
 * ⚠️ `@media (max-width: 760px)` appears more than once in this stylesheet —
 * `.overview-grid` and `.admin-table` each own one — so matching the first is
 * how a guard fails against correct code. `adminTable.test.ts` already records
 * that exact mistake.
 */
function mediaBlock(query: string, contains: string): string {
  let from = 0;
  for (;;) {
    const at = cssCode.indexOf(query, from);
    expect(at, `a ${query} block containing ${contains}`).toBeGreaterThan(-1);
    const open = cssCode.indexOf('{', at);
    let depth = 0;
    for (let i = open; i < cssCode.length; i++) {
      if (cssCode[i] === '{') depth++;
      else if (cssCode[i] === '}') {
        depth--;
        if (depth === 0) {
          const body = cssCode.slice(open, i + 1);
          if (body.includes(contains)) return body;
          from = i + 1;
          break;
        }
      }
    }
  }
}

/** Every `className="admin-stats"` element, with the style object beside it. */
function statRows(): string[] {
  const out: string[] = [];
  const re = /className="admin-stats"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(pageCode))) out.push(pageCode.slice(m.index, pageCode.indexOf('>', m.index) + 1));
  return out;
}

describe('the stat grid is reachable by a media query', () => {
  const rows = statRows();

  it('🔴 there are stat rows to check at all', () => {
    // A rename or a refactor that leaves nothing matching would make every
    // assertion below pass by measuring nothing.
    expect(rows.length, 'className="admin-stats" rows in the panel').toBeGreaterThanOrEqual(7);
  });

  it('🔴 none of them sets gridTemplateColumns INLINE', () => {
    // The whole reason Reports could only ever be one column on a phone: an
    // inline style outranks a media query, so no breakpoint could reach the
    // `auto-fit` and its 200px floor needs 414px against ~358px of content.
    // Same trap as `.buy-row`, `.nl-copy`, `.ship-countdown`, the pack tiles,
    // the shop-order arrows, `.product-rail` and `.admin-table`.
    for (const r of rows) {
      expect(r, `a stat row must not carry its own template:\n${r}`).not.toContain('gridTemplateColumns');
    }
    // The exact literals these rows used to carry, so the bug cannot return in
    // its original form under a different element.
    for (const old of [
      "gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14, marginBottom: 20",
      "gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 14, marginBottom: 20",
      "gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16, marginBottom: 12",
    ]) {
      expect(pageCode, `this belongs in --as-cols:\n${old}`).not.toContain(old);
    }
  });

  it('passes the shape as a custom property instead', () => {
    expect(pageCode).toContain("'--as-cols': cols");
    expect(pageCode).toContain("'--as-gap': `${gapPx}px`");
    expect(pageCode).toContain("'--as-cols-md': md");
    // Every row goes through the one helper, so none can be half-converted and
    // still look right on the desktop it is always read on.
    for (const r of rows) {
      expect(r, `a stat row must get its shape from statVars():\n${r}`).toContain('statVars(');
    }
  });

  it('🔴 the rows that were four-up on desktop keep their ≤1024 step', () => {
    // Orders, Customers and Subscribers dropped 4 → 2 at 1024px under
    // `.grid-4col-gap16`. Without `--as-cols-md` they would stay four-up on a
    // tablet — a regression on a width nobody photographed and nobody asked
    // about, introduced by a change that only meant to fix phones.
    const fourUp = rows.filter(r => r.includes("statVars('repeat(4,"));
    expect(fourUp.length, 'Orders, Customers and Subscribers').toBe(3);
    for (const r of fourUp) {
      expect(r, `a four-up stat row needs its tablet shape:\n${r}`).toContain('STATS_MD_2');
    }
    expect(pageCode).toContain("STATS_MD_2 = 'repeat(2, minmax(0, 1fr))'");
  });

  it('⚠️ and the admin no longer rides the storefront class', () => {
    // `.grid-4col-gap16` still exists and /about still uses it. Sharing it was
    // the bug: its ≤480 rule is `1fr`, which is right for four feature blocks
    // and wrong for a counter.
    expect(pageCode, 'the admin panel must not use .grid-4col-gap16').not.toContain('grid-4col-gap16');
    expect(cssCode, '/about still needs it').toContain('.grid-4col-gap16');
  });
});

describe('the stylesheet is what decides the columns', () => {
  it('consumes --as-cols and --as-gap', () => {
    expect(cssCode).toMatch(/\.admin-stats\s*\{[^}]*grid-template-columns:\s*var\(--as-cols\)/);
    expect(cssCode).toMatch(/\.admin-stats\s*\{[^}]*gap:\s*var\(--as-gap/);
  });

  it('🔴 falls through to --as-cols at ≤1024 when no tablet shape is given', () => {
    // A bare `var(--as-cols-md)` here would compute to nothing for the
    // auto-fit rows — `grid-template-columns` does not inherit, so they would
    // silently become a single column on every tablet.
    const md = mediaBlock('@media (max-width: 1024px)', '.admin-stats');
    expect(md).toMatch(/grid-template-columns:\s*var\(--as-cols-md,\s*var\(--as-cols\)\)/);
  });

  it('🔴 forces TWO columns on a phone, not auto-fit', () => {
    const phone = mediaBlock('@media (max-width: 760px)', '.admin-stats');
    expect(phone).toMatch(/\.admin-stats\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
    // The mutation that puts the bug straight back: any floor at all lets the
    // container decide again, and the container is 358px at 390px wide.
    expect(phone, 'auto-fit is what collapsed these rows in the first place').not.toContain('auto-fit');
    expect(phone).not.toContain('auto-fill');
  });

  it('⚠️ minmax(0, 1fr), never a bare 1fr', () => {
    // A bare `fr` resolves its minimum to min-content, so a long label —
    // "Needs fulfillment", "Registered accounts" — makes the track wider than
    // the grid and the card runs off the side of the screen. `<html>` is
    // `overflow-x: clip`, so the page would report zero overflow throughout.
    // Same trap as `.grid-cart-layout`, `.grid-2col-product` and `.shop-grid`.
    const phone = mediaBlock('@media (max-width: 760px)', '.admin-stats');
    expect(phone).not.toMatch(/\.admin-stats\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*1fr\)/);
    for (const r of statRows()) {
      const m = r.match(/statVars\('repeat\(4, ([^)]*\)?[^']*)'/);
      if (m) expect(m[1], `four-up rows need minmax(0, 1fr):\n${r}`).toContain('minmax(0, 1fr)');
    }
  });
});
