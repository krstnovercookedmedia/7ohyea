import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { ALL_SECTIONS, DEV_SECTIONS, GRANTABLE_SECTIONS, sectionAllowed } from './adminSections';

// Shipping and Errors are developer sections: granted by name, never implied by
// being the owner (owner's decision, 2026-09-02).
//
// The failure worth designing out is a split brain. The panel decides which tabs
// to render and the API decides which routes to answer, and if those two rules
// drift you get either a tab that 401s on every request — which reads as a
// broken admin — or a route that allows what the panel hides, which is a
// permission that only looks enforced. So both sides call sectionAllowed().

const SRC = readFileSync(path.join(process.cwd(), 'src', 'app', 'admin', 'page.tsx'), 'utf8');
/** Comments stripped — prose describing these rules is not the rules. */
const CODE = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('sectionAllowed is the one rule', () => {
  it('withholds a developer section from the owner', () => {
    for (const s of DEV_SECTIONS) {
      expect(sectionAllowed(s, ALL_SECTIONS, true), s).toBe(false);
    }
  });

  it('grants it to an account that holds it by name', () => {
    for (const s of DEV_SECTIONS) {
      expect(sectionAllowed(s, [s], false), s).toBe(true);
    }
  });

  it('leaves every ordinary section alone', () => {
    for (const s of ALL_SECTIONS) {
      expect(sectionAllowed(s, [], true), s).toBe(true);
      expect(sectionAllowed(s, [s], false), s).toBe(true);
      expect(sectionAllowed(s, [], false), s).toBe(false);
    }
  });
});

describe('the panel uses the shared rule rather than its own copy', () => {
  it('can() calls sectionAllowed', () => {
    expect(CODE).toMatch(/const can = \(section: string\) => sectionAllowed\(/);
  });

  it('never falls back to the bare owner shortcut', () => {
    // `owner || perms.includes(...)` is the rule WITHOUT the exception. If it
    // reappears anywhere in the panel, the owner sees the developer tabs again.
    expect(CODE).not.toMatch(/owner \|\| perms\.includes/);
  });

  it('gates the rendered section, not only the sidebar', () => {
    // The sidebar is not the only way in: /admin#shipping sets the tab directly
    // from the hash, so hiding the nav entry alone would still render it.
    expect(CODE).toMatch(/\{!can\(tab\) && <SectionDenied/);
    expect(CODE).toMatch(/\{can\(tab\) && </);
  });

  it('sends the owner somewhere real when their tab is not allowed', () => {
    // The redirect effect used to exempt the owner entirely, on the assumption
    // they could see everything. With that no longer true, an owner on
    // /admin#shipping would sit on a dead tab.
    expect(CODE).not.toMatch(/if \(!authed \|\| owner\) return;/);
  });

  it('offers both sections in the Users grant list', () => {
    // Without this there is no route to them at all, for anyone, ever.
    for (const s of DEV_SECTIONS) {
      expect(GRANTABLE_SECTIONS, s).toContain(s);
      expect(CODE, `${s} missing from USER_SECTIONS`).toMatch(new RegExp(`\\['${s}','[^']+'\\]`));
    }
  });
});

describe('the routes behind them are gated too', () => {
  const read = (...p: string[]) =>
    readFileSync(path.join(process.cwd(), 'src', ...p), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('the error log requires the errors permission, not reports', () => {
    // It rode on `reports` for months, which handed the full error log — response
    // bodies, internal scopes, customer context — to any staff member granted a
    // sales screen.
    const route = read('app', 'api', 'admin', 'errors', 'route.ts');
    expect(route).toMatch(/requirePerm\(req, 'errors'\)/);
    expect(route).not.toMatch(/requirePerm\(req, 'reports'\)/);
  });

  it('the shipping route gates per action, so fulfilment still works', () => {
    // 🔴 One route, two jobs: the Ship modal quotes rates and buys labels, and
    // the settings tab runs the carrier checks. Gating the whole thing on
    // `shipping` would take fulfilment away from the shop owner — they could see
    // an order and no longer buy its label.
    const route = read('app', 'api', 'admin', 'shipping', 'route.ts');
    expect(route).toMatch(/DEV_ACTIONS/);
    expect(route).toMatch(/requirePerm\(req, needed\)/);
    for (const a of ['diagnose', 'diagnose-clickship', 'clickship-methods']) {
      expect(route, `${a} should need the shipping permission`).toContain(`'${a}'`);
    }
  });

  it('reads the body once', () => {
    // Choosing the permission from the action means parsing before the guard.
    // A second req.json() would throw — the stream is already consumed.
    const route = read('app', 'api', 'admin', 'shipping', 'route.ts');
    expect(route.match(/await req\.json\(\)/g)?.length ?? 0).toBe(1);
  });
});

describe('adminSections stays importable by a client component', () => {
  it('has no node: imports', () => {
    // The panel is a client component. A `node:` import here either fails the
    // build or ships a polyfill to every visitor — the same rule as uploadKey.ts
    // and shippingRates.ts.
    const src = readFileSync(path.join(process.cwd(), 'src', 'lib', 'adminSections.ts'), 'utf8');
    expect(src).not.toMatch(/from ['"]node:/);
    expect(src).not.toMatch(/require\(['"]node:/);
    expect(src).not.toMatch(/from ['"]crypto['"]/);
  });
});
