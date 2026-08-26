import { describe, it, expect } from 'vitest';
import {
  parseFaqs, parseCanned, DEFAULT_FAQS, DEFAULT_CANNED,
} from './chatDefaults';

// These parsers decide what the chat widget shows when the admin has customised
// it — and, until now, they conflated two different answers.
//
// "Nobody has configured this" and "the operator deliberately removed every
// row" both came out as the six shipped defaults, because the guard was
// `Array.isArray(v) && v.length`. So an admin who deleted all the quick
// questions and saved got `[]` written to site_content, and `[]` fell back to
// the defaults on the next load: the rows reappeared, and there was no way to
// turn the FAQ list off at all. Deleting them looked like it had worked right up
// until the page was refreshed.

describe('parseFaqs', () => {
  it('falls back to defaults when the key has never been set', () => {
    expect(parseFaqs(undefined)).toEqual(DEFAULT_FAQS);
    expect(parseFaqs('')).toEqual(DEFAULT_FAQS);
  });

  it('honours a deliberately empty list', () => {
    // The fix. An operator who removes every question and saves must get an
    // empty list back, not the defaults they just deleted.
    expect(parseFaqs('[]')).toEqual([]);
  });

  it('returns stored questions', () => {
    const stored = [{ q: 'Do you ship to Yukon?', a: 'Yes, tracked.' }];
    expect(parseFaqs(JSON.stringify(stored))).toEqual(stored);
  });

  it('drops rows missing a question or an answer', () => {
    // A half-typed row must not reach the widget as a tappable question with no
    // answer behind it.
    const stored = [
      { q: 'Real', a: 'Answer' },
      { q: 'No answer', a: '' },
      { q: '', a: 'No question' },
    ];
    expect(parseFaqs(JSON.stringify(stored))).toEqual([{ q: 'Real', a: 'Answer' }]);
  });

  it('falls back on unparseable JSON rather than throwing', () => {
    // site_content is a text column; a truncated or hand-edited value must not
    // take the chat widget down.
    expect(parseFaqs('{not json')).toEqual(DEFAULT_FAQS);
    expect(parseFaqs('null')).toEqual(DEFAULT_FAQS);
  });

  it('falls back when the JSON is valid but not an array', () => {
    expect(parseFaqs('{"q":"x","a":"y"}')).toEqual(DEFAULT_FAQS);
    expect(parseFaqs('"a string"')).toEqual(DEFAULT_FAQS);
    expect(parseFaqs('42')).toEqual(DEFAULT_FAQS);
  });

  it('survives junk inside the array', () => {
    expect(parseFaqs('[null, 3, {"q":"ok","a":"yes"}]')).toEqual([{ q: 'ok', a: 'yes' }]);
  });
});

describe('parseCanned', () => {
  it('falls back to defaults when unset', () => {
    expect(parseCanned(undefined)).toEqual(DEFAULT_CANNED);
    expect(parseCanned('')).toEqual(DEFAULT_CANNED);
  });

  it('honours a deliberately empty list', () => {
    expect(parseCanned('[]')).toEqual([]);
  });

  it('drops rows missing a label or text', () => {
    const stored = [
      { label: 'Shipping', text: 'Flat $12.' },
      { label: 'Empty', text: '' },
      { label: '', text: 'No label' },
    ];
    expect(parseCanned(JSON.stringify(stored))).toEqual([{ label: 'Shipping', text: 'Flat $12.' }]);
  });

  it('falls back on junk', () => {
    expect(parseCanned('nope')).toEqual(DEFAULT_CANNED);
    expect(parseCanned('{}')).toEqual(DEFAULT_CANNED);
  });
});

describe('the shipped defaults', () => {
  it('are complete', () => {
    // Every default is rendered straight into the widget, so a blank one would
    // be a tappable question with no answer.
    for (const f of DEFAULT_FAQS) {
      expect(f.q.trim(), JSON.stringify(f)).not.toBe('');
      expect(f.a.trim(), JSON.stringify(f)).not.toBe('');
    }
    for (const c of DEFAULT_CANNED) {
      expect(c.label.trim(), JSON.stringify(c)).not.toBe('');
      expect(c.text.trim(), JSON.stringify(c)).not.toBe('');
    }
  });

  it('survive a round trip through storage', () => {
    // "Restore defaults" writes them out and the next load reads them back.
    expect(parseFaqs(JSON.stringify(DEFAULT_FAQS))).toEqual(DEFAULT_FAQS);
    expect(parseCanned(JSON.stringify(DEFAULT_CANNED))).toEqual(DEFAULT_CANNED);
  });

  it('have unique canned labels', () => {
    // The labels are the buttons in a conversation; two identical ones are
    // indistinguishable at the point of use.
    const labels = DEFAULT_CANNED.map(c => c.label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});
