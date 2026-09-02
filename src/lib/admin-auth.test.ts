import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import {
  ALL_SECTIONS, GRANTABLE_SECTIONS, DEV_SECTIONS, issueToken, getSession, isAdminKey,
  hasPerm, requirePerm, isOwner, hashPassword, verifyPassword,
  createResetToken, tokenSignature, clientIp,
  type AdminSession,
} from './admin-auth';

// This module is the entire admin authorisation boundary: every /api/admin
// route trusts whatever it says. The failures worth pinning are the ones that
// look like success — a token that verifies under the wrong key, an expired
// session that still opens the panel, a restricted admin who can reach Users.

const SECRET = 'test-admin-password';
const original = process.env.ADMIN_PASSWORD;
beforeEach(() => { process.env.ADMIN_PASSWORD = SECRET; });
afterAll(() => {
  if (original === undefined) delete process.env.ADMIN_PASSWORD;
  else process.env.ADMIN_PASSWORD = original;
});

const staff: AdminSession = {
  uid: 'u1', email: 'staff@example.com', name: 'Staff',
  perms: ['orders', 'messages'], owner: false,
};

function headers(h: Record<string, string>) {
  return { headers: { get: (n: string) => h[n.toLowerCase()] ?? null } };
}

describe('sections', () => {
  it('never grants Users, which is where permissions are edited', () => {
    // A staff admin who can reach Users can grant themselves everything else,
    // so it is owner-only by construction rather than by policy.
    expect(GRANTABLE_SECTIONS).not.toContain('users');
    expect(ALL_SECTIONS).toContain('users');
    expect(GRANTABLE_SECTIONS.length).toBe(ALL_SECTIONS.length - 1);
    // The developer sections are not grantable to anyone. The only way to hold
    // them is the separate DEVELOPER_PASSWORD login — a tickbox would put the
    // store's diagnostics one mis-click away from a staff account.
    for (const s of DEV_SECTIONS) expect(GRANTABLE_SECTIONS, s).not.toContain(s);
  });

  it('has no duplicate sections', () => {
    // Duplicates would double-render the permission checkboxes and make the
    // saved list ambiguous.
    expect(new Set(ALL_SECTIONS).size).toBe(ALL_SECTIONS.length);
  });
});

