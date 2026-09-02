import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * The error log is the only durable trace of the paths that fail open — email,
 * loyalty, shipping, the config reads. `detail` is what makes one diagnosable:
 * the third party's own response body, the field that was empty, the order it
 * happened on. It was written by reportError() and read by nothing, so a
 * ClickShip booking refused with "bad or missing data" — the entire message —
 * could only be explained from the SQL editor.
 */
describe('the admin error log surfaces detail', () => {
  const route = readFileSync(new URL('../app/api/admin/errors/route.ts', import.meta.url), 'utf8');
  // The viewer moved to its own page on 2026-09-02 — the error log is a
  // developer surface and no longer part of the shop panel.
  const page = readFileSync(new URL('../app/admin/dev/DevPanel.tsx', import.meta.url), 'utf8');

  it('selects detail from the table', () => {
    expect(route).toContain('detail');
    // [\s\S] rather than the /s flag: tsconfig targets below es2018, where the
    // dotAll flag is a compile error.
    expect(route).toMatch(/select\([\s\S]*?detail/);
  });

  it('still refuses an unauthorised caller before touching the service client', () => {
    // These rows carry customer data and internal context; the route runs with
    // the service key and bypasses RLS entirely.
    const guard = route.indexOf('requirePerm');
    const client = route.indexOf('createServiceClient(');
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(client);
  });

  it('renders it', () => {
    expect(page).toContain('safeJson(r.detail)');
  });

  it('stringifies defensively, because a throw here blanks the view', () => {
    // An error viewer that crashes during an incident is worse than no error
    // viewer. The page wraps each view in an ErrorBoundary as a second layer,
    // but the point is not to need it.
    expect(page).toMatch(/function safeJson[\s\S]{0,400}catch/);
  });
});
