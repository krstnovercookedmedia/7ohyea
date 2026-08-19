import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { LOYALTY_KEYS } from './loyaltyAdmin';

// One editor per setting.
//
// The twelve loyalty_* rows were editable in TWO places: the dedicated Loyalty
// tab, and /admin → Page content, which is a generic key/value box with no
// labels, no units and no validation. That box stores whatever is typed, and
// getLoyaltyConfig reads it with parseFloat — so a rate entered as "2%" became a
// rate of 2, a 100% return, with nothing on screen saying so.
//
// The Page content copy was removed (owner's call, 2026-08-18). This is what
// stops it coming back: the generic editor must not list a loyalty key, because
// the unvalidated one is the one that will be used by accident.
describe('loyalty settings have exactly one editor', () => {
  const adminSrc = readFileSync(join(__dirname, '..', 'app', 'admin', 'page.tsx'), 'utf8');

  /** The CONTENT_LABELS object literal, comments stripped. */
  function contentLabelsBody(): string {
    const start = adminSrc.indexOf('const CONTENT_LABELS');
    expect(start, 'CONTENT_LABELS not found in the admin page').toBeGreaterThan(-1);
    const body = adminSrc.slice(start, adminSrc.indexOf('};', start));
    // Strip line comments — the block above CONTENT_LABELS names these keys on
    // purpose, to explain why they are absent, and prose about the bug must not
    // read as the bug. Same reason cron.test.ts strips comments first.
    return body.replace(/\/\/.*$/gm, '');
  }

  it('does not list any loyalty key in the generic Page content editor', () => {
    const body = contentLabelsBody();
    const listed = Object.values(LOYALTY_KEYS).filter(k => new RegExp(`\\b${k}\\s*:`).test(body));
    expect(listed, `These are editable in Page content as well as the Loyalty tab:\n${listed.join('\n')}`)
      .toEqual([]);
  });

  it('still lists the page copy it is actually for', () => {
    // Guards the negative above from passing because the object was emptied or
    // renamed rather than because the loyalty rows were removed.
    const body = contentLabelsBody();
    for (const key of ['home_headline', 'about_headline', 'about_body_1']) {
      expect(body, `${key} missing — CONTENT_LABELS is not what this test thinks it is`).toContain(key);
    }
  });

  it('keeps every loyalty key reachable from the Loyalty tab', () => {
    // Removing them from Page content is only safe while the Loyalty tab covers
    // all twelve. If a key were dropped from LOYALTY_FIELDS it would become
    // uneditable everywhere, which is worse than two editors.
    const lib = readFileSync(join(__dirname, 'loyaltyAdmin.ts'), 'utf8');
    const fields = lib.slice(lib.indexOf('export const LOYALTY_FIELDS'));
    for (const [id, key] of Object.entries(LOYALTY_KEYS)) {
      if (id === 'enabled') continue; // the on/off toggle, rendered separately
      expect(fields, `${key} has no editable field`).toContain(`id: '${id}'`);
    }
  });
});