describe('issueToken / getSession', () => {
  it('round-trips a session', () => {
    const s = getSession(issueToken(staff));
    expect(s).toEqual(staff);
  });

  it('treats the raw admin password as the owner', () => {
    const s = getSession(SECRET);
    expect(s?.owner).toBe(true);
    expect(s?.perms).toEqual(ALL_SECTIONS);
  });

  it('treats the raw developer password as the developer', () => {
    process.env.DEVELOPER_PASSWORD = 'dev-password';
    const s = getSession('dev-password');
    expect(s?.owner).toBe(false);
    expect(s?.perms).toEqual(DEV_SECTIONS);
    expect(s?.name).toBe('Developer');
    delete process.env.DEVELOPER_PASSWORD;
  });

  it('gives the developer NOTHING beyond those two sections', () => {
    // Not a superset of the owner — a disjoint role. In particular it must not
    // reach Users, or the developer login becomes a way to mint owner-level
    // accounts and the separation is decorative.
    process.env.DEVELOPER_PASSWORD = 'dev-password';
    for (const s of ALL_SECTIONS) expect(hasPerm('dev-password', s), s).toBe(false);
    expect(isOwner(headers({ 'x-admin-key': 'dev-password' }))).toBe(false);
    delete process.env.DEVELOPER_PASSWORD;
  });

  it('tolerates whitespace around the stored developer password', () => {
    // 🔴 Reported live: the correct password came back "Incorrect password".
    // Vercel's environment-variable field keeps a trailing newline if you paste
    // one, and the UI does not show it — so an exact byte comparison fails on a
    // value that looks right everywhere you can look at it.
    for (const stored of ['dev-password\n', ' dev-password', 'dev-password  ', '\tdev-password\n']) {
      process.env.DEVELOPER_PASSWORD = stored;
      expect(getSession('dev-password')?.name, JSON.stringify(stored)).toBe('Developer');
    }
    delete process.env.DEVELOPER_PASSWORD;
  });

  it('does not turn whitespace alone into a valid developer password', () => {
    // Trimming must not make a blank variable openable — that would be an
    // unset var granting access, the exact inversion of the closed default.
    for (const blank of [' ', '\n', '\t\t', '   \n ']) {
      process.env.DEVELOPER_PASSWORD = blank;
      expect(getSession(blank), JSON.stringify(blank)).toBeNull();
      expect(getSession(''), JSON.stringify(blank)).toBeNull();
    }
    delete process.env.DEVELOPER_PASSWORD;
  });

  it('is closed when DEVELOPER_PASSWORD is unset', () => {
    // A variable that grants something must default to granting nothing. The
    // empty string in particular: an unset var read as '' would otherwise make
    // an empty password a valid developer login.
    delete process.env.DEVELOPER_PASSWORD;
    for (const k of ['', 'undefined', 'null', 'dev-password']) {
      const s = getSession(k);
      expect(s?.name, k).not.toBe('Developer');
    }
    process.env.DEVELOPER_PASSWORD = '';
    expect(getSession('')).toBeNull();
    delete process.env.DEVELOPER_PASSWORD;
  });

  it('lets the owner password win if both are set to the same value', () => {
    // Checked owner-first, so a misconfiguration can only widen access, never
    // take the owner's own admin away from them.
    process.env.DEVELOPER_PASSWORD = SECRET;
    const s = getSession(SECRET);
    expect(s?.owner).toBe(true);
    delete process.env.DEVELOPER_PASSWORD;
  });

  it('rejects an empty or missing key', () => {
    expect(getSession(null)).toBeNull();
    expect(getSession('')).toBeNull();
    expect(isAdminKey(null)).toBe(false);
  });

  it('rejects a tampered signature', () => {
    const token = issueToken(staff);
    const [payload, sig] = token.split('.');
    expect(getSession(`${payload}.${sig.slice(0, -1)}x`)).toBeNull();
  });

  it('rejects a tampered payload, even one that only flips owner', () => {
    // The attack this stops: decode the payload, set owner:true, re-encode.
    // The signature no longer matches, so the whole token is void.
    const token = issueToken(staff);
    const sig = token.split('.')[1];
    const forged = Buffer.from(JSON.stringify({ ...staff, owner: true, exp: Date.now() + 1000 }))
      .toString('base64url');
    expect(getSession(`${forged}.${sig}`)).toBeNull();
  });

  it('rejects an expired token', () => {
    expect(getSession(issueToken(staff, -1))).toBeNull();
  });

  it('rejects a token signed under a previous password', () => {
    // Rotating ADMIN_PASSWORD must log everyone out — that is the only way to
    // revoke a stolen token, since nothing about them is stored server-side.
    const token = issueToken(staff);
    process.env.ADMIN_PASSWORD = 'rotated';
    expect(getSession(token)).toBeNull();
  });

  it('verifies nothing when ADMIN_PASSWORD is unset', () => {
    // A preview deploy that forgot the var must be closed, not open. Signing
    // throws rather than using an empty key, and verification refuses
    // everything — including the string 'undefined', which is what an unset
    // var interpolates to.
    delete process.env.ADMIN_PASSWORD;
    expect(() => issueToken(staff)).toThrow();
    expect(() => createResetToken('a@b.com')).toThrow();
    for (const k of ['undefined', 'null', '', 'anything']) {
      expect(getSession(k), k).toBeNull();
    }
  });

  it('survives junk in the key slot without throwing', () => {
    // The value comes straight off a request header.
    for (const junk of ['.', 'a.b', 'not-a-token', '...', '%%%.%%%', 'x'.repeat(5000)]) {
      expect(() => getSession(junk), junk).not.toThrow();
      expect(getSession(junk), junk).toBeNull();
    }
  });
});

