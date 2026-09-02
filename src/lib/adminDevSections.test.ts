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

describe('the shop panel does not carry the developer sections at all', () => {
  // 🔴 This is what replaced three separate concealment mechanisms. As tabs, the
  // developer views needed the nav gated, the render gated, and /admin#shipping
  // answered with a deliberately vague "Nothing here" — a screen that misled the
  // owner by design. On their own route they simply are not part of this page,
  // so there is nothing to hide and nothing to explain away.

  it('keeps them out of the Tab union and TABS list', () => {
    const tabType = CODE.slice(CODE.indexOf('type Tab ='), CODE.indexOf('type Tab =') + 400);
    const tabs = CODE.slice(CODE.indexOf('const TABS:'), CODE.indexOf('const TABS:') + 400);
    for (const s of DEV_SECTIONS) {
      expect(tabType, `${s} should not be a shop tab`).not.toContain(`'${s}'`);
      expect(tabs, `${s} should not be in TABS`).not.toContain(`'${s}'`);
    }
  });

  it('renders none of the developer views', () => {
    expect(CODE).not.toMatch(/<ShippingSection\b/);
    expect(CODE).not.toMatch(/<ErrorLogCard\b/);
    expect(CODE).not.toMatch(/<DevOverview\b/);
  });

  it('does not import the developer panel', () => {
    // Importing it would put the carrier diagnostics in the owner's bundle even
    // though nothing renders them.
    expect(SRC).not.toMatch(/from '\.\/dev\/DevPanel'/);
  });

  it('never names the developer role anywhere an owner can read it', () => {
    // Owner's instruction: the owner must not learn from the panel that a
    // second login exists. The whole shop panel is theirs to read.
    expect(CODE).not.toMatch(/developer/i);
  });
});

describe('the developer page stands alone', () => {
  const DEV_PAGE = readFileSync(path.join(process.cwd(), 'src', 'app', 'admin', 'dev', 'page.tsx'), 'utf8');
  const DEV_CODE = DEV_PAGE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('requires EVERY developer section before it shows anything', () => {
    // `.every`, not `.some`: an owner session holds none of them, and a partial
    // match would be a way in for a session that should not have one.
    expect(DEV_CODE).toMatch(/DEV_SECTIONS\.every\(s => perms\.includes\(s\)\)/);
    expect(DEV_CODE).toMatch(/if \(!authed\)/);
  });

  it('refuses the owner password with the same message as a wrong one', () => {
    // The owner's credential authenticates fine and simply lacks these perms.
    // Saying "that works, but not here" confirms to a prober that they have
    // found a real password.
    expect(DEV_CODE).toMatch(/setError\(body\.error \|\| 'Incorrect password\.'\)/);
    expect(DEV_CODE).not.toMatch(/not (?:a )?developer/i);
    expect(DEV_CODE).not.toMatch(/owner password/i);
  });

  it('counts its failures against its own rate-limit bucket', () => {
    // 🔴 Both logins are entered with a blank email, so they shared `id:owner` —
    // and fumbling the developer password locked the OWNER out of her own store
    // for fifteen minutes, two days before launch, on the screens the launch
    // depends on. Reported live 2026-09-02.
    expect(DEV_CODE).toMatch(/adminLogin\(pw, '', 'dev'\)/);
  });

  it('the route uses scope only to pick a bucket, never a credential', () => {
    // `scope` comes from the client and is untrusted. That is safe here because
    // it cannot make a password work or skip a check — and the one thing it
    // could buy, a second identity bucket, gains nothing: the `ip:` bucket is
    // shared, capped the same, and binds first.
    const route = readFileSync(path.join(process.cwd(), 'src', 'app', 'api', 'admin', 'auth', 'route.ts'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(route).toMatch(/String\(scope \|\| ''\) === 'dev'/);
    // It must only ever reach the identity, not the password comparison.
    expect(route).not.toMatch(/scope[^\n]*safeEqual/);
    expect(route).not.toMatch(/safeEqual[^\n]*scope/);
    expect(route).toMatch(/checkRateLimit\(rl, `ip:\$\{ip\}`/);
  });

  it('signs in through the shared helper, not its own fetch', () => {
    // So it inherits the rate limiting and the identical-failure message rather
    // than reimplementing both.
    expect(DEV_CODE).toMatch(/adminLogin\(pw, '', 'dev'\)/);
    expect(DEV_CODE).not.toMatch(/fetch\('\/api\/admin\/auth'/);
  });

  it('says nothing about what the password opens', () => {
    // Anyone who lands on the route should learn only that there is a password.
    const login = DEV_CODE.slice(DEV_CODE.indexOf('if (!authed)'), DEV_CODE.indexOf('return ('));
    expect(login).not.toMatch(/shipping|error log|carrier/i);
  });
});

describe('the developer page names its own tab', () => {
  const LAYOUT = readFileSync(path.join(process.cwd(), 'src', 'app', 'admin', 'dev', 'layout.tsx'), 'utf8');

  it('is titled Developer, not Admin', () => {
    // The two tabs are otherwise identical and are the two most likely to be
    // open side by side while something is being diagnosed.
    expect(LAYOUT).toMatch(/Developer — 7OHYEA/);
  });

  it('states the whole title with `absolute`', () => {
    // ⚠️ A bare string is normally right here — the root layout sets
    // `template: '%s — 7OHYEA'` — but the admin layout above sets a
    // plain-string title, which leaves nothing for this depth to inherit.
    // Verified in a browser: bare 'Developer' rendered with no suffix at all.
    // `absolute` is correct whether or not a template reaches this segment, and
    // cannot produce the "X — 7OHYEA — 7OHYEA" doubling that once shipped on
    // all 17 product pages.
    expect(LAYOUT).toMatch(/title: \{ absolute: 'Developer — 7OHYEA' \}/);
  });

  it('refuses indexing rather than inheriting it', () => {
    // This page carries live account detail. Relying on a parent layout for
    // noindex is one refactor away from being wrong.
    expect(LAYOUT).toMatch(/robots: \{ index: false, follow: false \}/);
  });
});

describe('the developer panel keeps the diagnostics out of the shop bundle', () => {
  const PANEL = readFileSync(path.join(process.cwd(), 'src', 'app', 'admin', 'dev', 'DevPanel.tsx'), 'utf8');

  it('holds all three views', () => {
    expect(PANEL).toMatch(/export function DevOverview/);
    expect(PANEL).toMatch(/export function ShippingSection/);
    expect(PANEL).toMatch(/export function ErrorLogCard/);
  });

  it('imports shipping types only, never the module itself', () => {
    // shipping.ts is 1100 lines of carrier code plus server-side reporting. An
    // `import type` is erased at compile time; a value import would ship it.
    expect(PANEL).toMatch(/import type \{[^}]*\} from '@\/lib\/shipping'/);
    expect(PANEL).not.toMatch(/^import \{[^}]*\} from '@\/lib\/shipping'/m);
  });

  it('shares one session with the shop panel', () => {
    // Two module-level copies of the key would mean signing in on one page and
    // being anonymous on the other.
    expect(PANEL).toMatch(/from '@\/lib\/adminClient'/);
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
    // Trimmed on both sides — a pasted Vercel value keeps its trailing newline
    // and made the correct password fail with "Incorrect password".
    const route = read('app', 'api', 'admin', 'auth', 'route.ts');
    expect(route).toMatch(/safeEqual\(\(password \?\? ''\)\.trim\(\), devPassword\)/);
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
