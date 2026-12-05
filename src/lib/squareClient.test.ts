// The browser half of Square card payments.
//
// 🔴 The property that matters most here has nothing to do with styling: a
// SANDBOX card form on the LIVE storefront takes no money and still answers
// COMPLETED, so a customer would "pay" with a test card, the order would be
// marked paid, points awarded and a receipt sent — with nothing charged and
// every screen saying the money arrived. That is worse than having no card
// form at all.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  squareClientConfig, squareSdkUrl, squareFormAllowed, squareFormBlockedReason, LIVE_HOSTS,
} from './squareClient';

const KEYS = [
  'NEXT_PUBLIC_SQUARE_APPLICATION_ID',
  'NEXT_PUBLIC_SQUARE_LOCATION_ID',
  'NEXT_PUBLIC_SQUARE_ENVIRONMENT',
  'NEXT_PUBLIC_SQUARE_CARD_FORM',
];
const saved: Record<string, string | undefined> = {};
beforeEach(() => { for (const k of KEYS) { saved[k] = process.env[k]; delete process.env[k]; } });
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});

// ⚠️ `form` defaults ON here and OFF in the code, deliberately: these cases are
// about the SANDBOX rule, and a fixture that left the form switched off would
// pass for the wrong reason — `squareFormAllowed` would be answering "the form
// is off" on every host, including the ones the sandbox rule is meant to allow.
// The switch gets its own block below.
const configure = (o: Record<string, string> = {}) => {
  process.env.NEXT_PUBLIC_SQUARE_APPLICATION_ID = o.app ?? 'sandbox-sq0idb-abc';
  process.env.NEXT_PUBLIC_SQUARE_LOCATION_ID = o.loc ?? 'L123';
  // ⚠️ Cleared when absent. Left set, it leaks into the next loop iteration
  // and the case that follows a 'production' one fails against correct code.
  if (o.env) process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT = o.env;
  else delete process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT;
  if (o.form === undefined) process.env.NEXT_PUBLIC_SQUARE_CARD_FORM = 'on';
  else if (o.form) process.env.NEXT_PUBLIC_SQUARE_CARD_FORM = o.form;
  else delete process.env.NEXT_PUBLIC_SQUARE_CARD_FORM;
};

describe('it is inert without both ids', () => {
  it('🔴 not ready with neither', () => {
    expect(squareClientConfig().ready).toBe(false);
  });

  it('🔴 not ready with only the application id', () => {
    // The half-configured state. `payments()` needs both, and an application
    // id alone produces an initialisation error that reads like a wrong id.
    configure();
    delete process.env.NEXT_PUBLIC_SQUARE_LOCATION_ID;
    expect(squareClientConfig().ready).toBe(false);
    expect(squareFormBlockedReason(squareClientConfig(), 'localhost')).toMatch(/LOCATION_ID/);
  });

  it('trims a pasted trailing newline', () => {
    configure({ app: 'sandbox-sq0idb-abc\n', loc: ' L123 ' });
    const cfg = squareClientConfig();
    expect(cfg.applicationId).toBe('sandbox-sq0idb-abc');
    expect(cfg.locationId).toBe('L123');
    expect(cfg.ready).toBe(true);
  });
});

describe('🔴 sandbox never reaches the live storefront', () => {
  it('refuses on every live host', () => {
    configure(); // sandbox by default
    for (const host of LIVE_HOSTS) {
      expect(squareFormAllowed(squareClientConfig(), host), host).toBe(false);
    }
    expect(squareFormBlockedReason(squareClientConfig(), '7ohyea.ca'))
      .toMatch(/sandbox credentials are never used on the live storefront/);
  });

  it('allows sandbox on previews and localhost, which is how it gets tested', () => {
    configure();
    for (const host of ['localhost:3000', '7ohyea-abc123.vercel.app', '127.0.0.1:3401']) {
      expect(squareFormAllowed(squareClientConfig(), host), host).toBe(true);
    }
  });

  it('production is allowed everywhere', () => {
    configure({ env: 'production' });
    for (const host of [...LIVE_HOSTS, 'localhost:3000']) {
      expect(squareFormAllowed(squareClientConfig(), host), host).toBe(true);
    }
  });

  it('🔴 only the exact word production counts as production', () => {
    // Anything else is sandbox, so a typo errs toward NOT taking fake money on
    // the live site. Erring the other way is the failure this exists for.
    for (const env of ['prod', 'live', 'Production ', '']) {
      configure({ env });
      const cfg = squareClientConfig();
      if (env.trim().toLowerCase() === 'production') continue;
      expect(cfg.sandbox, env).toBe(true);
      expect(squareFormAllowed(cfg, '7ohyea.ca'), env).toBe(false);
    }
  });

  it('a port on the host does not defeat the check', () => {
    configure();
    expect(squareFormAllowed(squareClientConfig(), '7ohyea.ca:443')).toBe(false);
    expect(squareFormAllowed(squareClientConfig(), '7OHYEA.CA')).toBe(false);
  });

  it('the live host list covers both domains and their www forms', () => {
    // HOST_REDIRECTS folds .com and www into the apex, but a redirect is a
    // request the browser has already made — the form could render first.
    expect(LIVE_HOSTS).toContain('7ohyea.ca');
    expect(LIVE_HOSTS).toContain('www.7ohyea.ca');
    expect(LIVE_HOSTS).toContain('7ohyea.com');
  });
});