describe('hasPerm / requirePerm / isOwner', () => {
  it('grants an owner every section', () => {
    const owner = issueToken({ ...staff, owner: true, perms: [] });
    for (const s of ALL_SECTIONS) expect(hasPerm(owner, s), s).toBe(true);
  });

  it('does NOT grant an owner a developer section', () => {
    // 🔴 The whole mechanism. Shipping and Errors are developer surfaces the
    // owner deliberately does not see, and `owner` is a wildcard everywhere
    // else — so the exception has to hold here, in the function every
    // /api/admin route trusts. Hiding the tab in the panel is cosmetic; these
    // routes run with the service key.
    const owner = issueToken({ ...staff, owner: true, perms: ALL_SECTIONS });
    for (const s of DEV_SECTIONS) expect(hasPerm(owner, s), s).toBe(false);
    // ...and the raw admin password, which is the other way to be the owner.
    for (const s of DEV_SECTIONS) expect(hasPerm(SECRET, s), s).toBe(false);
  });

  it('grants a developer section to the developer session', () => {
    // The way in: the DEVELOPER_PASSWORD login issues exactly this session.
    const dev = issueToken({ ...staff, owner: false, perms: [...DEV_SECTIONS] });
    for (const s of DEV_SECTIONS) expect(hasPerm(dev, s), s).toBe(true);
    // ...and holding them grants nothing else.
    expect(hasPerm(dev, 'orders')).toBe(false);
    expect(hasPerm(dev, 'users')).toBe(false);
  });

  it('keeps developer sections out of ALL_SECTIONS', () => {
    // Not decoration: the owner's session carries `perms: ALL_SECTIONS`, so
    // anything listed there is reachable by the owner however hasPerm is
    // written. Adding one to that array would silently undo the exception above.
    for (const s of DEV_SECTIONS) expect(ALL_SECTIONS, s).not.toContain(s);
  });

  it('grants a staff admin only their listed sections', () => {
    const token = issueToken(staff);
    expect(hasPerm(token, 'orders')).toBe(true);
    expect(hasPerm(token, 'products')).toBe(false);
    expect(hasPerm(token, 'users')).toBe(false);
  });

  it('denies everything without a key', () => {
    expect(hasPerm(null, 'orders')).toBe(false);
    expect(hasPerm('', 'orders')).toBe(false);
  });

  it('reads the key off the x-admin-key header', () => {
    const req = headers({ 'x-admin-key': issueToken(staff) });
    expect(requirePerm(req, 'orders')).toBe(true);
    expect(requirePerm(req, 'products')).toBe(false);
    expect(requirePerm(headers({}), 'orders')).toBe(false);
  });

  it('isOwner is not satisfied by a staff admin holding every permission', () => {
    // The Users tab checks isOwner, not hasPerm('users'). A staff admin whose
    // perms list somehow contained 'users' still must not pass.
    const everything = issueToken({ ...staff, perms: ALL_SECTIONS, owner: false });
    expect(hasPerm(everything, 'users')).toBe(true);
    expect(isOwner(headers({ 'x-admin-key': everything }))).toBe(false);
    expect(isOwner(headers({ 'x-admin-key': SECRET }))).toBe(true);
    expect(isOwner(headers({}))).toBe(false);
  });
});

describe('hashPassword / verifyPassword', () => {
  it('verifies the right password and rejects the wrong one', () => {
    const stored = hashPassword('correct horse');
    expect(verifyPassword('correct horse', stored)).toBe(true);
    expect(verifyPassword('Correct horse', stored)).toBe(false);
    expect(verifyPassword('', stored)).toBe(false);
  });

  it('salts, so the same password hashes differently every time', () => {
    // Otherwise the hashes themselves reveal which admins share a password.
    expect(hashPassword('same')).not.toBe(hashPassword('same'));
  });

  it('returns false rather than throwing on a malformed stored value', () => {
    // An empty or legacy-format column must fail closed, not 500 the login.
    for (const bad of ['', ':', 'nosalt', 'salt:', ':dk', 'salt:zzzz', 'a:b:c']) {
      expect(verifyPassword('pw', bad), bad).toBe(false);
    }
    expect(verifyPassword('pw', null as unknown as string)).toBe(false);
  });
});

describe('createResetToken / tokenSignature', () => {
  it('produces a token whose signature half is a stable id', () => {
    const token = createResetToken('a@b.com');
    expect(tokenSignature(token)).toBe(token.split('.')[1]);
    expect(tokenSignature(token)).toBeTruthy();
  });

  it('returns null when there is no signature to record', () => {
    // Single-use tracking keys on this; a null must not be stored as a
    // matching-anything id.
    expect(tokenSignature('nodot')).toBeNull();
    expect(tokenSignature('')).toBeNull();
    expect(tokenSignature('payload.')).toBeNull();
  });

  it('gives two resets distinct signatures', () => {
    expect(tokenSignature(createResetToken('a@b.com')))
      .not.toBe(tokenSignature(createResetToken('c@d.com')));
  });
});

describe('clientIp', () => {
  it('prefers x-real-ip', () => {
    expect(clientIp(headers({ 'x-real-ip': ' 1.2.3.4 ', 'x-forwarded-for': '9.9.9.9' })))
      .toBe('1.2.3.4');
  });

  it('takes the LAST x-forwarded-for entry', () => {
    // The first entry is whatever the client claimed. Taking it would let one
    // attacker present a fresh IP per request and never hit a rate limit.
    expect(clientIp(headers({ 'x-forwarded-for': '1.1.1.1, 2.2.2.2, 3.3.3.3' })))
      .toBe('3.3.3.3');
  });

  it('ignores empty entries in the chain', () => {
    expect(clientIp(headers({ 'x-forwarded-for': '1.1.1.1, , ' }))).toBe('1.1.1.1');
  });

  it('falls back to a constant, so unknown callers share one bucket', () => {
    // Sharing is the safe direction: it throttles them collectively rather
    // than giving each anonymous caller its own fresh allowance.
    expect(clientIp(headers({}))).toBe('unknown');
    expect(clientIp(headers({ 'x-forwarded-for': '  ,  ' }))).toBe('unknown');
  });
});
