import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SITE } from '../config/site';

// The public contact address was hardcoded in seven files, so changing it once
// meant changing it ten times — and missing one leaves a dead address on a page
// nobody looks at until a customer writes to it and gets nothing back.
//
// This asserts the address appears in exactly one place: src/config/site.ts.
// Static, no network, runs in CI like any other test.

const SRC = join(process.cwd(), 'src');
const CONFIG = join('config', 'site.ts');

/** Every .ts/.tsx file under src/, except this test and the config itself. */
function sourceFiles(dir: string = SRC): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) { out.push(...sourceFiles(path)); continue; }
    if (!/\.tsx?$/.test(entry.name)) continue;
    if (entry.name.includes('.test.')) continue;
    if (path.endsWith(CONFIG)) continue;
    out.push(path);
  }
  return out;
}

/** Any email address literal, so a *different* stale address is caught too. */
const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

// Addresses that legitimately appear in source and are not the store's own.
const ALLOWED = new Set([
  'you@email.com',          // form placeholders
  'onboarding@resend.dev',  // Resend's fallback sender, used when RESEND_FROM_EMAIL is unset
  'buyer@example.com', 'a@example.com', 'test@example.com',
]);

describe('the contact address has one home', () => {
  it('is set in the config', () => {
    // If this ever comes back empty the assertions below are vacuous.
    expect(SITE.contactEmail).toMatch(EMAIL_RE);
    expect(SITE.etransferEmail).toMatch(EMAIL_RE);
  });

  it('has files to check', () => {
    expect(sourceFiles().length).toBeGreaterThan(20);
  });

  it('is never hardcoded outside src/config/site.ts', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles()) {
      const src = readFileSync(file, 'utf8');
      for (const found of src.match(EMAIL_RE) ?? []) {
        if (ALLOWED.has(found)) continue;
        // example.com is the reserved documentation domain — never real.
        if (/@example\.(com|org|net)$/.test(found)) continue;
        offenders.push(`${file.replace(process.cwd() + '/', '')} → ${found}`);
      }
    }
    expect(offenders, `hardcoded address — import SITE from '@/config/site' instead:\n${offenders.join('\n')}`)
      .toEqual([]);
  });
});
