import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { ADMIN_ROLES, CUSTOM_ROLE, permsForRole, roleFor, roleHelp, roleLabel } from './adminRoles';
import { ALL_SECTIONS, DEV_SECTIONS, GRANTABLE_SECTIONS } from './adminSections';

const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

describe('a role can never widen the permission model', () => {
  it('🔴 grants nothing outside GRANTABLE_SECTIONS', () => {
    // The whole safety property. A role is a shortcut for ticking boxes; if a
    // preset could name a section the tick list does not offer, this file would
    // quietly become a second place where "what may be granted" is decided,
    // and the exclusions below would stop being exclusions.
    for (const r of ADMIN_ROLES) {
      for (const s of permsForRole(r.id)) {
        expect(GRANTABLE_SECTIONS).toContain(s);
      }
    }
  });

  it('🔴 no role grants `users`', () => {
    // An account that can edit permissions can grant itself everything, which
    // makes every other restriction decorative. Including Manager, which is
    // deliberately NOT the owner.
    for (const r of ADMIN_ROLES) expect(permsForRole(r.id)).not.toContain('users');
  });

  it('🔴 no role grants a developer section', () => {
    // DEV_SECTIONS are reachable only with DEVELOPER_PASSWORD and are not
    // grantable to anybody — `sectionAllowed()` skips the `owner ||` shortcut
    // for them on purpose.
    for (const r of ADMIN_ROLES) {
      for (const d of DEV_SECTIONS) expect(permsForRole(r.id)).not.toContain(d);
    }
  });

  it('🔴 DECLARES nothing ungrantable either', () => {
    // The filter above makes a bad preset harmless at runtime — which is why
    // the three tests above pass even against a role that literally names
    // `users` (verified by mutation). That is the filter working, and it is
    // also why the raw declarations need their own check: a preset naming an
    // ungrantable section is a mistake about what the role is FOR, and it
    // would sit in the file indefinitely with every test green.
    for (const r of ADMIN_ROLES) {
      for (const s of r.sections) expect(GRANTABLE_SECTIONS).toContain(s);
    }
  });

  it('🔴 the FILTER holds for a preset that names one anyway', () => {
    // Mutation guard, and the only test that can catch the filter being
    // deleted: every shipped role is already clean, so today's data cannot
    // exercise it. The filter exists for the NEXT edit, so the test supplies
    // one.
    ADMIN_ROLES.push({ id: '__probe', label: 'Probe', help: 'test only', sections: ['orders', 'users', ...DEV_SECTIONS] });
    try {
      expect(permsForRole('__probe')).toEqual(['orders']);
    } finally {
      ADMIN_ROLES.pop();
    }
  });

  it('Manager is every grantable section and no more', () => {
    // Built from GRANTABLE_SECTIONS itself, so it picks up a newly-grantable
    // section on its own — correct — while still never reaching the two
    // exclusions.
    expect(permsForRole('manager')).toEqual(expect.arrayContaining(['orders']));
    expect(permsForRole('manager')).toHaveLength(GRANTABLE_SECTIONS.length);
  });

  it('is filtered in the source, not merely by how the lists happen to read', () => {
    const src = noComments(readFileSync(new URL('./adminRoles.ts', import.meta.url), 'utf8'));
    expect(src).toContain('GRANTABLE_SECTIONS.includes');
  });
});

