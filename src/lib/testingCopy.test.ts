// The site may not claim the finished TABLETS are lab-tested.
//
// 🔴 What is true, from the owner (2026-09-06):
//   * the 7OH, MGM-15 and mitragynine POWDERS are third-party lab-tested
//     before the tablets are pressed;
//   * the tablets are made at a local facility in British Columbia to 7OHYEA's
//     own formulation and specifications, from those powders;
//   * nothing is repackaged from an unknown source.
//
// What is NOT true, and what the site said in ~50 places until this test was
// written: that every batch of tablets is tested before it ships, that a
// certificate matches the batch number on what arrives, that certificates are
// published on the site, or that a tablet's alkaloid content has been measured.
//
// This is the hardest class of copy to keep honest, because the true and the
// false versions share their vocabulary — both contain "third-party
// lab-tested". So these guards do not look for that phrase. They look for the
// specific shapes that can only be read as a claim about a finished tablet.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(full) && !full.includes('.test.')) out.push(full);
  }
  return out;
}

// Comments stripped first — this file's own prose quotes every phrase it
// forbids, and so do the notes in page.tsx explaining the correction. Matching
// raw text would report the explanation as the bug. Same guard as cron.test.ts.
const strip = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

const FILES = walk(join(process.cwd(), 'src'))
  // The imported Wix blog posts are third-party editorial about the compound in
  // general, not this store's process claims, and they are stored in the
  // database anyway — these routes only hold the six shipped fallbacks.
  .filter(f => !f.includes('/api/blog/'))
  .map(f => ({ f: f.replace(process.cwd() + '/', ''), src: strip(readFileSync(f, 'utf8')) }));

const offenders = (re: RegExp) =>
  FILES.filter(({ src }) => re.test(src)).map(({ f }) => f);

describe('testing claims describe the powder, never the tablet', () => {
  it('🔴 nothing says every/each batch is tested', () => {
    // The single most common form of the false claim, and the one that reads
    // most naturally — which is why it was in the marquee, the home page, three
    // page descriptions, /about, /learn, /shop and eight city pages at once.
    expect(offenders(/\b(every|each)\s+batch\b[^.!?]{0,80}\b(tested|lab|verif|certificat|COA)/i)).toEqual([]);
    expect(offenders(/\b(tested|lab-tested|verified)\b[^.!?]{0,40}\b(every|each)\s+batch\b/i)).toEqual([]);
  });

  it('🔴 nothing claims a tablet itself was tested or measured', () => {
    expect(offenders(/\b(tablets?|batch(es)?)\s+(are|is|was|were|get|gets)\s+(independently\s+|third-party\s+)?(lab[- ])?(tested|verified)/i)).toEqual([]);
    expect(offenders(/lab-verified/i)).toEqual([]);
    expect(offenders(/measured alkaloid content per tablet/i)).toEqual([]);
    expect(offenders(/tablet weight uniformity/i)).toEqual([]);
  });

  it('🔴 nothing says a certificate matches the tablet that arrives', () => {
    // Two separate untruths in one sentence: that the tablet has a certificate,
    // and that its batch number is on the parcel. The COA covers the input
    // powder, and the customer has to ask for it.
    expect(offenders(/certificate[^.!?]{0,60}matches[^.!?]{0,40}(batch|what arrives|you receive)/i)).toEqual([]);
    expect(offenders(/batch number[^.!?]{0,60}(certificate|COA)/i)).toEqual([]);
  });

  it('🔴 nothing says certificates are published on the site', () => {
    // They are not. Every product page offers the COA by email request, so
    // "posted on our site" / "published COAs" sent a customer looking for a
    // page that does not exist — false on its own terms, separately from the
    // testing question.
    expect(offenders(/(published|posted on our site|public)[^.!?]{0,30}(COA|certificate)/i)).toEqual([]);
    expect(offenders(/(COA|certificate)[^.!?]{0,40}(is public|are public|posted on our site|published on)/i)).toEqual([]);
  });

  it('🔴 no "nothing goes out untested" or a 100% batch-testing stat', () => {
    expect(offenders(/nothing goes out untested/i)).toEqual([]);
    expect(offenders(/batches lab-tested/i)).toEqual([]);
  });

  it('🔴 no pharmaceutical-grade or GMP claim, which was hiding in a city page', () => {
    // A standing rule from CLAUDE.md that predates this change — nobody has
    // produced that certification, and it turns a research-use product into a
    // regulated medical one. It was in the Toronto page's body copy, found only
    // because this sweep read every sentence about how the tablets are made.
    expect(offenders(/pharmaceutical (grade|standards?)/i)).toEqual([]);
    expect(offenders(/\bGMP\b/)).toEqual([]);
    expect(offenders(/Health Canada[- ]approved/i)).toEqual([]);
  });

  it('the true claim is still made, and names the powder', () => {
    // The guards above only prove the false version is gone. This proves the
    // page did not go silent instead: a store that says nothing about testing
    // has thrown away something real and true.
    const src = FILES.find(({ f }) => f === 'src/app/page.tsx')!.src;
    expect(src).toMatch(/powders?/i);
    expect(src).toMatch(/third-party/i);
    expect(src).toMatch(/formulation and specifications/i);
    expect(src).toMatch(/repackaged from an unknown source/i);
  });
});
