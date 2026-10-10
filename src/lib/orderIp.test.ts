// 🔴 THE IP ON AN ORDER — where it comes from, where it is written, and the two
// places writing it would have been catastrophic.
//
// Asked for 2026-10-10. An address was reported as being used to spam the
// store and nothing could answer "from where": `orders` held no IP at all, and
// the only ones the system had were the rate limiter's `order:<ip>` keys, which
// `prune_rate_limits()` deletes after a day.
//
// Every assertion below is a defect that is silent in production:
//   - taken from the body → the one field anybody acts on is attacker-supplied
//   - put in the INSERT   → every checkout 500s until the migration is applied
//   - folded into the attribution UPDATE → attribution silently stops recording
//   - 'unknown' stored     → a fake address that somebody eventually bans
//   - failure unreported   → the column is empty on exactly the orders that
//                            needed it, discovered during the next incident
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const SRC = new URL('../', import.meta.url);
const read = (rel: string) => readFileSync(new URL(rel, SRC), 'utf8');

/** This file's subject is explained at length in comments that name every
 *  pattern the assertions look for — `client_ip`, `insert`, the scope string.
 *  Matching raw source reads the explanation as the thing explained, which is
 *  the `noComments()` rule this repo has now recorded nine times. */
const noComments = (s: string) =>
  s.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/**
 * Slice between two anchors, asserting BOTH were found and that the window is
 * small enough to be the thing meant. A missing anchor gives `indexOf` -1 and a
 * slice that silently covers half the file, which then passes against anything
 * — this repo has shipped that exact mistake five times, most recently in
 * `cartCatalog.test.ts`.
 */
function between(src: string, from: string, to: string, max: number) {
  const a = src.indexOf(from);
  expect(a, `anchor not found: ${from}`).toBeGreaterThan(-1);
  const b = src.indexOf(to, a + from.length);
  expect(b, `closing anchor not found: ${to}`).toBeGreaterThan(a);
  const slice = src.slice(a, b);
  expect(slice.length, `window too wide to be ${from}`).toBeLessThan(max);
  return slice;
}

const route = noComments(read('app/api/orders/route.ts'));

describe('the IP is the server\'s observation, never the client\'s claim', () => {
  it('is read from the request, not from the parsed body', () => {
    expect(route).toMatch(/const\s+rawIp\s*=\s*clientIp\(req\)/);
    // The decisive half. `createOrderSchema` is `.passthrough()`, so a request
    // can carry `client_ip` and anything else it likes; the moment the value
    // written came from `body`, this column stops being evidence and becomes a
    // field the spammer fills in themselves.
    expect(
      route,
      'the IP must never be taken from the request body — a hostile client sets it',
    ).not.toMatch(/client_ip:\s*body\.|body\.client_ip|body\.ip\b/);
  });

  it('stores NULL, never the word "unknown"', () => {
    // `clientIp` answers 'unknown' with no usable header. Stored as the literal
    // it reads like an address, groups every unidentifiable order under one
    // value, and is exactly the sort of thing that gets pasted into a firewall.
    expect(route).toMatch(/rawIp\s*===\s*'unknown'\s*\?\s*null\s*:\s*rawIp/);
  });
});

describe('where it is written — the two placements that would have been bugs', () => {
  it('is NOT part of the INSERT', () => {
    // 🔴 The catastrophic one. PostgREST rejects an insert naming a column that
    // does not exist, and this insert IS the order — so until the migration is
    // applied by hand, every checkout on the site would 500.
    const insert = between(route, "from('orders').insert({", '}).select().single()', 1800);
    expect(
      insert,
      'client_ip in the INSERT 500s every checkout until the migration is applied',
    ).not.toMatch(/client_ip/);
  });

  it('is NOT folded into the attribution update', () => {
    // Sharing that statement is the smaller diff and silently takes attribution
    // down with it for as long as the migration is outstanding: PostgREST fails
    // the whole update over the one unknown column.
    const attribution = between(route, 'source: attr.source', "}).eq('id', data.id);", 400);
    expect(attribution).not.toMatch(/client_ip/);
  });

  it('is its own best-effort update, after the insert', () => {
    const idx = route.indexOf("update({ client_ip: orderIp })");
    expect(idx, 'no dedicated client_ip update').toBeGreaterThan(-1);
    // After the insert, or there is no row to update and `data.id` is undefined.
    expect(idx).toBeGreaterThan(route.indexOf("from('orders').insert({"));
    expect(route).toMatch(/if\s*\(data\?\.id\s*&&\s*orderIp\)/);
  });
});

