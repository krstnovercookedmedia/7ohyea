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
