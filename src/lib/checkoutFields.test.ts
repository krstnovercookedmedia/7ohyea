import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * Checkout autofill.
 *
 * Reported by QA as "17 form fields missing id/name, 4 inputs with no label".
 * The label part was half right — the input is nested inside its `<label>`, so
 * it is implicitly associated — but the consequence the report drew was
 * correct and worse than stated: with no `autocomplete` token, no browser
 * autofills a checkout field reliably. Browsers match on these WHATWG tokens,
 * not on the placeholder or the visible label text.
 *
 * ~99% of this store's traffic is mobile, where the alternative to autofill is
 * typing a full address on a phone. That is where carts get abandoned.
 */
const src = readFileSync(new URL('../app/cart/page.tsx', import.meta.url), 'utf8');

describe('every checkout field can be autofilled', () => {
  const REQUIRED: [string, string][] = [
    ['Full name', 'name'],
    ['Email', 'email'],
    ['Phone', 'tel'],
    ['Street address', 'street-address'],
    ['City', 'address-level2'],
    ['Postal code', 'postal-code'],
  ];

  for (const [label, token] of REQUIRED) {
    it(`${label} carries autoComplete="${token}"`, () => {
      const line = src.split('\n').find(l => l.includes(`<FormField label="${label}"`));
      expect(line, `no FormField for ${label}`).toBeTruthy();
      expect(line!).toContain(`autoComplete="${token}"`);
    });
  }

  it('gives the phone and email fields the right mobile keyboard', () => {
    const phone = src.split('\n').find(l => l.includes('<FormField label="Phone"'))!;
    expect(phone).toContain('inputMode="tel"');
    const email = src.split('\n').find(l => l.includes('<FormField label="Email"'))!;
    expect(email).toContain('inputMode="email"');
  });
});

describe('FormField wires the input up properly', () => {
  const field = src.slice(src.indexOf('function FormField'));

  it('associates the label explicitly, not just by nesting', () => {
    // Implicit association works for screen readers; explicit is what password
    // managers and autofill heuristics look for, and aria-describedby needs a
    // real id to point at.
    expect(field).toContain('htmlFor={fieldId}');
    expect(field).toContain('id={fieldId}');
  });

  it('announces an invalid field rather than relying on colour alone', () => {
    expect(field).toContain('aria-invalid');
    expect(field).toContain('aria-describedby');
  });

  it('points aria-describedby at the message it actually renders', () => {
    // A dangling id is worse than none: the field claims a description that
    // does not exist.
    expect(field).toContain('id={msgId}');
    expect(field).toMatch(/aria-describedby=\{error \|\| hint \? msgId : undefined\}/);
  });

  it('passes autoComplete through to the input', () => {
    expect(field).toContain('autoComplete={autoComplete}');
  });
});
