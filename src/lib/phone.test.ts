import { describe, it, expect } from 'vitest';
import { phoneDigits, isValidPhone, normalizePhone, formatPhone } from './phone';

// This gate stands between a customer and a completed order, so the expensive
// mistake is not letting a bad number through — the carrier catches those — it
// is rejecting a real one and losing the sale.

describe('isValidPhone', () => {
  it('accepts the ways a Canadian actually types their number', () => {
    for (const v of [
      '2505550134',
      '250-555-0134',
      '(250) 555-0134',
      '250 555 0134',
      '250.555.0134',
      '+1 250 555 0134',
      '1-250-555-0134',
      ' (250) 555-0134 ',
    ]) {
      expect(isValidPhone(v), v).toBe(true);
    }
  });

  it('accepts an international number, because customers have them', () => {
    // A Canadian customer reachable on a UK or Australian mobile must not be
    // told their own phone number is wrong.
    expect(isValidPhone('+44 7700 900123')).toBe(true);
    expect(isValidPhone('+61 400 123 456')).toBe(true);
    expect(isValidPhone('+81 90 1234 5678')).toBe(true);
  });

  it('rejects what is plainly not a number', () => {
    for (const v of ['', '   ', 'call me', '555-0134', '250555', '12345', null, undefined, 42, {}]) {
      expect(isValidPhone(v as unknown), String(v)).toBe(false);
    }
  });

  it('rejects more digits than E.164 allows', () => {
    expect(isValidPhone('1'.repeat(15))).toBe(true);
    expect(isValidPhone('1'.repeat(16))).toBe(false);
  });

  it('counts digits, not characters — punctuation never decides', () => {
    expect(phoneDigits('(250) 555-0134')).toBe('2505550134');
    expect(phoneDigits(null)).toBe('');
  });

  it('drops a trailing extension instead of gluing it onto the number', () => {
    // Stripping punctuation alone turns "555-0134 ext. 9" into ...01349: twelve
    // digits, passes every length check, dials nowhere. Losing the extension
    // beats storing a number that cannot be called.
    for (const v of ['(250) 555-0134 ext. 9', '250-555-0134 ext 9', '250 555 0134 x9', '2505550134 #9']) {
      expect(phoneDigits(v), v).toBe('2505550134');
      expect(normalizePhone(v), v).toBe('2505550134');
    }
    expect(phoneDigits('+1 (250) 555-0134 extension 210')).toBe('12505550134');
  });

  it('does not mistake part of a real number for an extension', () => {
    // The pattern is anchored to the end and must be followed by digits, so a
    // number that merely contains an x or # elsewhere is untouched.
    expect(phoneDigits('250-555-0134')).toBe('2505550134');
    expect(phoneDigits('+44 7700 900123')).toBe('447700900123');
    expect(phoneDigits('250 555 0134 ext')).toBe('2505550134'); // no digits after
  });
});

describe('normalizePhone', () => {
  it('stores one value however it was typed', () => {
    const same = ['2505550134', '250-555-0134', '(250) 555-0134', '+1 250 555 0134', '1 (250) 555-0134'];
    const stored = same.map(normalizePhone);
    expect(new Set(stored).size, stored.join(' | ')).toBe(1);
    expect(stored[0]).toBe('2505550134');
  });

  it('keeps an international number in E.164 rather than mangling it', () => {
    expect(normalizePhone('+44 7700 900123')).toBe('+447700900123');
    // NOT stripped to 10 digits — that would dial a different country.
    expect(normalizePhone('+44 7700 900123')).not.toBe('7700900123');
  });

  it('does not invent a leading + for an empty value', () => {
    expect(normalizePhone('')).toBe('');
    expect(normalizePhone('   ')).toBe('');
  });

  it('round-trips through validation', () => {
    for (const v of ['(250) 555-0134', '+44 7700 900123', '1-604-555-0199']) {
      expect(isValidPhone(normalizePhone(v)), v).toBe(true);
    }
  });
});

describe('formatPhone', () => {
  it('formats a North American number for a packing slip', () => {
    expect(formatPhone('2505550134')).toBe('(250) 555-0134');
  });

  it('leaves anything else exactly as stored', () => {
    // Guessing a format for a number whose shape is unknown is how a perfectly
    // good international number ends up looking wrong on a label.
    expect(formatPhone('+447700900123')).toBe('+447700900123');
    expect(formatPhone('')).toBe('');
  });
});
