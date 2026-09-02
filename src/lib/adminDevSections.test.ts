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

  it('never names the developer role anywhere an owner can read it', () => {
    // 🔴 Owner's instruction: the owner must not learn from the panel that a
    // second login exists. The login screen, the denied-section page and the
    // Users tab are all reachable by them, so none of that copy may mention it.
    // The only permitted appearance is the sidebar label on the developer's OWN
    // session, which comes from the server as the session name.
    const login = CODE.slice(CODE.indexOf('if (!authed)'), CODE.indexOf('const NAV'));
    expect(login).not.toMatch(/developer/i);
    const denied = CODE.slice(CODE.indexOf('function SectionDenied'), CODE.indexOf('function SectionDenied') + 900);
    expect(denied).not.toMatch(/developer/i);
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

  it('gives the developer a landing view of its own', () => {
    // Without it they land on Shipping, which answers "are the carriers
    // quoting?" rather than "is anything wrong?", which is the question you
    // actually arrive with. It cannot reuse `overview` — that belongs to the
    // owner, and the developer must not hold it.
    expect(DEV_SECTIONS).toContain('devhome');
    expect(ALL_SECTIONS).not.toContain('devhome');
    expect(CODE).toMatch(/tab === 'devhome'\s+&& <DevOverview/);
  });

  it('puts every developer item in one group, so the group vanishes for others', () => {
    // An empty-group drop is what removes the heading entirely for the owner. A
    // developer item left in Settings would leave the group visible with the
    // item missing, which says less but still says something.
    const nav = CODE.slice(CODE.indexOf('const NAV'), CODE.indexOf('const NAV') + 1800);
    const devGroup = nav.slice(nav.indexOf("group: 'Diagnostics'"));
    for (const s of DEV_SECTIONS) {
      expect(devGroup, `${s} should be in the Developer group`).toContain(`id: '${s}'`);
    }
    const settings = nav.slice(nav.indexOf("group: 'Settings'"), nav.indexOf("group: 'Diagnostics'"));
    for (const s of DEV_SECTIONS) {
      expect(settings, `${s} should not remain in Settings`).not.toContain(`id: '${s}'`);
    }
  });

  it('offers neither section in the Users grant list', () => {
    // They are not grantable at all — the separate DEVELOPER_PASSWORD login is
    // the only way to hold them. A tickbox would put the store's diagnostics one
    // mis-click away from a staff account, and would let whoever holds Users
    // hand them out.
    for (const s of DEV_SECTIONS) {
      expect(GRANTABLE_SECTIONS, s).not.toContain(s);
      expect(CODE, `${s} should not be tickable in USER_SECTIONS`).not.toMatch(new RegExp(`\\['${s}','[^']+'\\]`));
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

describe('the developer login is its own credential', () => {
  const read = (...p: string[]) =>
    readFileSync(path.join(process.cwd(), 'src', ...p), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('the auth route accepts DEVELOPER_PASSWORD', () => {
    const route = read('app', 'api', 'admin', 'auth', 'route.ts');
    expect(route).toMatch(/process\.env\.DEVELOPER_PASSWORD/);
    expect(route).toMatch(/name: 'Developer'/);
  });

  it('compares it in constant time, like the owner password', () => {
    // A plain === leaks the password a character at a time to anyone who can
    // measure the response. It is a bearer credential on a public endpoint.
    const route = read('app', 'api', 'admin', 'auth', 'route.ts');
    expect(route).toMatch(/safeEqual\(password \?\? '', devPassword\)/);
  });

  it('issues only the developer sections, never a wildcard', () => {
    const route = read('app', 'api', 'admin', 'auth', 'route.ts');
    expect(route).toMatch(/const perms = \[\.\.\.DEV_SECTIONS\];/);
    expect(route).toMatch(/uid: 'dev'[^}]*owner: false/);
  });

  it('goes through the same rate limiting as every other login', () => {
    // The limiter runs before any password is compared, so this is structural —
    // but a developer branch placed above it would be an unthrottled oracle.
    const route = read('app', 'api', 'admin', 'auth', 'route.ts');
    expect(route.indexOf('checkRateLimit')).toBeLessThan(route.indexOf('DEVELOPER_PASSWORD'));
  });

  it('does not say which credential was wrong', () => {
    // One message for owner and developer alike. "Incorrect developer password"
    // would tell a prober that a second login exists and is worth attacking.
    const route = read('app', 'api', 'admin', 'auth', 'route.ts');
    expect(route).not.toMatch(/Incorrect developer/i);
    expect(route.match(/error: 'Incorrect password'/g)?.length).toBe(1);
  });
});
