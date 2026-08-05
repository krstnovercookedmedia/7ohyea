import { describe, it, expect } from 'vitest';
import { isCanadianPostal, normalizePostal } from './postal';

// This gate decides whether a carrier API gets called at all, so both directions
// cost something: too loose and half-typed codes flood error_log with rows that
// look like a Shippo misconfiguration; too strict and a real customer silently
// gets the flat rate instead of live shipping.

describe('isCanadianPostal', () => {
  it('accepts a code with and without a separator', () => {
    for (const v of ['V9T 5V3', 'V9T5V3', 'v9t5v3', 'L2H-2M9', ' V9T 5V3 ']) {
      expect(isCanadianPostal(v), v).toBe(true);
    }
  });

  it('rejects the half-typed codes that caused the noise', () => {
    // 'L2H 2M' is six characters, which is why the old `length < 6` check let it
    // through — and both carriers then rejected it.
    for (const v of ['L2H 2M', 'L2H2M', 'L2H', 'L2H 2M99', 'L2H299', 'V94HB5']) {
      expect(isCanadianPostal(v), v).toBe(false);
    }
  });

  it('rejects a US ZIP, which is the likeliest wrong-country entry', () => {
    expect(isCanadianPostal('90210')).toBe(false);
    expect(isCanadianPostal('90210-1234')).toBe(false);
  });

  it('rejects empty and non-string values without throwing', () => {
    for (const v of ['', '   ', null, undefined, 123456, {}, []]) {
      expect(isCanadianPostal(v as unknown)).toBe(false);
    }
  });

  it('does not reject letters the post office avoids but carriers still validate', () => {
    // D/F/I/O/Q/U never appear in real codes, but refusing them here would turn a
    // typo into "no live rates" with no explanation. The carrier says so properly.
    expect(isCanadianPostal('D1D 1D1')).toBe(true);
  });
});

describe('normalizePostal', () => {
  it('uppercases and strips separators', () => {
    expect(normalizePostal(' v9t 5v3 ')).toBe('V9T5V3');
    expect(normalizePostal('l2h-2m9')).toBe('L2H2M9');
  });
});
