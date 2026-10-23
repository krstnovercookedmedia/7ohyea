import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gaMeasurementId, googleVerificationToken, gaSnippet } from './analytics';

// Google Analytics 4 and Search Console, added 2026-09-28 ("Can we add search
// console and GA4?"). Both are switched on by an environment variable and must
// be completely inert until one is set — a half-configured analytics tag is the
// one failure mode that looks like success from inside the site.

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const noComments = (s: string) =>
  s.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const COMPONENT = noComments(read('src/components/GoogleAnalytics.tsx'));
const LAYOUT = noComments(read('src/app/layout.tsx'));
const SOURCE = noComments(read('src/lib/analytics.ts'));

describe('the GA4 measurement id', () => {
  it('reads a real one', () => {
    expect(gaMeasurementId({ NEXT_PUBLIC_GA_ID: 'G-ABC1234567' })).toBe('G-ABC1234567');
  });

  it('is null when unset, blank or whitespace', () => {
    expect(gaMeasurementId({})).toBeNull();
    expect(gaMeasurementId({ NEXT_PUBLIC_GA_ID: '' })).toBeNull();
    expect(gaMeasurementId({ NEXT_PUBLIC_GA_ID: '   ' })).toBeNull();
  });

  it('🔴 refuses a UNIVERSAL ANALYTICS id', () => {
    // The one that matters. UA stopped processing data in 2023, so a `UA-` id
    // loads a script, sets cookies and collects NOTHING, reporting no error
    // anywhere — indistinguishable from working, for weeks. Refusing it leaves
    // the site in the state the owner can actually see.
    expect(gaMeasurementId({ NEXT_PUBLIC_GA_ID: 'UA-123456-1' })).toBeNull();
  });

  it('🔴 refuses a Tag Manager container id', () => {
    // A different product with a different snippet; loaded through `gtag/js`
    // it silently does nothing, and the two ids sit side by side in Google's
    // own screens.
    expect(gaMeasurementId({ NEXT_PUBLIC_GA_ID: 'GTM-ABC1234' })).toBeNull();
  });

  it('refuses a pasted snippet or a stray quote', () => {
    for (const bad of [
      '<script src="https://www.googletagmanager.com/gtag/js?id=G-ABC1234567">',
      "G-ABC1234567'; alert(1); '",
      'G-ABC 1234567',
      'G-',
      'measurement-id-here',
    ]) {
      expect(gaMeasurementId({ NEXT_PUBLIC_GA_ID: bad }), bad).toBeNull();
    }
  });

  it('⚠️ accepts a lowercased paste', () => {
    // Google treats the id case-insensitively, so refusing this would reject a
    // correct value for a reason nothing on any screen could show.
    expect(gaMeasurementId({ NEXT_PUBLIC_GA_ID: 'g-abc1234567' })).toBe('G-ABC1234567');
  });

  it('trims, because a Vercel field keeps a pasted newline', () => {
    // The `DEVELOPER_PASSWORD` lesson: that field keeps trailing whitespace and
    // does not show it, so an exact comparison rejects the correct value.
    expect(gaMeasurementId({ NEXT_PUBLIC_GA_ID: ' G-ABC1234567\n' })).toBe('G-ABC1234567');
  });
});

describe('the Search Console token', () => {
  it('reads one, and is null when unset or blank', () => {
    expect(googleVerificationToken({ GOOGLE_SITE_VERIFICATION: 'abc123_XYZ-token' })).toBe('abc123_XYZ-token');
    expect(googleVerificationToken({})).toBeNull();
    expect(googleVerificationToken({ GOOGLE_SITE_VERIFICATION: '  ' })).toBeNull();
  });

  it('🔴 refuses a pasted <meta> tag', () => {
    // Google shows the whole tag on screen and the field wants only the
    // `content` value. Emitted verbatim it nests one meta inside another —
    // broken markup, and verification then never passes for a reason that
    // looks like Google being wrong.
    expect(googleVerificationToken({
      GOOGLE_SITE_VERIFICATION: '<meta name="google-site-verification" content="abc123" />',
    })).toBeNull();
  });
});

