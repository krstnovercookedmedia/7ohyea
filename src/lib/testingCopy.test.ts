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
import { TABLET_TESTING_CLAIMS } from './testingClaims';

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    // 🔴 `testingClaims.ts` is excluded because it IS the list of forbidden
    // phrases — every pattern and every explanation quotes one, so sweeping it
    // reports the rule as a violation of itself. Stripping comments cannot help:
    // there the phrases are regex and string literals, which is what a stripper
    // is required to leave alone. Same trap as this file's own header prose,
    // and as `cron.test.ts`. It renders to no customer.
    else if (/\.tsx?$/.test(full) && !full.includes('.test.')
             && !full.endsWith('testingClaims.ts')) out.push(full);
  }
  return out;
}

// Comments stripped first — this file's own prose quotes every phrase it
// forbids, and so do the notes in page.tsx explaining the correction. Matching
// raw text would report the explanation as the bug. Same guard as cron.test.ts.
//
// 🔴 LINE COMMENTS MUST GO FIRST, and getting this order wrong made the whole
// sweep blind to most of products.ts. A `//` comment there ends with the path
// glob `/products/*` — so with block comments stripped first, that stray `/*`
// opened a comment the regex ran to the NEXT `*/`, 263 lines later. It deleted
// **16,116 of the file's 50,657 characters**: every product `desc` and `blurb`,
// `EDU`, and the entire FAQ — exactly the prose this file exists to police, and
// exactly the prose CLAUDE.md records as having been hand-corrected there.
// Nothing failed; the sweep just quietly stopped looking.
// Same bug as the unterminated `/*` in globals.css (see css.test.ts), in a
// stripper rather than a stylesheet: counting openers against closers cannot
// find it, because the totals stay balanced.
// The line-comment pattern is anchored to line start, so running it first
// removes that whole line — stray `/*` included — and still leaves `https://`
// inside strings alone.
const strip = (s: string) =>
  s.replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

// 🔴 SPRINT-BRIEF EXCEPTION (2026-11-25). The 30/60/90 sprint brief supplied
// these titles and meta descriptions, and the agency instructed that they ship
// VERBATIM after being told they conflict with the owner's record above (only
// the POWDERS are tested; COAs are sent by email, not posted). So the exact
// strings are allowed and nothing else is: they are removed from a file before
// the sweep reads it, so a new sentence making the same claim — anywhere,
// including beside these — still fails. Re-word one and it stops matching here
// and the guard bites again, which is intended: changing them is a decision.
const SPRINT_BRIEF_COPY = [
  'Buy 7OH Canada | Lab-Tested 7-OH Tablets, 7OHYEA',
  'Lab-tested 7-hydroxymitragynine research tablets in 15, 30 and 50 mg. Pressed in British Columbia, COA posted, ships Canada-wide. Research use only.',
  'Shop 7OH Tablets & Powder Canada | Lab-Tested',
  'Browse lab-tested 7OH tablets (15, 30, 50 mg), MGM-15, mitragynine and powder. Third-party COAs, ships from BC. Research use only.',
  '50 mg 7-hydroxymitragynine research tablet, orange. Third-party lab report posted for the source powder. Ships from BC. Research use only, not for human consumption.',
  '30 mg 7-hydroxymitragynine research tablet, strawberry lime. COA posted for the powder used. Ships Canada-wide from BC. Research use only.',
  '30 mg MGM-15 research tablet, cherry. Higher-concentration material with a lab report for the source powder. Ships from BC. Research use only.',
  '30 mg 7-hydroxymitragynine research tablet, blue raspberry. Verified purity, lab report posted for the source powder. Research use only.',
  '15 mg 7-hydroxymitragynine research tablet, berry cherry. Batch-tested for consistent alkaloid content. Ships from BC. Research use only.',
  '100 mg mitragynine extract research tablet, lemon. Lab-tested for consistent mitragynine content. Ships from BC. Research use only.',
];
const unbrief = (s: string) => SPRINT_BRIEF_COPY.reduce((acc, t) => acc.split(t).join(''), s);

