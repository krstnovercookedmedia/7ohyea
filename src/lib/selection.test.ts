import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// Select-all in Subscribers and Customers, and the rule that makes it safe:
// **selection is scoped to the rows on screen**.
//
// The hazard is specific and it has a body count in other people's admin panels.
// "Select all" that means the whole table, on a screen where a search box has
// narrowed 800 rows to 3, turns "remove these 3 spam signups" into "remove the
// mailing list". Nothing about the click says which one it did.
//
// These are source assertions rather than behavioural ones because the logic
// lives inside a 4700-line client component that can't be imported. They pin
// the shape that keeps it safe; the arithmetic itself is covered by the browser
// pass on the same change.

const SRC = readFileSync(path.join(process.cwd(), 'src', 'app', 'admin', 'page.tsx'), 'utf8');

/** Source with comments stripped — prose about these rules is not the rules. */
const CODE = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** One section's source, from its declaration to the next top-level function. */
function sectionBody(name: string): string {
  const start = CODE.indexOf(`function ${name}`);
  if (start < 0) throw new Error(`${name} not found`);
  const next = CODE.indexOf('\nfunction ', start + 1);
  return CODE.slice(start, next < 0 ? undefined : next);
}

describe('bulk selection is scoped to what is on screen', () => {
  it('derives select-all from the filtered list, never the raw table', () => {
    // `shownEmails` must come from the filtered+sorted array. Deriving it from
    // `subs` or `customers` is the bug: it would tick rows the operator cannot
    // see and then act on them.
    const derivations = [...CODE.matchAll(/const shownEmails = (\w+)\.map/g)].map(m => m[1]);
    expect(derivations.length, 'both sections should derive a shown list').toBe(2);
    for (const from of derivations) {
      expect(['shown', 'sorted'], `select-all derived from "${from}"`).toContain(from);
    }
  });

  it('never derives it from the unfiltered arrays', () => {
    expect(CODE).not.toMatch(/const shownEmails = (?:subs|customers|filtered)\.map/);
  });

  it('acts on the intersection of selected and shown', () => {
    // selectedShown, not `selected`. A selection made under one filter must not
    // be acted on while a different filter is in force.
    const uses = [...CODE.matchAll(/const selectedShown = shownEmails\.filter/g)];
    expect(uses).toHaveLength(2);
  });

  it('unticking select-all clears only the visible rows', () => {
    // `next.delete` over shownEmails, not `new Set()`. Wiping the whole
    // selection would silently discard rows chosen under another filter.
    const clears = [...CODE.matchAll(/if \(allShownSelected\) shownEmails\.forEach\(e => next\.delete\(e\)\)/g)];
    expect(clears).toHaveLength(2);
  });
});

describe('bulk actions state their scope', () => {
  it('puts the row count in the export button label', () => {
    // The Subscribers export used to say "Export CSV" while exporting the whole
    // table regardless of the search box. The count is what makes that
    // impossible to misread.
    const labelled = [...CODE.matchAll(/Export CSV \(\{selectedShown\.length \|\| (?:shown|sorted)\.length\}\)/g)];
    expect(labelled).toHaveLength(2);
  });

  it('exports the selection when there is one, otherwise the filtered rows', () => {
    // Never the whole table. This is the same rule the Orders export follows.
    expect(CODE).toMatch(/selectedShown\.length \? shown\.filter\(s => selected\.has\(s\.email\)\) : shown/);
    expect(CODE).toMatch(/selectedShown\.length \? sorted\.filter\(c => selected\.has\(c\.email\)\) : sorted/);
  });

  it('names the count in the destructive confirm', () => {
    // Removing subscribers is the only irreversible bulk action here, and the
    // address is gone afterwards — there is no undo on this screen.
    expect(CODE).toMatch(/confirm\(`Remove \$\{emails\.length\} subscriber/);
    expect(CODE).toMatch(/cannot be undone/);
  });

  it('offers no bulk delete for customers', () => {
    // A customer row is derived from an auth user or merely from an address that
    // has ordered, so there is nothing single to delete: dropping the account
    // orphans its orders, dropping the orders rewrites revenue. The customers
    // API is read-only for the same reason.
    const section = sectionBody('CustomersSection');
    // Guards the slice: bounded to the next top-level function, because a
    // looser end marker swept in five other sections that delete legitimately
    // and made this pass for the wrong reason.
    expect(section.length).toBeGreaterThan(500);
    // Exactly one section declaration: its own. A looser end marker swept in
    // five other sections that delete legitimately, which made this assertion
    // fail for the right reason but would equally have hidden a real regression.
    expect(section.match(/function \w+Section/g)).toHaveLength(1);
    expect(section).not.toMatch(/method: 'DELETE'/);
  });
});

describe('the subscribers CSV is escaped', () => {
  it('is built with toCsv rather than string concatenation', () => {
    // It used to be `${s.email},${s.subscribed_at}` joined by hand. Every value
    // there is customer-supplied, and a comma or quote in one shifts every
    // later column — csv.ts already solves this, with tests.
    expect(CODE).not.toMatch(/'email,subscribed_at\\n'/);
    expect(CODE).toMatch(/CSV_BOM \+ toCsv\(/);
  });
});
