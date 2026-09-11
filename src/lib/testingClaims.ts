/**
 * The claims this store may not make about its finished TABLETS.
 *
 * 🔴 What is true (owner, 2026-09-06): the 7OH, MGM-15 and mitragynine
 * **powders** are third-party lab-tested before the tablets are pressed, and
 * the tablets are made at a local BC facility to 7OHYEA's own formulation from
 * those powders. Nothing is repackaged from an unknown source.
 *
 * What is NOT true: that the finished tablets are tested after production.
 *
 * ⚠️ Why this list lives in its own module rather than inside one test file.
 * The rule has to hold in two different places that are checked by two
 * different sweeps: the **code** (`testingCopy.test.ts` over `src/`) and the
 * **migration email draft** (`launchCopy.test.ts` over `LAUNCH.md`). It was
 * written in the code sweep only, and on 2026-09-11 that gap showed: the draft
 * still opened with "same products, same batch testing, same people" — the
 * claim deleted from ~50 places in the code five days earlier, surviving in the
 * one message that reaches every past customer at once. Two hand-maintained
 * copies of a rule is how that happens again, so there is one list and both
 * sweeps read it.
 *
 * ⚠️ These patterns are for PROSE A CUSTOMER READS. They deliberately do not
 * look for "third-party lab-tested", because the true and the false claims
 * share that vocabulary — they look for the shapes that can only be read as a
 * claim about a finished tablet. `testingCopy.test.ts` keeps its own richer,
 * per-shape assertions on top of these; this is the portable subset.
 */

export interface TestingClaim {
  /** What a violation looks like. */
  re: RegExp;
  /** Why it is false — quoted back in the failure so the fix is obvious. */
  why: string;
}

export const TABLET_TESTING_CLAIMS: TestingClaim[] = [
  {
    re: /\bbatch[- ]test/i,
    why: 'the finished tablets are not batch tested — the input powder is tested before pressing',
  },
  {
    re: /\b(every|each)\s+batch\b[^.!?]{0,80}\b(tested|lab|verif|certificat|COA)/i,
    why: 'no batch of tablets is tested before it ships',
  },
  {
    re: /\b(tablets?)\s+(are|is|was|were|get|gets)\s+(independently\s+|third-party\s+)?(lab[- ])?(tested|verified)/i,
    why: 'the powder is tested, not the tablet',
  },
  { re: /lab-verified/i, why: 'nothing about the tablet is lab-verified' },
  {
    re: /nothing goes out untested/i,
    why: 'every tablet goes out untested — only the input powder was tested',
  },
  { re: /batches lab-tested/i, why: 'no percentage of tablet batches is tested' },
  {
    re: /measured alkaloid content per tablet/i,
    why: 'no per-tablet content has been measured',
  },
  { re: /tablet weight uniformity/i, why: 'no uniformity testing is done' },
  {
    re: /certificate[^.!?]{0,60}matches[^.!?]{0,40}(batch|what arrives|you receive)/i,
    why: 'the COA covers the input powder and carries no batch number for the parcel',
  },
  {
    re: /(published|posted on our site)[^.!?]{0,30}(COA|certificate)/i,
    why: 'COAs are offered by email request, not published on the site',
  },
  {
    re: /pharmaceutical (grade|standards?)/i,
    why: 'nobody has produced that certification, and it reframes a research-use product as a medical one',
  },
  { re: /\bGMP\b/, why: 'no GMP certification exists for this facility' },
  { re: /Health Canada[- ]approved/i, why: 'it is not approved by Health Canada' },
];