const FILES = walk(join(process.cwd(), 'src'))
  // The imported Wix blog posts are third-party editorial about the compound in
  // general, not this store's process claims, and they are stored in the
  // database anyway — these routes only hold the six shipped fallbacks.
  .filter(f => !f.includes('/api/blog/'))
  // ⚠️ `blogIngest.ts` DEFINES the banned claims, as regexes, so the sweep reads
  // its own patterns as offences — the guard tripping on the guard. Skipped for
  // the same reason `brand.test.ts` skips `src/config/brand.ts`: that is where
  // the forbidden values live, and a mutation planted there proves nothing.
  // Safe because the file holds no customer-facing prose — it turns an incoming
  // webhook into a row, and the claims it carries are patterns to match, not
  // sentences anyone reads. Its own coverage is in `blogIngest.test.ts`.
  .filter(f => !/\/blogIngest\.(ts|test\.ts)$/.test(f))
  .map(f => ({ f: f.replace(process.cwd() + '/', ''), src: unbrief(strip(readFileSync(f, 'utf8'))) }));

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

  it('🔴 "lab-tested" never sits directly on the word TABLET', () => {
    // 🔑 The header above explains why a bare "lab-tested" is not banned: the
    // true claim and the false one share the phrase. This is the one shape
    // that cannot be read either way — the adjective attached to the noun it
    // is false about.
    //
    // Found live 2026-09-14, in a city page's Product JSON-LD: "Premium
    // lab-tested 7-hydroxymitragynine tablets with fast shipping to Toronto".
    // The 2026-09-06 sweep corrected 36 instances in `cities.ts` and missed
    // this one because it sat inside a schema object rather than in page copy
    // — which is precisely the argument for a pattern rather than a re-read.
    // ⚠️ **The budget is 30 characters and it was MEASURED, because a looser
    // one flags the correct sentence.** The window has to separate the
    // adjective sitting on the noun from a true sentence that happens to name
    // both, and those are much further apart than they look:
    //
    //   "lab-tested 7OH tablets"                              →  5 chars  ✗ banned
    //   "lab-tested 7-hydroxymitragynine tablets"             → 22 chars  ✗ banned
    //   "lab-tested for purity and alkaloid content
    //      before a tablet is made"                           → 41 chars  ✓ true
    //   "lab-tested for alkaloid content and purity
    //      before they go into a tablet"                      → 47 chars  ✓ true
    //
    // At 60 the two `/about` and `/` sentences — which are the *correct*
    // wording, naming the powder and using "tablet" only to say WHEN — both
    // fail. 30 sits in the gap with margin at either end. **Re-measure before
    // widening it**; the same lesson as the shipping tier check, in the
    // opposite direction.
    //
    // ⚠️ The character class excludes quotes, commas and braces, so adjacent
    // object keys are not a phrase: `purity: 'Lab-tested', form: 'Pressed
    // tablet'` in `products.ts` is a field value labelled "Purity of the input
    // powder" on screen, not a sentence about a tablet.
    expect(offenders(/\blab[- ]tested[\w\s-]{0,30}\btablets?\b/i)).toEqual([]);
    expect(offenders(/\btablets?\b[^.!?]{0,40}\bare lab[- ]tested\b/i)).toEqual([]);
  });

  it('🔴 no microbial-screen result, because the COA does not carry one', () => {
    // Removed from the product page's Lab report tab 2026-09-12, after a
    // customer asked to see "Salmonella / E. coli — Not detected" on the
    // certificate and it was not on there. The row predated this sweep, which
    // is the only reason it survived it: a named pathogen with a stated result
    // is the most specific, most checkable claim the site was making about a
    // document, and the document does not make it.
    //
    // ⚠️ This bans the CLAIM, not the vocabulary. `/api/blog/[slug]` explains
    // how to read a COA and legitimately names both organisms while describing
    // what a microbial screen contains — a general article, not an assertion
    // about our own certificate. So the pattern requires a RESULT beside the
    // organism, which is what turns a description into a claim.
    expect(offenders(/(salmonella|e\.?\s?coli)[^.!?]{0,40}(not detected|below limit|pass(ed)?|negative|clear)/i)).toEqual([]);
    expect(offenders(/(not detected|below limit|negative)[^.!?]{0,40}(salmonella|e\.?\s?coli)/i)).toEqual([]);
  });

  it('🔴 no pharmaceutical-grade or GMP claim, which was hiding in a city page', () => {
    // A standing rule from CLAUDE.md that predates this change — nobody has
    // produced that certification, and it turns a research-use product into a
    // regulated medical one. It was in the Toronto page's body copy, found only
    // because this sweep read every sentence about how the tablets are made.
    // `[\s-]`, not a space: "pharmaceutical-grade" sat in the Vancouver page
    // past this guard until 2026-12-08.
    expect(offenders(/pharmaceutical[\s-](grade|standards?)/i)).toEqual([]);
    expect(offenders(/\bGMP\b/)).toEqual([]);
    expect(offenders(/Health Canada[- ]approved/i)).toEqual([]);
  });

  it('🔴 nothing promises labelling or packaging that does not exist yet', () => {
    // Client, 2026-09-09: "remove 'clearly labeled' for now since I don't have
    // proper labels and packaging yet." Same shape as the finished-tablet
    // testing claims and worse in one way — a customer can check this one
    // against the parcel in their hands the day it arrives.
    // It was in TWO places: the home page's reassurance row, which is what was
    // reported, and `/legality` saying "each item is labelled with its batch
    // information" — the page whose entire job is claims that hold up. The
    // second was found by sweeping for the phrasing, which is the reason this
    // guard exists rather than a note.
    expect(offenders(/clearly labell?ed/i)).toEqual([]);
    expect(offenders(/\b(each|every)\s+(item|tablet|bottle|package|order)\b[^.!?]{0,60}\blabell?ed/i)).toEqual([]);
    // "labelled with ITS batch/strength" is us describing our own packaging.
    // ⚠️ Deliberately narrower than "labelled with …": the storage FAQ in
    // products.ts tells the CUSTOMER to keep material "labelled with batch and
    // date", which is advice about their container and must keep working.
    expect(offenders(/labell?ed with its\b/i)).toEqual([]);
    // Nor a claim that the printed strength has been confirmed against content
    // — that is the per-tablet measurement claim wearing different words.
    expect(offenders(/number on the label is the number/i)).toEqual([]);
  });

  it('⚠️ the storage FAQ may still tell a customer to label their own container', () => {
    // The mirror of the test above, so a later tightening of those patterns
    // cannot quietly delete legitimate advice. This is about the reader's jar,
    // not our packaging.
    const p = FILES.find(({ f }) => f === 'src/lib/products.ts')!.src;
    expect(p).toMatch(/labell?ed with batch and date/i);
  });

  it('🔴 the shared claim list holds over src/ too', () => {
    // The same patterns `launchCopy.test.ts` runs over the migration email
    // draft. Deliberately additive rather than a replacement for the richer
    // per-shape assertions above: what it buys is that the two surfaces cannot
    // drift, which is exactly how "same batch testing" survived in LAUNCH.md
    // for five days after being deleted from ~50 places here.
    const bad: string[] = [];
    for (const { re, why } of TABLET_TESTING_CLAIMS) {
      for (const f of offenders(re)) bad.push(`${f}: ${re} — ${why}`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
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
