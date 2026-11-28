import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { LOYALTY_KEYS } from './loyaltyAdmin';

// One editor per setting, and no generic one.
//
// `site_content` holds three unrelated kinds of row: the twelve loyalty_* rates,
// the page copy (home_*, about_*), and the chat widget's settings. /admin → Page
// content used to edit ALL of them through one key/value box with no labels, no
// units and no validation, which is how a rate typed as "2%" became a rate of 2 —
// a 100% return, silently, because getLoyaltyConfig reads with parseFloat.
//
// The loyalty rows were taken out of that box first, then the box itself was
// removed (owner's call, 2026-08-18). What must not come back is a screen that
// writes an arbitrary site_content key: the unvalidated path is the one that gets
// used by accident.
describe('site_content has no generic editor', () => {
  const adminSrc = readFileSync(join(__dirname, '..', 'app', 'admin', 'page.tsx'), 'utf8');
  const strip = (s: string) => s.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

  it('has no CONTENT_LABELS map in the admin panel', () => {
    // The map that drove the retired tab. Comments are stripped first because the
    // notes explaining the removal name it, and prose about a thing must not read
    // as the thing (same reason cron.test.ts strips comments).
    expect(strip(adminSrc)).not.toContain('CONTENT_LABELS');
  });

  it('has no Page content tab', () => {
    const src = strip(adminSrc);
    expect(src).not.toContain('ContentSection');
    expect(src).not.toContain("'Page content'");
  });

  it('keeps every loyalty key editable in the Loyalty tab', () => {
    // The whole removal is only safe while the Loyalty tab covers all twelve. If
    // a key were dropped from LOYALTY_FIELDS it would now be editable NOWHERE,
    // which is worse than the duplicate editor this replaced.
    const lib = readFileSync(join(__dirname, 'loyaltyAdmin.ts'), 'utf8');
    const fields = lib.slice(lib.indexOf('export const LOYALTY_FIELDS'));
    for (const [id, key] of Object.entries(LOYALTY_KEYS)) {
      if (id === 'enabled') continue; // the on/off toggle, rendered separately
      expect(fields, `${key} has no editable field`).toContain(`id: '${id}'`);
    }
  });

  it('lets no admin route write an arbitrary site_content key', () => {
    // /api/admin/content survives the tab because the chat settings live in
    // site_content too, but it now accepts only its own six keys. A route that
    // upserts whatever `key` it is handed is a way around the Loyalty tab's
    // validation, so it is asserted against rather than trusted to stay narrow.
    const dir = join(__dirname, '..', 'app', 'api', 'admin');
    const offenders: string[] = [];
    for (const name of readdirSync(dir, { withFileTypes: true })) {
      if (!name.isDirectory()) continue;
      const file = join(dir, name.name, 'route.ts');
      let src: string;
      try { src = strip(readFileSync(file, 'utf8')); } catch { continue; }
      if (!/from\(\s*['"]site_content['"]\s*\)/.test(src)) continue;
      if (!/\.upsert\(|\.update\(|\.insert\(/.test(src)) continue;
      // A writer is acceptable if it constrains which keys it will accept —
      // either an allow-list it checks, or a fixed set it derives itself.
      // ABANDONED_CART_EMAIL_KEY: /api/admin/email-templates writes that ONE
      // key (the abandoned-cart on/off switch) and nothing else.
      // ETRANSFER_KEYS: /api/admin/payment-info writes exactly the three
      // etransfer_* rows, through `etransferRows()`, and nothing else.
      const constrained = /CHAT_KEYS|settingsToRows|LOYALTY_KEYS|ABANDONED_CART_EMAIL_KEY|ETRANSFER_KEYS|SALE_BANNER_SETTING_KEY/.test(src);
      if (!constrained) offenders.push(`api/admin/${name.name}/route.ts`);
    }
    expect(offenders, `These write site_content without constraining the key:\n${offenders.join('\n')}`)
      .toEqual([]);
  });
});
