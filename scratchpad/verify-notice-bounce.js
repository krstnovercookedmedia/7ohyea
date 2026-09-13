// Does the notice bar actually move, and does the movement stay inside the bar?
//
// Two things a static read of the CSS cannot tell you:
//   1. whether the animation is really running (a typo in the keyframe name is
//      silent — no error, no motion, and the rule still parses);
//   2. whether the text at its EXTREMES still sits inside the bar. `overflow:
//      hidden` means an overshoot is invisible rather than obvious, so the
//      failure hides itself.
//      ⚠️ There are now TWO right-hand walls and the nearer one is the dismiss
//      button, not the bar's edge — it returned 2026-09-13 ("a big X"). Text
//      sliding under a 34px control is not clipped and so is not caught by the
//      bar's own edges; it just reads as a crowded, broken row.
const { chromium } = require('playwright');

const PORT = process.env.PORT || 3000;
const EXEC = process.env.PW_CHROMIUM_PATH || undefined;

(async () => {
  const browser = await chromium.launch({ executablePath: EXEC });
  for (const w of [320, 360, 390, 768, 1280]) {
    const page = await browser.newPage({ viewport: { width: w, height: 844 } });
    await page.addInitScript(() => { try { localStorage.setItem('7oh_age', '1'); } catch {} });
    await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.site-notice', { timeout: 10000 });

    const anim = await page.evaluate(() => {
      const t = document.querySelector('.site-notice-text');
      const cs = getComputedStyle(t);
      return { name: cs.animationName, dur: cs.animationDuration, dir: cs.animationDirection, timing: cs.animationTimingFunction };
    });

    // Drive the animation to each wall rather than sampling and hoping: setting
    // a negative delay on a paused animation seeks it deterministically.
    const at = async (fraction) => page.evaluate((f) => {
      const t = document.querySelector('.site-notice-text');
      const bar = document.querySelector('.site-notice');
      const x = document.querySelector('.site-notice-x');
      const dur = parseFloat(getComputedStyle(t).animationDuration) || 1;
      t.style.animationPlayState = 'paused';
      t.style.animationDelay = `${-dur * f}s`;
      // Force a style flush so the seek lands before we measure.
      void t.offsetHeight;
      const tb = t.getBoundingClientRect(), bb = bar.getBoundingClientRect();
      // The text element is `flex: 1 1 auto`, so its BOX already ends at the
      // gap — what moves is the painted glyphs. Measure the last line's own
      // rect, which is where an overlap would actually show.
      const range = document.createRange();
      range.selectNodeContents(t);
      const rects = [...range.getClientRects()].filter(r => r.height > 4);
      const far = rects.length ? Math.max(...rects.map(r => r.right)) : tb.right;
      const near = rects.length ? Math.min(...rects.map(r => r.left)) : tb.left;
      return {
        shift: Math.round((new DOMMatrix(getComputedStyle(t).transform)).m41 * 10) / 10,
        leftInset: Math.round(near - bb.left),
        rightInset: Math.round(bb.right - far),
        clearOfX: x ? Math.round(x.getBoundingClientRect().left - far) : null,
      };
    }, fraction);

    const a = await at(0);    // one wall
    const b = await at(1);    // the other
    const travel = Math.round(Math.abs(b.shift - a.shift));
    const insets = [a.leftInset, b.leftInset, a.rightInset, b.rightInset];
    const clears = [a.clearOfX, b.clearOfX].filter(v => v !== null);
    const ok = insets.every(v => v >= 0) && clears.every(v => v > 0);

    console.log(
      `${String(w).padStart(4)}px  ${anim.name} ${anim.dur} ${anim.dir} ${anim.timing.slice(0, 11)}` +
      `  travel ${travel}px` +
      `  wallA(x=${a.shift} L=${a.leftInset} R=${a.rightInset} toX=${a.clearOfX})` +
      `  wallB(x=${b.shift} L=${b.leftInset} R=${b.rightInset} toX=${b.clearOfX})` +
      `  ${ok ? 'clear ✓' : 'CLIPS / CROWDS × ✗'}`,
    );
    await page.close();
  }

  // And the accessibility half: someone who asked their OS for less motion
  // must get a still bar, with no rule left to override it.
  const rm = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  const p2 = await rm.newPage();
  await p2.addInitScript(() => { try { localStorage.setItem('7oh_age', '1'); } catch {} });
  await p2.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await p2.waitForSelector('.site-notice');
  const still = await p2.evaluate(() => {
    const bar = document.querySelector('.site-notice');
    const cs = getComputedStyle(document.querySelector('.site-notice-text'));
    // 🔴 The PULSE is checked too, and it is the half that matters more here: a
    // flashing banner left running for someone who asked their OS for less
    // motion is the worst thing on this site to get wrong. It lives on
    // ::before, so it is read through the pseudo-element.
    const pb = getComputedStyle(bar, '::before');
    return { name: cs.animationName, transform: cs.transform, pulse: pb.animationName, pulseOpacity: pb.opacity };
  });
  console.log(`\nprefers-reduced-motion: reduce → bounce "${still.name}", transform ${still.transform}` +
    `  ${still.name === 'none' ? '✓ still' : '✗ STILL MOVING'}` +
    `\n                              pulse "${still.pulse}", opacity ${still.pulseOpacity}` +
    `  ${still.pulse === 'none' && Number(still.pulseOpacity) === 0 ? '✓ no wash' : '✗ STILL PULSING / DIMMED'}`);
  await browser.close();
})();
