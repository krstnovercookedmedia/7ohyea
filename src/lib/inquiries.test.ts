import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

// Three things this covers, all of them regressions that had already happened
// or were one edit away:
//
//  1. `inquiries` was written by /api/contact and read by NOTHING. Wholesale
//     quotes, partner applications and contact messages all landed in a table no
//     screen selected from, so they existed only as a notification email — and
//     if that email didn't arrive, the enquiry was gone as far as anyone could
//     tell. A table with a writer and no reader is invisible by construction;
//     nothing about it fails, so nothing tells you.
//
//  2. /api/contact returned `{ ok: true }` unconditionally, including from a
//     bare `catch`. The customer saw "we'll be in touch" for a message that had
//     been dropped.
//
//  3. Every /api/admin route must check a permission before it touches the
//     database. These run with the service key, which bypasses RLS entirely —
//     an unguarded one hands customer emails and messages to anyone who finds
//     the URL. Duplication across twenty-odd routes is what makes a sweep worth
//     more than reading them.

const SRC = path.join(process.cwd(), 'src');

function read(...parts: string[]): string {
  return readFileSync(path.join(SRC, ...parts), 'utf8');
}

/** Source with comments removed, so prose about a rule isn't read as the rule. */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

function routeFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...routeFiles(full));
    else if (entry === 'route.ts') out.push(full);
  }
  return out;
}

/**
 * The body of each exported HTTP handler, by method, found by brace matching
 * from the opening `{`. A regex to the closing brace would stop at the first
 * `}` inside the function.
 */
function handlerBodies(src: string): Record<string, string> {
  const bodies: Record<string, string> = {};
  const re = /export\s+async\s+function\s+(GET|POST|PATCH|PUT|DELETE)\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const open = src.indexOf('{', re.lastIndex);
    if (open < 0) continue;
    let depth = 0;
    let i = open;
    for (; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}' && --depth === 0) break;
    }
    bodies[m[1]] = src.slice(open, i);
  }
  return bodies;
}

describe('form inquiries reach a human', () => {
  it('has a reader for the inquiries table, not just a writer', () => {
    // The specific failure: /api/contact inserts, and for months nothing
    // selected. If the admin route is ever deleted, this fails rather than the
    // enquiries quietly going back to being invisible.
    const route = read('app', 'api', 'admin', 'inquiries', 'route.ts');
    expect(route).toMatch(/from\(['"]inquiries['"]\)/);
    expect(route).toMatch(/\.select\(/);
  });

  it('surfaces that reader in the admin panel', () => {
    // A route nothing calls is the same invisibility one layer up.
    const panel = read('app', 'admin', 'page.tsx');
    expect(panel).toMatch(/\/api\/admin\/inquiries/);
  });

  it('does not tell the customer a dropped message was sent', () => {
    const contact = stripComments(read('app', 'api', 'contact', 'route.ts'));
    // A failure path exists at all…
    expect(contact).toMatch(/status:\s*500/);
    // …and the catch-all isn't answering "ok" any more. This is the exact line
    // that was there: `catch { return NextResponse.json({ ok: true }); }`.
    expect(contact).not.toMatch(/catch\s*(\([^)]*\))?\s*\{\s*return\s+NextResponse\.json\(\{\s*ok:\s*true/);
  });

  it('reports a failed insert instead of only logging it', () => {
    const contact = stripComments(read('app', 'api', 'contact', 'route.ts'));
    expect(contact).toMatch(/reportError\(/);
    // console.error alone is an ephemeral Vercel log line — the reason
    // error_log exists at all.
    expect(contact).not.toMatch(/console\.error\(['"]Inquiry insert/);
  });
});

describe('admin API authorization', () => {
  // The sign-in endpoints themselves: there is no session to check yet, which
  // is the whole point of them. They carry their own rate limiting.
  const NO_SESSION_YET = ['auth', 'forgot-password'];

  const files = routeFiles(path.join(SRC, 'app', 'api', 'admin'));

  it('finds the admin routes at all', () => {
    // Guards the sweep: a moved directory would otherwise make it pass by
    // checking nothing.
    expect(files.length).toBeGreaterThanOrEqual(15);
  });

  for (const file of files) {
    const rel = path.relative(SRC, file);
    const section = path.basename(path.dirname(file));
    if (NO_SESSION_YET.includes(section)) continue;

    it(`checks a permission before touching the database in ${rel}`, () => {
      const src = stripComments(readFileSync(file, 'utf8'));

      // The gate itself is named differently in nearly every file — requirePerm
      // and hasPerm directly, or a local `auth(req)` / `isAdmin(req)` wrapping
      // one. Matching on those names means a route that gates through a new
      // helper reads as unguarded, and the fix for a false failure is to widen
      // the regex, which erodes the test. What is invariant is the shape: the
      // module imports the auth library, and every handler answers 401 before
      // it opens a service client.
      expect(src, `${rel} does not import admin-auth`).toMatch(/from ['"]@\/lib\/admin-auth['"]/);

      const bodies = handlerBodies(src);
      expect(Object.keys(bodies).length, `${rel} exports no handlers`).toBeGreaterThan(0);

      for (const [method, body] of Object.entries(bodies)) {
        // 401 for a missing/insufficient session, 403 where the route is
        // owner-only (Users) and a signed-in staff admin is being turned away
        // rather than asked to sign in.
        const gate = body.search(/status:\s*40[13]/);
        expect(gate, `${rel} ${method} never refuses with 401 or 403`).toBeGreaterThanOrEqual(0);

        // Order matters as much as presence: a check that runs after the query
        // has already read the rows is not a check.
        const db = body.indexOf('createServiceClient');
        if (db >= 0) {
          expect(gate, `${rel} ${method} opens a service client before checking`).toBeLessThan(db);
        }
      }
    });
  }
});
