// Does the notice bar actually move, and does the movement stay inside the bar?
//
// Two things a static read of the CSS cannot tell you:
//   1. whether the animation is really running (a typo in the keyframe name is
//      silent — no error, no motion, and the rule still parses);
//   2. whether the text at its EXTREMES still sits inside the bar. `overflow:
//      hidden` means an overshoot is invisible rather than obvious, so the
//      failure hides itself.
//      ⚠️ This used to measure clearance against the dismiss button, which was
//      removed 2026-09-13. Both walls are now the bar's own padding edges.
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
      // 🔴 There is no dismiss button to clear any more (owner, 2026-09-13), so
      // the right wall is the bar's own padding edge. Measuring against a
      // missing element would throw; measuring against the bar's right edge is
      // what the check was really about — the text must not reach an edge.
      const dur = parseFloat(getComputedStyle(t).animationDuration) || 1;
      t.style.animationPlayState = 'paused';
      t.style.animationDelay = `${-dur * f}s`;
      // Force a style flush so the seek lands before we measure.
      void t.offsetHeight;
      const tb = t.getBoundingClientRect(), bb = bar.getBoundingClientRect();
      return {
        shift: Math.round((new DOMMatrix(getComputedStyle(t).transform)).m41 * 10) / 10,
        leftInset: Math.round(tb.left - bb.left),
        rightInset: Math.round(bb.right - tb.right),
      };
    }, fraction);

    const a = await at(0);    // one wall
    const b = await at(1);    // the other
    const travel = Math.round(Math.abs(b.shift - a.shift));
    const ok = a.leftInset >= 0 && b.leftInset >= 0 && a.rightInset >= 0 && b.rightInset >= 0;

    console.log(
      `${String(w).padStart(4)}px  ${anim.name} ${anim.dur} ${anim.dir} ${anim.timing.slice(0, 11)}` +
      `  travel ${travel}px  wallA(x=${a.shift} inset=${a.leftInset} rightInset=${a.rightInset})` +
      `  wallB(x=${b.shift} inset=${b.leftInset} rightInset=${b.rightInset})  ${ok ? 'inside ✓' : 'CLIPS ✗'}`,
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
    const cs = getComputedStyle(document.querySelector('.site-notice-text'));
    return { name: cs.animationName, transform: cs.transform };
  });
  console.log(`\nprefers-reduced-motion: reduce → animation "${still.name}", transform ${still.transform}` +
    `  ${still.name === 'none' ? '✓ still' : '✗ STILL MOVING'}`);
  await browser.close();
})();