describe('the role is derived from perms', () => {
  it('reads a preset back off the ticks', () => {
    for (const r of ADMIN_ROLES) expect(roleFor(permsForRole(r.id))).toBe(r.id);
  });

  it('ignores order and duplicates — perms is a set stored as an array', () => {
    const fulfilment = permsForRole('fulfilment');
    expect(roleFor([...fulfilment].reverse())).toBe('fulfilment');
    expect(roleFor([...fulfilment, ...fulfilment])).toBe('fulfilment');
  });

  it('🔴 reports Custom rather than snapping to the nearest role', () => {
    // Every staff account predating this screen has hand-ticked permissions and
    // most will not match a preset. Rounding those to "Fulfilment" would change
    // what somebody can see, silently, on a screen they did not open.
    expect(roleFor(['orders'])).toBe(CUSTOM_ROLE);
    expect(roleFor([...permsForRole('fulfilment'), 'blog'])).toBe(CUSTOM_ROLE);
    expect(roleFor([])).toBe(CUSTOM_ROLE);
    expect(roleLabel(CUSTOM_ROLE)).toBe('Custom');
  });

  it('a superset of a role is NOT that role', () => {
    // Mutation guard: `every` instead of set-equality would report a manager as
    // "Fulfilment", i.e. understate what the account can reach — the direction
    // that matters, since the label is what the owner audits by.
    const wider = [...permsForRole('fulfilment'), 'campaigns', 'subscribers'];
    expect(roleFor(wider)).toBe(CUSTOM_ROLE);
  });

  it('ignores a stored permission that is no longer grantable', () => {
    // A section removed from ALL_SECTIONS leaves stale strings in old rows.
    // Counting them would make an otherwise-Fulfilment account read as Custom
    // for ever, with nothing on screen explaining why.
    expect(roleFor([...permsForRole('support'), 'content'])).toBe('support');
  });

  it('there is no stored role column to drift from the ticks', () => {
    const route = readFileSync(new URL('../app/api/admin/users/route.ts', import.meta.url), 'utf8');
    expect(noComments(route)).not.toContain('role');
    const sql = readFileSync(new URL('../../supabase/migrations/2026_07_admin_users.sql', import.meta.url), 'utf8');
    expect(sql).not.toContain('role');
  });
});

describe('every role is usable', () => {
  it('has a distinct id, a label and a help line', () => {
    const ids = ADMIN_ROLES.map(r => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain(CUSTOM_ROLE);
    for (const r of ADMIN_ROLES) {
      expect(r.label.trim().length).toBeGreaterThan(0);
      expect(roleHelp(r.id).trim().length).toBeGreaterThan(0);
      // A role granting nothing is a picker entry that does nothing.
      expect(permsForRole(r.id).length).toBeGreaterThan(0);
    }
  });

  it('no two roles grant the same set', () => {
    const seen = ADMIN_ROLES.map(r => permsForRole(r.id).slice().sort().join(','));
    expect(new Set(seen).size).toBe(seen.length);
  });

  it('an unknown id grants nothing and reads as Custom', () => {
    expect(permsForRole('nope')).toEqual([]);
    expect(roleLabel('nope')).toBe('Custom');
    expect(roleHelp('nope')).toBe('');
  });
});

describe('the Users screen', () => {
  const src = readFileSync(new URL('../app/admin/page.tsx', import.meta.url), 'utf8');
  const code = noComments(src);

  it('offers the picker on the new-user form and on every row', () => {
    expect(code).toContain('permsForRole(r)');
    expect(code).toContain('applyRole(u, e.target.value)');
    expect(code).toContain('roleLabel(roleFor(u.perms))');
  });

  it('🔴 REPLACES the tick list rather than adding to it', () => {
    // A role answers "what does this person do". Merging would leave sections
    // ticked that the label no longer describes, so the badge on the row would
    // be a lie about the row directly under it.
    expect(code).toMatch(/savePerms\(u, permsForRole\(role\)\)/);
  });

  it('never writes Custom as a selection', () => {
    // It is a readout. Selecting it would have to mean "leave the ticks alone",
    // i.e. a menu entry that does nothing.
    expect(code).toContain("if (role === CUSTOM_ROLE) return;");
  });

  it('holds no role state — it is read off perms at render', () => {
    // A second copy is what could disagree with the ticks. Same reason there is
    // no column.
    expect(code).not.toMatch(/useState[^\n]*\brole\b/i);
    expect(code).toContain('const formRole = roleFor(form.perms)');
  });
});

describe('USER_SECTIONS is the tick list and must match what the API grants', () => {
  it('🔴 offers exactly the grantable sections', () => {
    // The screen's list is hand-maintained and the API filters against
    // GRANTABLE_SECTIONS. A section in one and not the other is silent: added
    // to ALL_SECTIONS only, it is grantable by a crafted request and invisible
    // here; added here only, ticking it saves nothing and the box springs back
    // on reload, which reads as a broken button.
    const src = readFileSync(new URL('../app/admin/page.tsx', import.meta.url), 'utf8');
    const m = src.match(/const USER_SECTIONS: \[string, string\]\[\] = \[([\s\S]*?)\];/);
    expect(m).toBeTruthy();
    const ids = [...m![1].matchAll(/\['([a-z]+)'\s*,/g)].map(x => x[1]);
    expect(ids.slice().sort()).toEqual(GRANTABLE_SECTIONS.slice().sort());
    expect(ALL_SECTIONS).toContain('users');
  });
});
