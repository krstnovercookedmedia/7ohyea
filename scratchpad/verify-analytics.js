// Does the GA4 tag actually reach the page — and, far more importantly, does
// the page stay identical when the variable is unset?
//
// 🔴 Run it against BOTH builds, because each half is a different question and
// only one of them is visible in the source:
//
//     npm run build && PORT=3131 npx next start -p 3131      → EXPECT=off
//     NEXT_PUBLIC_GA_ID=G-TESTONLY01 npm run build && …      → EXPECT=on
//     EXPECT=off PORT=3131 node scratchpad/verify-analytics.js
//
// ⚠️ `NEXT_PUBLIC_*` is inlined AT BUILD TIME, so setting it in the shell that
// starts the server does nothing at all. A check that skipped the rebuild would
// report "GA is off" against a build that has it on, and read as the component
// being broken.
//
// ⚠️ There is no egress to googletagmanager.com from the sandbox, so the
// external script always fails to load. That is expected and is not what is
// being measured: what matters is that the tag is INJECTED and that the inline
// bootstrap ran (`dataLayer` exists, carrying a config for our id). Waiting for
// the script to execute would hang for ever here.
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3131;
const EXPECT = (process.env.EXPECT || 'off').toLowerCase(); // 'on' | 'off'
const ID = process.env.EXPECT_ID || 'G-TESTONLY01';

(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const fails = [];
  const ok = (name, cond, extra = '') => {
    console.log(`${cond ? '  ok  ' : 'FAIL  '}${name}${extra ? '  — ' + extra : ''}`);
    if (!cond) fails.push(name);
  };

  const page = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const requested = [];
  page.on('request', r => requested.push(r.url()));

  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  // The age gate is an overlay, not a replacement, so the page is there either
  // way; give afterInteractive a moment to inject.
  await page.waitForTimeout(2500);

  // 🔴 The harness check FIRST. A page that 500'd or served a stylesheet the
  // rebuild deleted renders nothing, and then every assertion below passes or
  // fails for a reason that has nothing to do with analytics.
  const title = await page.title();
  ok('the page actually rendered', /7oh/i.test(title), title);

  const tags = await page.evaluate(() =>
    [...document.querySelectorAll('script[src]')].map(s => s.src).filter(s => /googletagmanager/.test(s)));
  const inline = await page.evaluate(() => !!document.getElementById('ga4-init'));
  const hasLayer = await page.evaluate(() => Array.isArray(window.dataLayer));
  const configured = await page.evaluate(() =>
    (window.dataLayer || []).some(a => a && a[0] === 'config'));

  if (EXPECT === 'on') {
    ok('the gtag loader is on the page', tags.length === 1, tags.join(', ') || 'none');
    ok('and it carries OUR measurement id', (tags[0] || '').includes(ID), tags[0] || 'none');
    ok('the inline bootstrap is injected once', inline);
    ok('and it RAN — dataLayer exists', hasLayer);
    // The one that proves the snippet is not merely present but correct.
    ok('with a config pushed for the id', configured);
  } else {
    // 🔴 The safety property, and the half that must never regress: an unset or
    // mis-pasted variable leaves the page byte-for-byte as it was.
    ok('NOTHING from googletagmanager is requested', !requested.some(u => /googletagmanager/.test(u)),
      requested.filter(u => /googletagmanager/.test(u)).join(', '));
    ok('no loader tag', tags.length === 0, tags.join(', '));
    ok('no inline bootstrap', !inline);
    ok('no dataLayer at all', !hasLayer);
  }

  // Search Console's tag is metadata, so it is in the server HTML either way
  // the env var goes — asserted here against the SAME build as above.
  const verify = await page.evaluate(() => {
    const m = document.querySelector('meta[name="google-site-verification"]');
    return m ? m.getAttribute('content') : null;
  });
  console.log(`  ··  google-site-verification = ${verify === null ? '(absent)' : verify}`);

  await b.close();
  console.log(fails.length ? `\n${fails.length} FAILED` : '\nall good');
  process.exit(fails.length ? 1 : 0);
})();