describe('a failed write says so', () => {
  it('reports order.ip_unsaved and names the migration', () => {
    const block = between(route, "update({ client_ip: orderIp })", 'alert: false', 700);
    // ⚠️ Anchored on the GUARD, not on the call text. `if (false) void
    // reportError(…)` leaves every character of the call in place and reports
    // nothing — a mutation that survived the first run here, and the same one
    // `shippedEmail.test.ts` already records (`const emailed = false && await
    // sendShippedEmail(…)`). What is being pinned is that the report fires when
    // the write failed, which is the condition, not the presence of a string.
    expect(block).toMatch(/if\s*\(ipErr\)\s*void\s+reportError\('order\.ip_unsaved'/);
    expect(block).toMatch(/2026_10_order_client_ip\.sql/);
  });

  it('never throws into the request', () => {
    // The money and the stock are committed by this point. A diagnostic that
    // can fail a paid order is worse than no diagnostic — the standing rule
    // `order.total_mismatch` two blocks above follows for the same reason.
    const block = between(route, "update({ client_ip: orderIp })", 'alert: false', 700);
    expect(block).toMatch(/void\s+reportError/);
    expect(block).not.toMatch(/throw|return NextResponse/);
  });

  it('does not alert — it is a row, not mail', () => {
    const block = between(route, "update({ client_ip: orderIp })", '});', 900);
    expect(block).toMatch(/alert:\s*false/);
  });
});

describe('the migration', () => {
  // ⚠️ `--` lines stripped for the same reason the TSX is: this migration's own
  // prose contains `is not null` (in the retention snippet it suggests) and
  // `client_ip`, so a raw match reads the explanation as the thing explained.
  // That assertion failed against perfectly correct source before this.
  const sql = readFileSync(new URL('../supabase/migrations/2026_10_order_client_ip.sql', SRC), 'utf8')
    .replace(/^\s*--.*$/gm, '');

  it('adds the column idempotently and indexes it', () => {
    expect(sql).toMatch(/add column if not exists client_ip text/i);
    // The column exists to answer "what else came from this address", which is
    // a lookup; without the index that is a scan of a growing orders table.
    expect(sql).toMatch(/create index if not exists orders_client_ip_idx/i);
  });

  it('does not invent a value for existing rows', () => {
    // Nothing recorded an IP before this, so every existing row is correctly
    // NULL. A backfill here could only fabricate.
    expect(sql).not.toMatch(/update public\.orders set client_ip\s*=\s*'/i);
    // Narrowed to the column's own constraint, not the words anywhere in the
    // file: NOT NULL here would refuse every order the headers cannot identify.
    expect(sql).not.toMatch(/client_ip\s+text\s+not\s+null/i);
  });
});

describe('the policy says we store it', () => {
  // 🔴 An IP is personal data under PIPEDA. Collecting it without disclosing it
  // is the actual compliance failure — the code change is the easy half. Same
  // rule the GA4 pass had to follow, which is why section 8 promises a date.
  const privacy = noComments(read('app/privacy/page.tsx'));

  it('section 1 names it among what is collected', () => {
    const collect = between(privacy, '1. Information we collect', '2. How we use it', 2000);
    expect(
      collect,
      'the policy must say an IP is stored with the order, not only that analytics see one',
    ).toMatch(/IP address the order was submitted from/i);
  });

  it('section 2 states the purpose and bounds it', () => {
    const use = between(privacy, '2. How we use it', '3. Age verification', 2000);
    expect(use).toMatch(/fraud|abus/i);
    // The bound is the part that makes the claim honest: the moment it is used
    // for profiling or advertising this sentence becomes false.
    expect(use).toMatch(/not used to profile|advertising audience|track you across/i);
  });

  it('the revision date moved', () => {
    // Section 8 promises material changes are noted with a revised date, so a
    // stale date is the one factually false sentence a privacy policy can carry
    // about itself.
    expect(privacy).toMatch(/Last updated: October 2026/);
  });
});

describe('it is readable by a human', () => {
  it('the admin renders the IP on the order', () => {
    // A value that is only ever written is the `inquiries` table again — a
    // table with a writer and no reader fails silently by construction, and
    // this one would be discovered useless at the moment it was needed.
    const admin = noComments(read('app/admin/page.tsx'));
    expect(admin).toMatch(/\{o\.client_ip\s*&&/);
    expect(admin).toMatch(/\{o\.client_ip\}/);
  });

  it('the Order interface declares it', () => {
    // Without the field the mapping is silently absent and the row never
    // renders — the same shape as `unit`, `sale_percent` and `sold_out_packs`
    // each being dropped from `dbToProduct` in turn.
    const admin = read('app/admin/page.tsx');
    expect(admin).toMatch(/client_ip\?:\s*string\s*\|\s*null/);
  });
});
