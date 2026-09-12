import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { businessAddress, emailWrapper } from './email';

// CASL requires a real mailing address in every commercial electronic message.
// The address is BUSINESS_ADDRESS and nothing else — see the note in email.ts on
// why the SHIP_FROM_* fallback was removed rather than kept as a convenience.

const ENV_KEYS = [
  'BUSINESS_ADDRESS', 'SHIP_FROM_STREET', 'SHIP_FROM_CITY',
  'SHIP_FROM_PROVINCE', 'SHIP_FROM_POSTAL', 'SHIP_FROM_COUNTRY',
] as const;
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const k of ENV_KEYS) { saved[k] = process.env[k]; delete process.env[k]; }
});
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

/** The live warehouse origin — the address that must NOT reach an email. */
function shipFromEnv() {
  process.env.SHIP_FROM_STREET = '3206 Arrowsmith Rd';
  process.env.SHIP_FROM_CITY = 'Nanaimo';
  process.env.SHIP_FROM_PROVINCE = 'BC';
  process.env.SHIP_FROM_POSTAL = 'V9T 5V3';
  process.env.SHIP_FROM_COUNTRY = 'CA';
}

describe('businessAddress', () => {
  it('uses BUSINESS_ADDRESS', () => {
    process.env.BUSINESS_ADDRESS = 'PO Box 1234, Vancouver BC V6B 1A1, CA';
    expect(businessAddress()).toBe('PO Box 1234, Vancouver BC V6B 1A1, CA');
  });

  it('never falls back to the shipping origin', () => {
    // The whole point. A fallback needs no configuration, which is exactly how
    // the warehouse address would have reached every customer unnoticed.
    shipFromEnv();
    expect(businessAddress()).toBe('');
  });

  it('is empty rather than partial', () => {
    process.env.BUSINESS_ADDRESS = '   ';
    expect(businessAddress()).toBe('');
  });
});

describe('emailWrapper footer', () => {
  it('prints the configured address', () => {
    process.env.BUSINESS_ADDRESS = 'PO Box 1234, Vancouver BC V6B 1A1, CA';
    const html = emailWrapper('<p>hi</p>');
    expect(html).toContain('PO Box 1234, Vancouver BC V6B 1A1, CA');
    expect(html).toContain('<p>hi</p>');
  });

  it('never leaks the warehouse city into an email', () => {
    // Asserts the rendered output, not just the helper: the footer is the only
    // place an address is printed, so this is the line that would have shipped
    // Nanaimo to the customer list.
    shipFromEnv();
    const html = emailWrapper('<p>hi</p>');
    expect(html).not.toContain('Nanaimo');
    expect(html).not.toContain('Arrowsmith');
    expect(html).not.toContain('V9T 5V3');
  });

  it('falls back to the region line rather than an empty separator', () => {
    const html = emailWrapper('<p>hi</p>');
    expect(html).toContain('British Columbia, Canada');
    expect(html).not.toContain('only \u00b7 </p>');
  });
});

describe('the header logo degrades to readable text', () => {
  // 🔴 Most clients block remote images by default and render the alt text
  // using the <img>'s own inline styles — INSIDE the box its width declares.
  // So `width="52"` clipped the brand's own name to "7OHY". Reported off a
  // live email 2026-09-12, wrong in every order confirmation since the header
  // was built, and invisible to anyone whose client loads images.
  const img = () => emailWrapper('<p>x</p>').match(/<img[^>]*>/)![0];

  it('names the brand in the alt text', () => {
    expect(img()).toContain('alt="7OHYEA"');
  });

  it('styles the alt text, since that is what a blocked image renders', () => {
    expect(img()).toMatch(/font-size:20px/);
    expect(img()).toMatch(/font-weight:700/);
    expect(img()).toMatch(/color:#df413f/);
  });

  it('🔴 declares no width, or the alt text is cut off', () => {
    // Height alone sizes the lockup by its own aspect (4.27:1), while the alt
    // text stays free to take the ~90px "7OHYEA" needs at 20px bold.
    expect(img(), 'width attribute clips the alt text').not.toMatch(/\swidth\s*=/);
    expect(img(), 'width: in the style clips the alt text').not.toMatch(/[;"]\s*width\s*:/);
    expect(img()).toMatch(/height:40px/);
  });
});
