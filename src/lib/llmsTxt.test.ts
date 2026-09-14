import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// `/llms.txt` is a curated map of the site written to be INGESTED AND QUOTED
// by a language model. That makes it the highest-leverage place on the site for
// a false claim to land: a page misleads whoever reads it, this file misleads
// whoever asks a model about the store, and the model attributes it to us.
//
// 🔴 The SEO audit that asked for this generated a draft describing
// "third-party tested 7-hydroxymitragynine TABLETS" and "purity verification".
// Only the powders are tested. These guards exist so a later "just paste the
// generated one" cannot land that.
const SRC = readFileSync(join(process.cwd(), 'src/app/llms.txt/route.ts'), 'utf8');

function noComments(s: string): string {
  return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}
const CODE = noComments(SRC);

describe('/llms.txt', () => {
  it('is generated from the live catalogue, never a hand-written list', () => {
    expect(CODE).toMatch(/getProducts\(\)/);
    // A literal product id here is a list that goes stale silently — the
    // `FEATURED_IDS` failure, in a file nobody opens.
    expect(CODE).not.toMatch(/\/product\/[a-z0-9-]+\d/);
  });

  it('labels a powder by weight, not as a pack', () => {
    expect(CODE).toMatch(/packTierLabel\(/);
    expect(CODE).not.toMatch(/-pack/);
  });

  // ⚠️ Same rule as robots.ts, and it matters more here: this file is a
  // stronger invitation to index than robots is, and a staging copy publishing
  // its own map is the duplicate-content problem that route exists to close.
  it('serves only on the canonical host', () => {
    expect(CODE).toMatch(/isCanonicalHost\(host\)/);
    expect(CODE).toMatch(/status:\s*404/);
  });

  it('builds every URL through absoluteUrl, never a hardcoded domain', () => {
    expect(CODE).toMatch(/absoluteUrl\(/);
    expect(CODE).not.toMatch(/https:\/\/7ohyea\.ca/);
  });

  it('reads the brand and contact address from config', () => {
    expect(CODE).toMatch(/SITE\.brandName/);
    expect(CODE).toMatch(/SITE\.contactEmail/);
    // A literal address here is exactly what contactEmail.test.ts sweeps for.
    expect(CODE).not.toMatch(/@gmail\.com/);
  });
});

describe('what /llms.txt is allowed to say', () => {
  // 🔴 **Stated POSITIVELY, never as a denial**, and that is not a style
  // preference — it is what the file is for. `testingCopy.test.ts` matches
  // substrings and cannot see a "not", so the first draft's honest
  // *"tablets are not tested per batch"* tripped its own guard. The right
  // response was not an exemption: a model quoting this file can lift
  // "tablets are tested per batch" straight out of a negation, which is the
  // exact failure the sweep exists to prevent, arriving through the one
  // document written to be quoted. So the false sentence is never written at
  // all — only what is true, plus one line asking a reader not to extrapolate.
  it('🔴 states where testing stops, without ever writing the false claim', () => {
    expect(CODE).toMatch(/Nothing further is done to the pressed tablet/i);
    expect(CODE).toMatch(/on the powder, before pressing/i);
    expect(CODE).toMatch(/do not extrapolate/i);
  });

  it('🔴 attributes the testing to the POWDERS', () => {
    expect(CODE).toMatch(/\*\*powders\*\* are third-party lab-tested/i);
  });

  // 🔑 The audit's draft claimed this outright. Every product page offers a COA
  // by email request; none is published.
  it('🔴 says a COA covers the POWDER, and that the site hosts none', () => {
    expect(CODE).toMatch(/covers the \*\*powder a batch was pressed from\*\*/i);
    expect(CODE).toMatch(/by email request/i);
    expect(CODE).toMatch(/the site hosts none/i);
  });

  // No page may name a shipping price — nothing can know whether a live rate or
  // the fallback will apply (`shippingCopy.test.ts`). A file written to be
  // quoted must not be the exception.
  it('names no shipping price', () => {
    expect(CODE).not.toMatch(/\$\d/);
    expect(CODE).toMatch(/quoted from the customer's own address/i);
  });

  // The site is framed for laboratory use and gives no dosing guidance; a model
  // summarising it must not invent either.
  it('says the store makes no health or dosing claims', () => {
    expect(CODE).toMatch(/does not give dosing guidance/i);
    expect(CODE).toMatch(/no health claims/i);
  });
});
