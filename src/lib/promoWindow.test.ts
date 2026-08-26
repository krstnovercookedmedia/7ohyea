import { describe, it, expect } from 'vitest';
import {
  promoState, promoWindowError, toLocalInput, fromLocalInput, PROMO_STATE_LABEL,
} from './promoWindow';

const AT = (s: string) => new Date(s);
const NOW = AT('2026-08-26T12:00:00Z');

describe('promoState', () => {
  it('is active with no window at all', () => {
    // Every code created before starts_at existed has both ends null. They must
    // keep working exactly as before.
    expect(promoState({ active: true }, NOW)).toBe('active');
  });

  it('is scheduled before its start', () => {
    expect(promoState({ active: true, starts_at: '2026-09-01T00:00:00Z' }, NOW)).toBe('scheduled');
  });

  it('is active once the start has passed', () => {
    expect(promoState({ active: true, starts_at: '2026-08-01T00:00:00Z' }, NOW)).toBe('active');
  });

  it('is expired after its end', () => {
    expect(promoState({ active: true, expires_at: '2026-08-01T00:00:00Z' }, NOW)).toBe('expired');
  });

  it('is active inside the window', () => {
    expect(promoState({
      active: true, starts_at: '2026-08-01T00:00:00Z', expires_at: '2026-09-01T00:00:00Z',
    }, NOW)).toBe('active');
  });

  it('reports disabled ahead of any date', () => {
    // Switching a code off has to stop it whatever the window says — otherwise
    // the badge tells you it's scheduled while the switch says off.
    expect(promoState({ active: false, starts_at: '2026-09-01T00:00:00Z' }, NOW)).toBe('disabled');
    expect(promoState({ active: false, expires_at: '2026-01-01T00:00:00Z' }, NOW)).toBe('disabled');
  });

  it('reports scheduled ahead of expired on a backwards window', () => {
    // Misconfigured: ends before it starts. "Hasn't started" is the more useful
    // thing to show while a code is being set up, and it matches the order
    // validateDiscount checks in.
    expect(promoState({
      active: true, starts_at: '2026-09-01T00:00:00Z', expires_at: '2026-08-01T00:00:00Z',
    }, NOW)).toBe('scheduled');
  });

  it('reports used-up when the cap is reached', () => {
    expect(promoState({ active: true, max_uses: 5, uses_count: 5 }, NOW)).toBe('used-up');
    expect(promoState({ active: true, max_uses: 5, uses_count: 6 }, NOW)).toBe('used-up');
    expect(promoState({ active: true, max_uses: 5, uses_count: 4 }, NOW)).toBe('active');
  });

  it('treats a null cap as unlimited', () => {
    // max_uses null means unlimited; `null >= 0` would be true if this were a
    // bare comparison, marking every uncapped code as used up.
    expect(promoState({ active: true, max_uses: null, uses_count: 900 }, NOW)).toBe('active');
  });

  it('counts a missing uses_count as zero', () => {
    expect(promoState({ active: true, max_uses: 1 }, NOW)).toBe('active');
  });

  it('prefers expired over used-up', () => {
    // Both are true; "expired" is the reason the customer is given.
    expect(promoState({
      active: true, expires_at: '2026-01-01T00:00:00Z', max_uses: 1, uses_count: 1,
    }, NOW)).toBe('expired');
  });

  it('has a label for every state', () => {
    for (const s of ['disabled', 'scheduled', 'expired', 'used-up', 'active'] as const) {
      expect(PROMO_STATE_LABEL[s]).toBeTruthy();
    }
  });

  it('treats the exact boundary instants as live', () => {
    // Strict comparisons both ends, matching validateDiscount: a code starting
    // at noon works at noon, and one expiring at noon still works at noon.
    const at = NOW.toISOString();
    expect(promoState({ active: true, starts_at: at }, NOW)).toBe('active');
    expect(promoState({ active: true, expires_at: at }, NOW)).toBe('active');
  });
});

describe('promoWindowError', () => {
  it('accepts an open-ended window', () => {
    expect(promoWindowError(null, null)).toBeNull();
    expect(promoWindowError('2026-09-01T00:00:00Z', null)).toBeNull();
    expect(promoWindowError(null, '2026-09-01T00:00:00Z')).toBeNull();
  });

  it('accepts a window that ends after it starts', () => {
    expect(promoWindowError('2026-09-01T00:00:00Z', '2026-09-30T00:00:00Z')).toBeNull();
  });

  it('rejects a window that ends before it starts', () => {
    // Silently dead otherwise: rejected as expired for its whole life while the
    // list shows "Scheduled" forever.
    expect(promoWindowError('2026-09-30T00:00:00Z', '2026-09-01T00:00:00Z')).toMatch(/after the start/);
  });

  it('rejects a zero-length window', () => {
    const at = '2026-09-01T00:00:00Z';
    expect(promoWindowError(at, at)).toMatch(/after the start/);
  });

  it('ignores unparseable input rather than blocking the save', () => {
    // A half-typed date is the browser's problem, not a reason to refuse.
    expect(promoWindowError('not a date', '2026-09-01T00:00:00Z')).toBeNull();
  });
});

describe('local time round trip', () => {
  it('round-trips a moment through the input format', () => {
    // The property that matters: what the operator typed is what gets stored,
    // and what is stored is what they see again. Minute precision, because
    // that's all datetime-local carries.
    for (const iso of [
      '2026-09-01T00:00:00.000Z',
      '2026-12-31T23:59:00.000Z',
      '2026-06-15T07:30:00.000Z',
    ]) {
      const back = fromLocalInput(toLocalInput(iso));
      expect(new Date(back!).getTime()).toBe(new Date(iso).getTime());
    }
  });

  it('formats in local time, not UTC', () => {
    // Slicing the ISO string was the original bug in the other direction. This
    // asserts the value matches the LOCAL clock reading of the instant, whatever
    // timezone the test runs in — so it holds in CI and in Vancouver alike.
    const iso = '2026-09-01T07:00:00.000Z';
    const d = new Date(iso);
    const p = (n: number) => String(n).padStart(2, '0');
    expect(toLocalInput(iso))
      .toBe(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`);
  });

  it('reads an input value as local time', () => {
    // `new Date('2026-09-01T00:00')` with no zone suffix is local by spec.
    // If this were parsed as UTC, a Vancouver operator's "midnight" would be
    // stored as 5pm the previous day — the bug being fixed.
    const stored = fromLocalInput('2026-09-01T00:00');
    expect(new Date(stored!).getHours()).toBe(0);
    expect(new Date(stored!).getDate()).toBe(1);
  });

  it('treats empty and invalid input as no date', () => {
    expect(toLocalInput('')).toBe('');
    expect(toLocalInput(null)).toBe('');
    expect(toLocalInput(undefined)).toBe('');
    expect(toLocalInput('nonsense')).toBe('');
    expect(fromLocalInput('')).toBeNull();
    expect(fromLocalInput('nonsense')).toBeNull();
  });
});