describe('the bootstrap snippet', () => {
  it('configures the id it was given', () => {
    // The config now carries a debug_mode argument (see gaEcommerce.test.ts for
    // the host gating); the property — it configures THIS id — is unchanged.
    expect(gaSnippet('G-ABC1234567')).toContain("gtag('config',\"G-ABC1234567\",");
  });

  it('⚠️ JSON-encodes the id rather than concatenating it', () => {
    // It is injected with dangerouslySetInnerHTML. The value has already been
    // matched against /^G-[A-Z0-9]+$/, so nothing hostile can be in it — but an
    // encoding that depends on a validator three functions away is one edit
    // from being wrong.
    expect(SOURCE).toMatch(/JSON\.stringify\(id\)/);
    expect(SOURCE).not.toMatch(/config',\s*'\$\{/);
  });
});

describe('the component', () => {
  it('🔴 renders NOTHING when the id is missing or wrong', () => {
    // The safety property. An unset or mis-pasted value must leave the page
    // byte-for-byte as it was, rather than loading a script that collects
    // nothing — which nobody would look at again for weeks.
    expect(COMPONENT).toMatch(/const id = gaMeasurementId\(\);?\s*if \(!id\) return null;/);
  });

  it('🔴 validates through gaMeasurementId, never reading the env directly', () => {
    // A second read is a second rule, and the one on the page would be the
    // unvalidated one.
    expect(COMPONENT).not.toMatch(/process\.env/);
  });

  it('⚠️ loads AFTER hydration, never before it', () => {
    // ~99% of traffic is a phone and this store already overlays an age gate on
    // a first visit. A third-party script in front of that is a real cost paid
    // by every visitor for a number nobody reads in real time.
    expect(COMPONENT).toMatch(/strategy="afterInteractive"/);
    expect(COMPONENT).not.toMatch(/beforeInteractive/);
  });

  it('gives the inline script an id, so a client navigation cannot re-run it', () => {
    expect(COMPONENT).toMatch(/<Script id="[^"]+"[^>]*dangerouslySetInnerHTML/);
  });

  it('is on every page, and Vercel\'s own analytics is untouched', () => {
    // They answer different questions, and Vercel's is first-party.
    expect(LAYOUT).toMatch(/<GoogleAnalytics \/>/);
    expect(LAYOUT).toMatch(/<Analytics \/>/);
  });
});

describe('Search Console verification reaches the page', () => {
  it('emits the tag only when the token is set', () => {
    expect(LAYOUT).toMatch(/verification: googleVerificationToken\(\) \? \{ google: googleVerificationToken\(\)! \} : \{\}/);
  });

  it('⚠️ is not hand-written as a <meta> tag', () => {
    // Next emits it from `metadata.verification`. A hand-written one is a
    // second, duplicate tag in the served HTML — the trap this file already
    // paid for with the viewport meta.
    expect(LAYOUT).not.toMatch(/google-site-verification/);
  });
});

describe('the privacy policy says what is actually running', () => {
  const PRIVACY = read('src/app/privacy/page.tsx');

  it('🔴 names Google Analytics in the section that describes COLLECTION', () => {
    // Collecting through a third party while section 1 says analytics comes
    // "through our hosting provider" is the one factual error here with a
    // regulator behind it. ⚠️ A bare `/Google Analytics/` over the whole file
    // is not enough and was the first version: it is satisfied by the mentions
    // in sections 4 and 6, so deleting it from section 1 — the sentence that
    // actually describes what is collected — survived.
    const collection = PRIVACY.slice(
      PRIVACY.indexOf('1. Information we collect'),
      PRIVACY.indexOf('2. How we use it'),
    );
    expect(collection.length).toBeGreaterThan(200);
    expect(collection).toMatch(/Google Analytics/);
  });

  it('🔴 no longer claims there are no persistent analytics cookies', () => {
    // GA4 sets its own, and the section describing cookies has to say so.
    expect(PRIVACY).not.toMatch(/We do not use persistent tracking cookies/);
  });

  it('⚠️ still refuses the claims that are NOT true of GA4', () => {
    // Measurement, not advertising: the store runs no ads and no remarketing,
    // and that distinction is the reason the paragraph can stay short.
    expect(PRIVACY).toMatch(/do not use advertising or remarketing trackers/);
    expect(PRIVACY).toMatch(/do not sell/);
  });
});
