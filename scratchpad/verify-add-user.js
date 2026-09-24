// Does "+ Add user" in /admin → Users actually work?
//
// 🔴 The trap every browser check in this repo has hit: with no Supabase in the
// sandbox an unstubbed run renders an empty Users tab and every assertion
// passes vacuously. So the list and the writes are stubbed, and the script
// FAILS if the form it is driving did not render.
//
//   PORT=3223 PW_CHROMIUM_PATH=… node scratchpad/verify-add-user.js
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3223;

let existing = [];
let posted = [];
let patched = [];
let nextPostReply = null;

const line = s => console.log(s);
let bad = 0;
function check(ok, label, detail) {
  line(`  ${ok ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) bad++;
  return ok;
}

(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const page = await b.newPage({ viewport: { width: 1280, height: 900 } });

  await page.addInitScript(() => {
    sessionStorage.setItem('7oh_admin_key', 'x');
    sessionStorage.setItem('7oh_admin_owner', '1');
    sessionStorage.setItem('7oh_admin_perms', JSON.stringify(['overview','orders','messages','customers','products','promotions','reviews','blog','emails','campaigns','reports','subscribers','loyalty','users']));
  });

  // ⚠️ Playwright tries the LAST-registered route first, so the catch-all goes
  // on before the /users stub or it swallows it and the list renders empty.
  await page.route('**/api/**', r => r.fulfill({ json: {} }));
  await page.route('**/api/admin/users**', async r => {
    const m = r.request().method();
    if (m === 'GET') return r.fulfill({ json: { users: existing } });
    const body = JSON.parse(r.request().postData() || '{}');
    if (m === 'POST') {
      posted.push(body);
      if (nextPostReply) { const x = nextPostReply; nextPostReply = null; return r.fulfill(x); }
      const u = { id: 'u' + (existing.length + 1), email: body.email, name: body.name,
        perms: body.perms || [], active: true, created_at: '2026-09-24T00:00:00Z' };
      existing = [...existing, u];
      return r.fulfill({ json: { user: u } });
    }
    if (m === 'PATCH') { patched.push(body); return r.fulfill({ json: { ok: true } }); }
    return r.fulfill({ json: { ok: true } });
  });

  // ⚠️ Waits for the SECTION, never a fixed timeout — the panel hydrates, reads
  // its session and only then renders Users. A 900ms wait reported the form as
  // missing entirely on the first draft of this script.
  const open = async () => {
    // ⚠️ about:blank first. Navigating to the SAME url-with-hash is a fragment
    // navigation — the document is not reloaded and React never remounts — so
    // a notice set by an earlier step stayed on screen and the next step read
    // it as its own result. That cost a false failure here.
    await page.goto('about:blank');
    await page.goto(`http://localhost:${PORT}/admin#users`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Users & access' }).waitFor({ timeout: 20000 });
    await page.waitForTimeout(300);
  };
  const openForm = async () => {
    await open();
    await page.locator('button', { hasText: '+ Add user' }).first().click();
    await page.locator('.card:has(h3) input').first().waitFor({ timeout: 5000 });
  };
  const inputs = () => page.locator('.card:has(h3) input');
  const addBtn = () => page.locator('button', { hasText: /^Add user$/ });

  // ── 1. the form renders ─────────────────────────────────────────────────
  line('\n1. The Add user form');
  await open();
  if (!check(await page.locator('button', { hasText: '+ Add user' }).count() > 0, 'the "+ Add user" button is on screen')) {
    line('\n✗ form never rendered — nothing below is measurable'); await b.close(); process.exit(1);
  }
  await openForm();
  check(await inputs().count() === 3, 'email / name / password inputs render', `${await inputs().count()} inputs`);

  // 🔑 The temp password stays VISIBLE on purpose — the owner reads it back to
  // the person it is for, and masking it produces a typo nobody can check. What
  // it must NOT do is look like a credential field to the browser, or Chrome
  // fills the admin's own saved password into it and then offers to save the
  // temp one over that.
  const pw = inputs().nth(2);
  check(await pw.getAttribute('type') !== 'password', 'the temp password stays readable');
  check(await pw.getAttribute('autocomplete') === 'new-password',
    '…but the browser will not autofill or save it',
    `autocomplete=${await pw.getAttribute('autocomplete') ?? 'UNSET'}`);

  // ── 2. what the Role picker opens on ────────────────────────────────────
  line('\n2. The Role picker on a blank form');
  const sel = page.locator('.card:has(h3) select').first();
  const value = await sel.inputValue();
  const opts = await sel.locator('option').allTextContents();
  line(`     value=${JSON.stringify(value)}  options=${JSON.stringify(opts)}`);
  check(value === '' && /Choose a role/.test(opts[0] || ''),
    'a blank form opens on "Choose a role…", not on "Custom"',
    value === 'custom' ? 'it says Custom, which claims a choice nobody made' : '');

  // ── 3. the obvious path: three fields, no role, press Add ───────────────
  //
  // ⚠️ REWRITTEN 2026-09-24, in the same change that fixed it. This step used
  // to assert the POST went out and merely warn about `perms: []`; the
  // behaviour it described is now refused, so the old assertion would have gone
  // red against correct code. The property it exists for is unchanged and
  // stronger: pressing Add with no sections must not create the account.
  line('\n3. Add user with NO role picked');
  posted = [];
  await inputs().nth(0).fill('andrew@example.com');
  await inputs().nth(1).fill('Andrew');
  await inputs().nth(2).fill('hunter2xyz');
  await addBtn().click();
  await page.waitForTimeout(600);
  check(posted.length === 0, 'nothing is created',
    posted.length ? `POSTed ${JSON.stringify(posted[0])}` : '');
  check(await page.locator('text=tick at least one section').count() > 0, 'and the owner is told why');
  check(await addBtn().count() > 0, 'the form stays open, so the typing is not lost');

  // ── 4. picking a role and saving ────────────────────────────────────────
  line('\n4. Pick a role, then Add');
  await sel.selectOption('fulfilment');
  await page.waitForTimeout(200);
  const ticked = await page.locator('.card:has(h3) button', { hasText: '✓' }).count();
  check(ticked > 0, 'the role ticks its sections', `${ticked} ticked`);
  await addBtn().click();
  await page.waitForTimeout(700);
  const p = posted[0];
  line(`     POST body: ${JSON.stringify(p)}`);
  check(!!p && (p.perms || []).length > 0, 'the account is created WITH sections');
  check(await page.locator('.card', { hasText: 'andrew@example.com' }).count() > 0, 'the new user appears in the list');

  // ── 5. what a zero-section account actually sees ────────────────────────
  //
  // Reachable by every account created before this change, so the screen has to
  // read honestly even though the form can no longer make a new one.
  line('\n5. Signing in as an account with NO sections');
  const p2 = await b.newPage({ viewport: { width: 1280, height: 900 } });
  await p2.addInitScript(() => {
    sessionStorage.setItem('7oh_admin_key', 'x');
    sessionStorage.setItem('7oh_admin_owner', '0');
    sessionStorage.setItem('7oh_admin_perms', '[]');
  });
  await p2.route('**/api/**', r => r.fulfill({ json: {} }));
  await p2.goto(`http://localhost:${PORT}/admin`, { waitUntil: 'domcontentloaded' });
  await p2.waitForTimeout(1500);
  const navItems = await p2.locator('.admin-nav button').count();
  const body = (await p2.locator('.admin-content').innerText().catch(() => '')) || '';
  line(`     sidebar items: ${navItems}`);
  line(`     says: ${JSON.stringify(body.replace(/\s+/g, ' ').trim().slice(0, 150))}`);
  check(!/from the sidebar/i.test(body) || navItems > 0,
    'it does not tell them to pick from a sidebar that is empty');
  check(/no sections/i.test(body) || navItems > 0, 'it says what is actually wrong');
  // The concealment rule: nothing an owner or staff member reaches may hint
  // that a developer role exists.
  check(!/developer/i.test(body), 'and still names no developer role');
  await p2.screenshot({ path: 'scratchpad/add-user-noperms.png' });
  await p2.close();

  // ── 6. duplicate email ──────────────────────────────────────────────────
  line('\n6. Duplicate email');
  await openForm();
  nextPostReply = { status: 400, json: { error: 'A user with that email already exists.' } };
  await inputs().nth(0).fill('andrew@example.com');
  await inputs().nth(2).fill('hunter2xyz');
  await page.locator('.card:has(h3) select').first().selectOption('fulfilment');
  await addBtn().click();
  await page.waitForTimeout(700);
  check(await page.locator('text=already exists').count() > 0, 'the error is shown to the owner');
  check(await addBtn().count() > 0, 'the form stays open');

  // ── 7. a permission change the server REFUSES ───────────────────────────
  line('\n7. A permission change the server refuses');
  existing = [{ id: 'u1', email: 'andrew@example.com', name: 'Andrew', perms: ['orders'], active: true, created_at: '2026-09-24T00:00:00Z' }];
  await page.unroute('**/api/admin/users**');
  await page.route('**/api/admin/users**', async r => {
    if (r.request().method() === 'GET') return r.fulfill({ json: { users: existing } });
    return r.fulfill({ status: 403, json: { error: 'Forbidden' } });
  });
  await open();
  const chip = page.locator('.card button', { hasText: 'Products' }).first();
  if (await chip.count()) {
    await chip.click();
    await page.waitForTimeout(700);
    const stuck = (await chip.textContent() || '').includes('✓');
    check(!stuck, 'the tick rolls back instead of looking saved',
      stuck ? 'it stays ticked and springs back on the next reload' : '');
    // ⚠️ Read the header block's text rather than `text=Forbidden`. The notice
    // renders in the section header beside "+ Add user", and a bare text
    // locator reported it missing while a screenshot showed it plainly there.
    const hdr = await page.locator('h2:has-text("Users & access")').locator('..').innerText();
    check(/forbidden|could not/i.test(hdr), 'and the refusal is reported', hdr.replace(/\s+/g, ' ').trim());
  } else {
    line('     (no Products chip — skipped)'); bad++;
  }

  line(bad ? `\n✗ ${bad} problem(s)` : '\n✓ everything checks out');
  await b.close();
  process.exit(bad ? 1 : 0);
})();
