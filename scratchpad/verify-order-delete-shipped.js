// Can a cancelled order that HAS a shipping label actually be deleted?
//
// Asked for 2026-11-04: "need to still be able to delete an order that has a
// shipping label printed for it". It used to be blocked outright and the row
// showed "Kept (has a shipping #)" with no button at all.
//
// 🔴 The one thing only a browser can answer: what the DELETE request body
// actually carries. `confirmShipping` is what the server gates on, and a
// static test can see the panel's source but not that the flag survives the
// dialog, the fetch and JSON.stringify. So every case below reads the real
// request off the wire.
//
// 🔴 And the trap every browser check in this repo has hit: with no Supabase
// here an unstubbed run renders an EMPTY Orders tab and every assertion passes
// vacuously. The list is stubbed and the script FAILS if the row it is driving
// did not render.
//
//   PORT=3231 PW_CHROMIUM_PATH=/opt/pw-browsers/chromium \
//     node scratchpad/verify-order-delete-shipped.js
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3231;

let orders = [];
let deleteBodies = [];

const line = s => console.log(s);
let bad = 0;
function check(ok, label, detail) {
  line(`  ${ok ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) bad++;
  return ok;
}

const base = {
  payment_status: 'pending', fulfillment_status: 'cancelled',
  email: 'a@example.com', name: 'A Buyer', total: 42, subtotal: 40,
  created_at: new Date().toISOString(), items: [],
};

(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const page = await b.newPage({ viewport: { width: 1440, height: 900 } });

  await page.addInitScript(() => {
    sessionStorage.setItem('7oh_admin_key', 'x');
    sessionStorage.setItem('7oh_admin_owner', '1');
    sessionStorage.setItem('7oh_admin_perms', JSON.stringify(['overview', 'orders']));
  });

  // ⚠️ Playwright tries the LAST-registered route first, so the catch-all goes
  // on before the /orders stub or it swallows it and the table renders empty.
  await page.route('**/api/**', r => r.fulfill({ json: {} }));
  // ⚠️ Orders is `/api/orders`, NOT `/api/admin/orders`.
  await page.route('**/api/orders**', async r => {
    const req = r.request();
    if (req.method() === 'DELETE') {
      const body = JSON.parse(req.postData() || '{}');
      deleteBodies.push(body);
      const ids = new Set(body.ids || []);
      orders = orders.filter(o => !ids.has(o.id));
      return r.fulfill({ json: { deleted: ids.size, refused: [], couponsFreed: 0 } });
    }
    return r.fulfill({ json: { orders, total: orders.length, truncated: false } });
  });

  const gotoOrders = async () => {
    // about:blank first: navigating to the same url-with-hash is a FRAGMENT
    // navigation, so React never remounts and stale UI is read as this step's
    // own result.
    await page.goto('about:blank');
    await page.goto(`http://127.0.0.1:${PORT}/admin#orders`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('text=ORD-', { timeout: 15000 });
  };

  // ── 1. A cancelled order WITH a label now offers Delete ────────────────────
  line('\n1. cancelled + shipping label');
  orders = [{ ...base, id: 'o1', order_number: 'ORD-SHIPPED', tracking_number: '520726276105', label_txn: 'shp_1', label_refund: 'success' }];
  deleteBodies = [];
  await gotoOrders();

  const row = page.locator('div', { hasText: 'ORD-SHIPPED' });
  check(await row.count() > 0, 'the stubbed row rendered at all (else everything below is vacuous)');

  const delBtn = page.getByRole('button', { name: 'Delete', exact: true });
  check(await delBtn.count() === 1, 'Delete button is offered on the shipped row', `${await delBtn.count()} found`);
  check(!(await page.getByText('Kept (has a shipping #)').count()), 'the old "Kept" block is gone');
  check(await page.getByText('Has a shipping #').count() === 1, 'the row still SAYS it had a label');

  // ── 2. The dialog names the order and its postage ─────────────────────────
  line('\n2. the confirm dialog');
  let dialogText = '';
  page.once('dialog', async d => { dialogText = d.message(); await d.accept(); });
  await delBtn.first().click();
  await page.waitForTimeout(800);

  check(/ORD-SHIPPED/.test(dialogText), 'names the order');
  check(/520726276105/.test(dialogText), 'names the tracking number, so it can be checked against the row');
  check(/refunded/i.test(dialogText), 'says what became of the postage');
  check(/CANNOT be undone/.test(dialogText), 'still says it is irreversible');
  check(/does not refund anything/i.test(dialogText), 'is explicit that deleting refunds nothing further');

  // ── 3. The request actually carries the confirmation ──────────────────────
  line('\n3. the DELETE that left the browser');
  const sent = deleteBodies[0] || {};
  check(deleteBodies.length === 1, 'exactly one DELETE was sent', `${deleteBodies.length}`);
  check(JSON.stringify(sent.ids) === JSON.stringify(['o1']), 'carries the right id', JSON.stringify(sent.ids));
  check(sent.confirmShipping === true, 'carries confirmShipping: true', JSON.stringify(sent.confirmShipping));

  // ── 4. An UNshipped order must NOT carry the flag ─────────────────────────
  // A flag every delete carries is not an acknowledgement, and the server-side
  // check it feeds becomes decorative.
  line('\n4. a cancelled order with NO label');
  orders = [{ ...base, id: 'o2', order_number: 'ORD-PLAIN' }];
  deleteBodies = [];
  await gotoOrders();

  check(await page.getByText('Has a shipping #').count() === 0, 'no shipping marker on a plain row');
  let plainDialog = '';
  page.once('dialog', async d => { plainDialog = d.message(); await d.accept(); });
  await page.getByRole('button', { name: 'Delete', exact: true }).first().click();
  await page.waitForTimeout(800);

  check(!/shipping label/i.test(plainDialog), 'dialog says nothing about a label');
  const plain = deleteBodies[0] || {};
  check(!('confirmShipping' in plain), 'confirmShipping is ABSENT, not false', JSON.stringify(plain));

  // ── 5. Cancelling the dialog sends nothing ────────────────────────────────
  line('\n5. declining the dialog');
  orders = [{ ...base, id: 'o3', order_number: 'ORD-NOPE', tracking_number: '999' }];
  deleteBodies = [];
  await gotoOrders();
  page.once('dialog', async d => { await d.dismiss(); });
  await page.getByRole('button', { name: 'Delete', exact: true }).first().click();
  await page.waitForTimeout(800);
  check(deleteBodies.length === 0, 'no request at all when the admin says no', `${deleteBodies.length} sent`);

  // ── 6. An UNCANCELLED order is still not deletable, label or not ──────────
  // The stock argument is untouched: deleting a pending order strands its
  // reservation for ever, and no dialog may buy that.
  line('\n6. an unfulfilled order');
  orders = [{ ...base, id: 'o4', order_number: 'ORD-LIVE', fulfillment_status: 'unfulfilled' }];
  await gotoOrders();
  check(await page.getByRole('button', { name: 'Delete', exact: true }).count() === 0,
    'no Delete button on an order that is not cancelled');

  line(`\n${bad ? `✗ ${bad} FAILED` : '✓ all passed'}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
