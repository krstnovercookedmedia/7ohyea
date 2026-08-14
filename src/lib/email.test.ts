import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { businessAddress, emailWrapper } from './email';

// CASL requires a real mailing address in every commercial electronic message.
// The failure mode worth guarding is not "no address" — that's visible — but a
// partial one that reads as compliant while naming no deliverable location.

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

function shipFromEnv() {
  process.env.SHIP_FROM_STREET = '3206 Arrowsmith Rd';
  process.env.SHIP_FROM_CITY = 'Nanaimo';
  process.env.SHIP_FROM_PROVINCE = 'BC';
  process.env.SHIP_FROM_POSTAL = 'V9T 5V3';
  process.env.SHIP_FROM_COUNTRY = 'CA';
}

describe('businessAddress', () => {
  it('builds the address from SHIP_FROM_*, which is already set for shipping', () => {
    shipFromEnv();
    expect(businessAddress()).toBe('3206 Arrowsmith Rd, Nanaimo BC V9T 5V3, CA');
  });

  it('lets BUSINESS_ADDRESS win, so the warehouse need not be the mailing address', () => {
    // The reason this override exists: Nanaimo was deliberately removed from the
    // public site, and a campaign goes to every past customer at once.
    shipFromEnv();
    process.env.BUSINESS_ADDRESS = 'PO Box 1234, Vancouver BC V6B 1A1, CA';
    expect(businessAddress()).toBe('PO Box 1234, Vancouver BC V6B 1A1, CA');
    expect(businessAddress()).not.toContain('Nanaimo');
  });

  it('is empty rather than partial when a component is missing', () => {
    // A half address is the dangerous outcome: "Nanaimo BC V9T 5V3, CA" with no
    // street looks like an address at a glance and identifies no location.
    for (const missing of ['SHIP_FROM_STREET', 'SHIP_FROM_CITY', 'SHIP_FROM_PROVINCE', 'SHIP_FROM_POSTAL']) {
      shipFromEnv();
      delete process.env[missing];
      expect(businessAddress(), `missing ${missing}`).toBe('');
    }
  });

  it('does not invent a city or province when nothing is set', () => {
    // shipFrom() defaults these to Vancouver/BC for rate quoting. Reusing it
    // here would manufacture a confident, wrong address out of an empty config.
    expect(businessAddress()).toBe('');
  });

  it('treats whitespace-only values as unset', () => {
    shipFromEnv();
    process.env.SHIP_FROM_STREET = '   ';
    expect(businessAddress()).toBe('');
    process.env.BUSINESS_ADDRESS = '  ';
    expect(businessAddress()).toBe('');
  });

  it('defaults country to CA rather than dropping it', () => {
    shipFromEnv();
    delete process.env.SHIP_FROM_COUNTRY;
    expect(businessAddress()).toBe('3206 Arrowsmith Rd, Nanaimo BC V9T 5V3, CA');
  });
});

describe('emailWrapper footer', () => {
  it('puts the real address in the footer once configured', () => {
    shipFromEnv();
    const html = emailWrapper('<p>hi</p>');
    expect(html).toContain('3206 Arrowsmith Rd, Nanaimo BC V9T 5V3, CA');
    expect(html).toContain('<p>hi</p>');
  });

  it('falls back to the region line rather than an empty separator', () => {
    const html = emailWrapper('<p>hi</p>');
    expect(html).toContain('British Columbia, Canada');
    expect(html).not.toContain('only · </p>');
  });
});
