import { describe, it, expect } from 'vitest';
import { sanitizeIds, mergeIds, sameIds, MAX_SAVED } from './favoritesSync';

// The saved-list sync fails quietly when it fails: a wrong merge doesn't throw,
// it resurrects something the customer removed or drops something they saved,
// and they find out days later on a different device.

describe('sanitizeIds', () => {
  it('keeps ordinary catalogue slugs, in order', () => {
    expect(sanitizeIds(['fullspectrum-mint-15', 'orange-50'])).toEqual(['fullspectrum-mint-15', 'orange-50']);
  });

  it('drops anything that is not slug-shaped', () => {
    // These are rendered and used to build /product/<id> links, so a path
    // fragment or a scheme has no business being stored.
    expect(sanitizeIds([
      '../../etc/passwd',
      'javascript:alert(1)',
      'https://evil.example/x',
      'a b',
      'UPPER_CASE!',
      '',
      '-leading-dash',
    ])).toEqual([]);
  });

  it('lower-cases and trims, since ids are compared by equality everywhere', () => {
    expect(sanitizeIds([' Orange-50 '])).toEqual(['orange-50']);
  });

  it('ignores non-strings and non-arrays rather than throwing', () => {
    expect(sanitizeIds([1, null, undefined, {}, ['x']])).toEqual([]);
    expect(sanitizeIds(null)).toEqual([]);
    expect(sanitizeIds('orange-50')).toEqual([]);
  });

  it('de-duplicates', () => {
    expect(sanitizeIds(['orange-50', 'orange-50'])).toEqual(['orange-50']);
  });

  it('caps the list, so an authenticated caller cannot post an unbounded write', () => {
    const many = Array.from({ length: MAX_SAVED + 50 }, (_, i) => `p-${i}`);
    expect(sanitizeIds(many)).toHaveLength(MAX_SAVED);
  });

  it('rejects an id longer than the column is meant to hold', () => {
    expect(sanitizeIds(['a'.repeat(65)])).toEqual([]);
    expect(sanitizeIds(['a'.repeat(64)])).toHaveLength(1);
  });
});

describe('mergeIds', () => {
  it('adopts what was saved as a guest, keeping what the account already had', () => {
    // The case this exists for: someone browses, saves three things, then
    // registers. Replacing with the (empty) account list would bin all three at
    // the exact moment they signed up.
    expect(mergeIds(['a', 'b'], ['c'])).toEqual(['a', 'b', 'c']);
  });

  it('puts the device first, because the store is newest-save-first', () => {
    expect(mergeIds(['new'], ['old1', 'old2'])).toEqual(['new', 'old1', 'old2']);
  });

  it('never duplicates an id saved on both sides', () => {
    expect(mergeIds(['a', 'b'], ['b', 'c'])).toEqual(['a', 'b', 'c']);
  });

  it('handles either side being empty', () => {
    expect(mergeIds([], ['a'])).toEqual(['a']);
    expect(mergeIds(['a'], [])).toEqual(['a']);
    expect(mergeIds([], [])).toEqual([]);
  });

  it('caps the merged result', () => {
    const device = Array.from({ length: 150 }, (_, i) => `d-${i}`);
    const account = Array.from({ length: 150 }, (_, i) => `a-${i}`);
    const merged = mergeIds(device, account);
    expect(merged).toHaveLength(MAX_SAVED);
    // The device's own saves survive the cap — losing what someone just saved
    // would be the visible failure; losing the 201st oldest is not.
    expect(merged.slice(0, 150)).toEqual(device);
  });

  it('is a union, which is exactly why it must run only once per account', () => {
    // Documenting the trap: if this ran on every load, an id removed on another
    // device would come straight back from the local list. The once-per-account
    // guard is `syncedFor` in the store — merge on first sign-in, replace after.
    const afterRemovalOnAnotherDevice = ['a'];            // account, 'b' removed
    const staleDevice = ['a', 'b'];                        // still has 'b'
    expect(mergeIds(staleDevice, afterRemovalOnAnotherDevice)).toEqual(['a', 'b']);
  });
});

describe('sameIds', () => {
  it('is true only for the same ids in the same order', () => {
    expect(sameIds(['a', 'b'], ['a', 'b'])).toBe(true);
    expect(sameIds(['a', 'b'], ['b', 'a'])).toBe(false);   // order is the sort order
    expect(sameIds(['a'], ['a', 'b'])).toBe(false);
    expect(sameIds([], [])).toBe(true);
  });

  it('detects a removal, so the push is not skipped when the count is the giveaway', () => {
    expect(sameIds(['a', 'b'], ['a'])).toBe(false);
  });
});
