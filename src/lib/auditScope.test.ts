import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { AUDIT_SCOPE_PREFIX, AUDIT_CAMPAIGN_TEST, isAuditScope, splitAuditRows } from './auditScope';

const read = (...p: string[]) => readFileSync(join(__dirname, '..', ...p), 'utf8');
/** Comments first: the prose describing a bug must not read as the bug. */
const strip = (s: string) => s.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

const REPORT = read('lib', 'report.ts');
const PANEL = read('app', 'admin', 'dev', 'DevPanel.tsx');

const row = (scope: string) => ({ scope, fingerprint: scope });

describe('isAuditScope', () => {
  it('matches only the audit prefix', () => {
    expect(isAuditScope(AUDIT_CAMPAIGN_TEST)).toBe(true);
    expect(isAuditScope('audit.anything')).toBe(true);
    expect(isAuditScope('shipping.clickship.norates')).toBe(false);
    expect(isAuditScope('email.rejected')).toBe(false);
  });

  it('🔴 anchors at the START of the scope', () => {
    // A `includes` here would treat `client.audit.render` — or any scope that
    // merely contains the word — as something that worked, hiding a real
    // failure from the one screen that exists to show them. Same shape as the
    // `startsWith` rule on sanitizeReviewImages().
    expect(isAuditScope('client.audit.render')).toBe(false);
    expect(isAuditScope('shipping.audit')).toBe(false);
  });

  it('does not classify a scope that merely begins with the word', () => {
    // The dot matters: `auditing.something` is not an audit scope.
    expect(isAuditScope('auditing.something')).toBe(false);
  });

  it('treats absent input as a failure, not as audit', () => {
    // The safe direction. Misfiling an audit record among failures is noise;
    // misfiling a failure as audit is a fault nobody is shown.
    expect(isAuditScope(null)).toBe(false);
    expect(isAuditScope(undefined)).toBe(false);
    expect(isAuditScope('')).toBe(false);
  });
});

describe('splitAuditRows', () => {
  it('partitions, keeping every row', () => {
    const rows = [row('email.rejected'), row(AUDIT_CAMPAIGN_TEST), row('stock.reserve')];
    const { failures, audit } = splitAuditRows(rows);
    expect(failures.map(r => r.scope)).toEqual(['email.rejected', 'stock.reserve']);
    expect(audit.map(r => r.scope)).toEqual([AUDIT_CAMPAIGN_TEST]);
    // Nothing may be dropped: the API returns rows newest-first and both halves
    // are rendered, so a lost row is a record that silently stops existing.
    expect(failures.length + audit.length).toBe(rows.length);
  });

  it('preserves order within each half', () => {
    const rows = ['a.one', 'audit.x', 'b.two', 'audit.y', 'c.three'].map(row);
    const { failures, audit } = splitAuditRows(rows);
    expect(failures.map(r => r.scope)).toEqual(['a.one', 'b.two', 'c.three']);
    expect(audit.map(r => r.scope)).toEqual(['audit.x', 'audit.y']);
  });

  it('copes with an empty or missing list', () => {
    expect(splitAuditRows([])).toEqual({ failures: [], audit: [] });
    // The panel sets rows from a JSON payload; a shape it did not expect must
    // not throw inside render, which blanks the whole tab.
    expect(splitAuditRows(undefined as unknown as { scope: string }[])).toEqual({ failures: [], audit: [] });
  });
});

describe('an audit record can never raise an alert', () => {
  it('reportError returns before the alert branch on an audit scope', () => {
    const code = strip(REPORT);
    expect(code).toMatch(/if \(isAuditScope\(scope\)\) return;/);
    // 🔴 Before the send, not merely present. An alert headed
    // "audit.campaignTest failing" about something that worked would reach the
    // owner at whatever hour it happened, and would be entirely wrong.
    const guard = code.indexOf('isAuditScope(scope)');
    const send = code.indexOf('sendEmail(');
    expect(guard).toBeGreaterThan(-1);
    expect(send).toBeGreaterThan(guard);
  });
});

describe('the developer panel separates the two', () => {
  const code = strip(PANEL);

  it('splits the rows rather than listing them together', () => {
    expect(code).toContain("from '@/lib/auditScope'");
    // Both call sites: the 24-hour summary card and the error table. Either one
    // left unsplit puts a successful send back under "failures".
    expect(code.match(/splitAuditRows\(/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });

  it('🔴 counts failures WITHOUT the audit rows', () => {
    // The card's whole value is that zero means a quiet store. Rows that are
    // there because something worked would spend that permanently — and the
    // count is the first thing read on the page.
    expect(code).toMatch(/const \{ failures: recent, audit \} = splitAuditRows\(/);
    expect(code).toMatch(/recent\.reduce\(/);
  });

  it('still RENDERS the audit rows somewhere', () => {
    // Writing a record nobody can read is worse than not writing it: the point
    // of the trail is that a typed-address test send can be accounted for
    // later, and this is the only place that record exists.
    expect(code).toContain('Audit trail');
    expect(code).toMatch(/<ErrorTable rows=\{audit\}/);
    expect(code).toMatch(/<ErrorTable rows=\{failures\}/);
  });

  it('the empty state reads off the failures, not the raw rows', () => {
    // Otherwise "Nothing logged — no silent failures recorded" would be hidden
    // by an audit row, which is exactly the state it exists to report.
    expect(code).toMatch(/failures\.length === 0/);
  });
});

describe('the scope constant', () => {
  it('is under the prefix the split keys on', () => {
    // Written as one derived constant so the two cannot drift; pinned anyway,
    // because the whole mechanism is a string comparison.
    expect(AUDIT_CAMPAIGN_TEST.startsWith(AUDIT_SCOPE_PREFIX)).toBe(true);
    expect(AUDIT_SCOPE_PREFIX).toBe('audit.');
  });

  it('⚠️ stays import-free — a client component reads it', () => {
    // The developer panel is a client component. A `node:` import here either
    // fails the build or ships a polyfill to every visitor. Same rule as
    // shippingRates.ts and uploadKey.ts.
    const src = read('lib', 'auditScope.ts');
    expect(src).not.toMatch(/^\s*import\s/m);
    expect(src).not.toContain('node:');
  });
});
