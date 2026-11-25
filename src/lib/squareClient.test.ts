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
];
const saved: Record<string, string | undefined> = {};
beforeEach(() => { for (const k of KEYS) { saved[k] = process.env[k]; delete process.env[k]; } });
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});

const configure = (o: Record<string, string> = {}) => {
  process.env.NEXT_PUBLIC_SQUARE_APPLICATION_ID = o.app ?? 'sandbox-sq0idb-abc';
  process.env.NEXT_PUBLIC_SQUARE_LOCATION_ID = o.loc ?? 'L123';
  // ⚠️ Cleared when absent. Left set, it leaks into the next loop iteration
  // and the case that follows a 'production' one fails against correct code.
  if (o.env) process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT = o.env;
  else delete process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT;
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
