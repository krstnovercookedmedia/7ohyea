import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { RED, RED_DEEP } from '@/config/brand';

/**
 * The five Supabase Auth emails (`supabase/email-templates/`).
 *
 * 🔴 These are sent by SUPABASE, not by our code, and they are pasted into the
 * Supabase dashboard by hand — there is no API that deploys them. So nothing in
 * the build can make the live templates match these files, and this suite makes
 * no such claim. What it does is stop the files themselves from rotting: they
 * are the copy someone will paste next time, and a broken `{{ .ConfirmationURL }}`
 * in the file becomes a broken link in every password reset the moment it is.
 *
 * ⚠️ It also covers the gap left by `brand.test.ts`, which scans `.ts/.tsx/.css`
 * and therefore cannot see a fifth red introduced in an `.html` file here.
 */

const DIR = join(__dirname, '..', '..', 'supabase', 'email-templates');
const files = readdirSync(DIR).filter(f => f.endsWith('.html'));

const EXPECTED = [
  'change-email.html', 'confirm-signup.html', 'invite.html',
  'magic-link.html', 'reset-password.html',
];

describe('Supabase Auth email templates', () => {
  it('all five are present', () => {
    // Named rather than counted: a template silently missing from the folder is
    // a template nobody pastes, and the customer then receives Supabase's own
    // unbranded default without anything looking wrong here.
    expect(files.sort()).toEqual(EXPECTED);
  });

  for (const f of files) {
    describe(f, () => {
      const html = readFileSync(join(DIR, f), 'utf8');

      it('🔴 renders the link as a button AND as plain text', () => {
        // Twice, deliberately. Some clients strip the href off a styled anchor,
        // and a reset email whose only link is dead leaves the customer no way
        // to even copy the address out — there is no recovery path from there.
        const hits = html.match(/\{\{\s*\.ConfirmationURL\s*\}\}/g) ?? [];
        expect(hits.length, 'button + copyable fallback').toBeGreaterThanOrEqual(2);
      });

      it('⚠️ has no Go template variable missing its dot', () => {
        // `{{ ConfirmationURL }}` is not an error to Supabase — it renders the
        // literal text into the email, so the customer receives the braces
        // where the link should be. Same for a lowercased name.
        const bad = html.match(/\{\{\s*(?!\s*\.)[A-Za-z][^}]*\}\}/g) ?? [];
        expect(bad, `variable without a leading dot: ${bad.join(', ')}`).toEqual([]);
        expect(html).not.toMatch(/\{\{\s*\.[a-z]/);
      });

      it('🔴 the logo is absolute, on the production host, and a file we ship', () => {
        const m = html.match(/<img[^>]+src="([^"]+)"/);
        expect(m, 'no <img> in the header').toBeTruthy();
        const src = m![1];
        // An email is read outside the site, so a relative path resolves
        // against nothing. The preview origin is worse than useless: it carries
        // Vercel Authentication, so an email client's image proxy gets a login
        // page — which is how this logo was already broken once.
        expect(src).toBe('https://7ohyea.ca/logo-lockup-light.png');
        const file = join(__dirname, '..', '..', 'public', 'logo-lockup-light.png');
        expect(existsSync(file), `${src} has no file in public/`).toBe(true);
      });

      it('🔑 the <img> styles its own alt text', () => {
        // Most clients block remote images and render the alt text using the
        // tag's inline styles. Styled, a blocked image is a legible red 7OHYEA
        // wordmark; unstyled it is an empty box in a branded email.
        const img = html.match(/<img[^>]*>/)![0];
        expect(img).toContain('alt="7OHYEA"');
        expect(img).toMatch(/color:#df413f/);
        expect(img).toMatch(/font-weight:700/);
        expect(img).toMatch(/font-size:/);
      });

      it('🔴 the <img> declares no WIDTH, so the alt text is not clipped', () => {
        // A blocked image renders its alt text inside the box the width
        // declares. `width="52"` cut "7OHYEA" to **"7OHY"** — reported off a
        // live email 2026-09-12 — because the word at 20px bold needs about
        // 90px. Height alone sizes the lockup by its own 4.27:1 aspect.
        const img = html.match(/<img[^>]*>/)![0];
        expect(img, 'width attribute clips the alt text').not.toMatch(/\swidth\s*=/);
        expect(img, 'width: in the style clips the alt text').not.toMatch(/[;"]\s*width\s*:/);
        expect(img, 'height is what sizes it instead').toMatch(/height\s*:\s*40px/);
      });

      it('🔴 the header ground is white, not brand red', () => {
        // `logo-lockup-light.png` is the LIGHT colourway — its wordmark is
        // black, which on the brand red is 1.9:1 and unreadable. (The mark
        // alone, which this used to carry, had a softer version of the same
        // problem: its disc is one step off that red and vanished into it.)
        // `logo-lockup-dark.png` is the pair for a dark ground; swapping the
        // ground without swapping the file is the failure.
        const header = html.match(/<div style="background:([^;"]+)[^"]*"[^>]*>\s*<img/);
        expect(header, 'header div not found').toBeTruthy();
        expect(header![1].toLowerCase()).toBe('#ffffff');
      });

      it('uses only the agreed palette', () => {
        // `brand.test.ts` scans .ts/.tsx/.css and cannot see an .html file, so
        // a fifth red introduced here is invisible to it.
        //
        // 🔑 An ALLOW-LIST, not a red-detector. The first version of this test
        // classified colours by hue and a mutation to `#e11d48` walked straight
        // through it — a crimson's green and blue channels sit further apart
        // than the `abs(g-b) < 30` clause that exists in `brand.test.ts` to
        // separate red from the warning amber. These are five small files with
        // a fixed palette; naming it catches an off-brand grey too, and cannot
        // be defeated by a colour that falls outside a classifier.
        const PALETTE = new Set([
          RED,        // buttons and the alt-text wordmark
          RED_DEEP,   // small red TEXT only — 4.23:1 is under the AA floor
          '#111827', '#374151', '#6b7280', '#9ca3af', // ink
          '#e5e7eb', '#f4f6f8', '#ffffff', '#fff',    // rules and grounds
        ]);
        const used = [...new Set((html.match(/#[0-9a-fA-F]{3,6}\b/g) ?? []).map(h => h.toLowerCase()))];
        const stray = used.filter(h => !PALETTE.has(h));
        expect(stray, `colour outside the palette: ${stray.join(', ')}`).toEqual([]);
      });

      it('makes no marketing claim', () => {
        // These are transactional. An offer in one is what turns a defensible
        // account email into commercial mail with a consent question attached.
        expect(html).not.toMatch(/discount|% off|loyalty point|free shipping/i);
      });
    });
  }
});
