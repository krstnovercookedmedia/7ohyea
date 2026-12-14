# Keyword clustering fixes, 2026-12-14 (OWNER PASTE: /admin -> Blog)

Blog posts live in Supabase, so these are find/replace edits to paste into /admin, one post at a time.
Source: OpenSEO keyword clustering report, Search Console Nov 13 to Dec 10 and GA4 organic landing pages for the same window.
Never change a slug or date.

## 1. /blog/custom-7oh-dosage  (title: "Custom 7OH Tablet Formats for Canadian Labs: Specs, COAs and Ordering")

Checked 2026-12-14: the post gives NO dosing guidance (it says a tablet is "a fixed, weighable unit", "not a recommended amount"). It ranks for "7oh dosage" / "7oh dose chart" only because of its slug, which we do not change.
It does break two standing content rules. Fix these four passages.

A. Breaks the "COA by email request, never shipped with an order" rule.
   FIND:    We can usually include batch paperwork with an order, and bulk and wholesale requests are handled separately on our wholesale page.
   REPLACE: The certificate of analysis for the powder a tablet is pressed from is available by email request. Bulk and wholesale requests are handled separately on our wholesale page.
   (keep the link on "wholesale page")

B. Says the finished tablets are tested (only the powders are).
   FIND:    Particle size and flow are controlled so each compressed unit holds the same amount of material, and finished batches are tested for content uniformity and disintegration.
   REPLACE: Particle size and flow are controlled so each compressed unit holds the same amount of material.

C. Same issue in the closing line.
   FIND:    Made and tested in British Columbia, shipped within Canada only, for laboratory and analytical use.
   REPLACE: Made in British Columbia from third-party lab-tested powder, shipped within Canada only, for laboratory and analytical use.
   (If this line is the site-wide footer blurb rather than post text, skip it and tell me.)

D. US framing with no Canadian status. Replace the "Rules are moving" heading and paragraph.
   HEADING:   Canadian status
   PARAGRAPH: As of December 2026, 7-OH is not listed under Canada's Controlled Drugs and Substances Act. US scheduling does not apply in Canada. Read the full answer on our legality page.
   (link "legality page" to /legality; drop the old "current status update" link)

## 2. /blog/mgm-15-vs-7oh  (225 organic sessions, 0 orders in 28 days; 1,233 impressions on the head terms)

The post already links to /blog/mgm-15 and /mgm-15, but only on the bare word "MGM-15". Two edits.

A. Add this as the LAST sentence of the first paragraph (the one starting "7-hydroxymitragynine (7-OH) is an alkaloid found in trace amounts in kratom leaf"):
   New to MGM-15? Read what MGM-15 is and how Canadian labs source it, or see MGM-15 research tablets and powder.
   - "what MGM-15 is and how Canadian labs source it"  -> link to /blog/mgm-15
   - "MGM-15 research tablets and powder"              -> link to /mgm-15

B. Add this short block right after the "MGM-15 vs 7-OH in one minute" section, before "Why MGM-15 is in the news":
   Looking for the material itself? We ship research-grade MGM-15 tablets and powder from British Columbia, within Canada only. For laboratory and analytical use only. See MGM-15 products.
   - "See MGM-15 products" -> link to /mgm-15

## Not changed (decided with evidence)
- /mgm-15 title ("MGM-15 Canada | MGM15 Tablets & Powder"): the page now lists the 98% powder (C$58) as well as the cherry tablet, so the title is accurate. The old "no powder is listed" note was stale.
- /blog/mgm-15: indexed (Google crawled it 2026-12-10), so this is a ranking problem, not an indexing one.
- Links from /cities/mississauga to Toronto and from /cities/surrey to Vancouver already exist.