describe('🔴 the card form has its own switch, separate from the environment', () => {
  // 🔴 THE BUG THIS CLOSES, stated plainly because it is not visible from
  // either variable on its own. `NEXT_PUBLIC_SQUARE_ENVIRONMENT` was doing TWO
  // jobs: it decided whether the on-page card form may render, AND it points
  // `squareApiBase()` at sandbox or production. It was set to `sandbox` to turn
  // the form off — which also sends every SERVER-side Square call (the
  // per-order payment link, the sweep that reconciles one) to
  // connect.squareupsandbox.com with a production token, i.e. 401 on every
  // call, i.e. the whole feature silently inert. Setting it back to
  // `production` to make those work would have put the card form back on the
  // live storefront in the same edit. Two jobs, one switch, no safe value.
  it('is OFF when the variable is unset — the state that was asked for', () => {
    configure({ form: '' });
    const cfg = squareClientConfig();
    expect(cfg.formEnabled).toBe(false);
    expect(squareFormAllowed(cfg, 'localhost:3000')).toBe(false);
  });

  it('🔴 stays OFF with the environment on production', () => {
    // The whole point: the server half can talk to the real Square API while
    // the on-page form stays off. If this ever passes `true`, the two jobs have
    // been welded back together and turning the link on turns the form on.
    configure({ env: 'production', form: '' });
    const cfg = squareClientConfig();
    expect(cfg.sandbox).toBe(false);
    expect(cfg.formEnabled).toBe(false);
    for (const host of [...LIVE_HOSTS, 'localhost:3000']) {
      expect(squareFormAllowed(cfg, host), host).toBe(false);
    }
  });

  it('🔴 an ALLOW-LIST of affirmatives, so a typo means off', () => {
    // A `!== 'off'` test would make every misspelling, every stray value and a
    // pasted newline mean ON — on the one flag whose whole job is that the
    // default is the safe state. The worst outcome of being wrong this way is
    // the customer seeing the hosted link they see today.
    for (const v of ['on', 'ON', ' on ', 'true', '1', 'yes', 'On\n']) {
      configure({ form: v });
      expect(squareClientConfig().formEnabled, JSON.stringify(v)).toBe(true);
    }
    for (const v of ['off', 'no', 'false', '0', 'onn', 'enabled', 'y', 'sandbox']) {
      configure({ form: v });
      expect(squareClientConfig().formEnabled, JSON.stringify(v)).toBe(false);
    }
  });

  it('🔴 the switch is checked on EVERY host, previews included', () => {
    // Not "off on live, on everywhere else". The flag means this storefront
    // does not take cards on its own page; a preview that quietly did would be
    // a card form nobody expects to exist, tokenizing against whichever
    // environment happened to be configured.
    configure({ form: '' });
    for (const host of ['localhost:3000', '7ohyea-abc123.vercel.app', '127.0.0.1:3401']) {
      expect(squareFormAllowed(squareClientConfig(), host), host).toBe(false);
    }
  });

  it('🔴 names ITSELF as the reason, not sandbox credentials', () => {
    // With the form switched off the environment is free to be production for
    // the link and the sweep — so "sandbox credentials" would be the wrong
    // explanation on /admin/dev and would send somebody to change the wrong
    // variable, breaking the server half to fix a form that is off on purpose.
    configure({ env: 'production', form: '' });
    const reason = squareFormBlockedReason(squareClientConfig(), '7ohyea.ca');
    expect(reason).toMatch(/NEXT_PUBLIC_SQUARE_CARD_FORM/);
    expect(reason).not.toMatch(/sandbox/i);
  });

  it('the missing ids still answer first — they are the more basic fault', () => {
    configure({ app: '', form: '' });
    expect(squareFormBlockedReason(squareClientConfig(), 'localhost')).toMatch(/APPLICATION_ID/);
  });

  it('🔴 the server half does not read the form switch', () => {
    // It gates a browser control. If `squarePayment.ts` ever branched on it,
    // switching the form off would switch the per-order link off with it —
    // this bug restored one file along.
    const server = readFileSync(join(process.cwd(), 'src/lib/squarePayment.ts'), 'utf8');
    const code = server.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/NEXT_PUBLIC_SQUARE_CARD_FORM/);
  });
});

describe('the SDK script', () => {
  it('🔴 differs by environment', () => {
    // Loading the wrong one fails in the least helpful way available: the
    // sandbox script will not tokenize for a production application, and the
    // error names nothing.
    expect(squareSdkUrl(true)).toBe('https://sandbox.web.squarecdn.com/v1/square.js');
    expect(squareSdkUrl(false)).toBe('https://web.squarecdn.com/v1/square.js');
    expect(squareSdkUrl(true)).not.toBe(squareSdkUrl(false));
  });

  it('both are squarecdn.com over https', () => {
    for (const u of [squareSdkUrl(true), squareSdkUrl(false)]) {
      expect(u.startsWith('https://')).toBe(true);
      expect(new URL(u).hostname.endsWith('squarecdn.com')).toBe(true);
    }
  });
});

describe('🔴 no secret can reach the browser', () => {
  const src = readFileSync(join(process.cwd(), 'src/lib/squareClient.ts'), 'utf8');

  it('this module never READS the access token', () => {
    // ⚠️ Comment-stripped: the doc comment at the top names the variable in
    // order to say it must not be read here, and matching raw text reports
    // that explanation as the bug. noComments() for the twelfth time.
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/SQUARE_ACCESS_TOKEN/);
  });

  it('it imports nothing, so nothing can drag a secret in', () => {
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/^\s*import\s/m);
  });

  it('🔴 no client component imports the server half', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) { walk(p); continue; }
        if (!/\.tsx?$/.test(name) || /\.test\.tsx?$/.test(name)) continue;
        const code = readFileSync(p, 'utf8');
        if (!/from '@\/lib\/squarePayment'|from '\.\/squarePayment'/.test(code)) continue;
        if (/^\s*['"]use client['"]/m.test(code)) offenders.push(p);
      }
    };
    walk(join(process.cwd(), 'src'));
    expect(offenders).toEqual([]);
  });
});
