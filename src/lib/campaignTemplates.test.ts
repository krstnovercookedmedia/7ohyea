import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SITE } from '@/config/site';
import { CAMPAIGN_TEMPLATES, COA_REQUEST_EMAIL, unfilledPlaceholders, templateWouldOverwrite } from './campaignTemplates';
import { campaignHtml } from './campaign';
import { restockEmailHtml } from './restockAlert';

const all = (t: { subject: string; body: string }) => `${t.subject}\n${t.body}`;

// Owner-approved 2026-11-28 brief: research use only, no health/effect claims,
// no dosing wording, no discounts or offers.
const BANNED = [
  /\b\d+\s*%\s*off\b/i, /\bdiscount\b/i, /\bcoupon\b/i, /\bpromo\b/i, /\buse code\b/i, /\bfree shipping\b/i, /\bsale\b/i,
  /\bpain\b/i, /\brelief\b/i, /\bmood\b/i, /\bsedat/i, /\banalgesic\b/i, /\bopioid/i, /\beuphori/i, /\brelax/i, /\bsleep\b/i,
  /\bdose\b/i, /\bdosing\b/i, /\bdosage\b/i, /\bserving\b/i, /\beffects?\b/i, /\bhealth\b/i,
  /lab-tested/i,
];

describe('campaign templates', () => {
  it('offers the three notes from the brief', () => {
    expect(CAMPAIGN_TEMPLATES.map(t => t.key)).toEqual(['new-product', 'back-in-stock', 'retired']);
  });

  it.each(CAMPAIGN_TEMPLATES.map(t => [t.key, t] as const))('%s uses no banned wording', (_k, t) => {
    for (const re of BANNED) expect(all(t), String(re)).not.toMatch(re);
  });

  it.each(CAMPAIGN_TEMPLATES.map(t => [t.key, t] as const))('%s carries placeholders for the owner to fill', (_k, t) => {
    expect(unfilledPlaceholders(all(t))).toContain('[PRODUCT NAME]');
  });

  it('product notes link the product page and the lot COA, defaulting to the guide', () => {
    for (const t of CAMPAIGN_TEMPLATES.filter(x => x.key !== 'retired')) {
      expect(t.body).toContain('https://7ohyea.ca/product/[PRODUCT ID]');
      expect(t.body).toContain(`Lot COA: email <a href="mailto:${COA_REQUEST_EMAIL}`);
    }
    expect(COA_REQUEST_EMAIL).toBe(SITE.contactEmail);
  });

  it('the retired note names a closest match and links it', () => {
    const t = CAMPAIGN_TEMPLATES.find(x => x.key === 'retired')!;
    expect(t.body).toContain('[CLOSEST MATCH]');
    expect(t.body).toContain('https://7ohyea.ca/7oh-tablets');
  });

  it('every link is absolute — a relative href in an email resolves against nothing', () => {
    for (const t of CAMPAIGN_TEMPLATES) {
      for (const m of t.body.matchAll(/href="([^"]*)"/g)) expect(m[1]).toMatch(/^(https:\/\/|mailto:)/);
    }
  });

  // The property that matters is the SENT email, not the template text:
  // campaignHtml appends the research-use line and the unsubscribe link to
  // every campaign, which is why the templates do not carry them themselves.
  it.each(CAMPAIGN_TEMPLATES.map(t => [t.key, t] as const))('%s, as sent, carries the research-use line and unsubscribe link once', (_k, t) => {
    const html = campaignHtml(t.body, null, 'https://7ohyea.ca/api/unsubscribe?e=a&t=b');
    expect(html.match(/research use only/gi)?.length).toBe(1);
    expect(html).toContain('href="https://7ohyea.ca/api/unsubscribe?e=a&t=b"');
  });

  it('finds unfilled placeholders and nothing else', () => {
    expect(unfilledPlaceholders('Hi [PRODUCT NAME], see [PRODUCT NAME] and [CLOSEST MATCH] [x]')).toEqual(['[PRODUCT NAME]', '[CLOSEST MATCH]']);
    expect(unfilledPlaceholders('Lime 30 is now in the shop.')).toEqual([]);
  });

  it('a typed draft is protected; an empty form or an untouched template is not', () => {
    expect(templateWouldOverwrite('', '')).toBe(false);
    expect(templateWouldOverwrite('  ', '\n')).toBe(false);
    for (const t of CAMPAIGN_TEMPLATES) expect(templateWouldOverwrite(t.subject, t.body)).toBe(false);
    expect(templateWouldOverwrite('My own subject', '')).toBe(true);
    expect(templateWouldOverwrite('', '<p>my draft</p>')).toBe(true);
    // A template the owner has started filling in is their work now.
    const t = CAMPAIGN_TEMPLATES[0];
    expect(templateWouldOverwrite(t.subject.replace('[PRODUCT NAME]', 'Grape 15'), t.body)).toBe(true);
    // Mixing one template's subject with another's body is not "untouched".
    expect(templateWouldOverwrite(CAMPAIGN_TEMPLATES[0].subject, CAMPAIGN_TEMPLATES[1].body)).toBe(true);
  });

  it('imports only the import-free site config (the admin panel is a client component)', () => {
    const src = readFileSync(join(__dirname, 'campaignTemplates.ts'), 'utf8');
    const imports = src.match(/^\s*import\s.*$/gm) || [];
    expect(imports.every(l => /from '@\/config\/site'/.test(l))).toBe(true);
  });
});

describe('admin Campaigns wiring', () => {
  const admin = readFileSync(join(__dirname, '../app/admin/page.tsx'), 'utf8');
  const start = admin.indexOf('function CampaignsSection(');
  const end = admin.indexOf('\nfunction ', start + 10);
  const section = admin.slice(start, end);

  it('found the section', () => {
    expect(start).toBeGreaterThan(0);
    expect(section.length).toBeGreaterThan(1000);
    expect(section.length).toBeLessThan(40000);
  });

  it('asks before replacing a typed draft', () => {
    const fn = section.slice(section.indexOf('const applyTemplate'), section.indexOf('const send = async'));
    expect(fn).toMatch(/if \(templateWouldOverwrite\(subject, body\) && !confirm\(/);
  });

  it('refuses a real send while a placeholder is left', () => {
    const fn = section.slice(section.indexOf('const send = async'));
    expect(fn.slice(0, 800)).toMatch(/unfilledPlaceholders\(subject \+ ' ' \+ body\)[\s\S]*?if \(unfilled\.length\)[^\n]*return;/);
  });

  it('renders one button per template', () => {
    expect(section).toMatch(/CAMPAIGN_TEMPLATES\.map\(t => \([\s\S]*?onClick=\{\(\) => applyTemplate\(t\)\}/);
  });
});

describe('restock alert email', () => {
  // The COA guide link was removed (owner, 2026-11-28): the COA is in every
  // product's image carousel, which this email's button already leads to.
  it('no longer links the COA guide', () => {
    const html = restockEmailHtml('Lime 30', 'https://7ohyea.ca/product/lime-30');
    expect(html).not.toMatch(/how-to-read-coa|COA guide/i);
    expect(html).toContain('href="https://7ohyea.ca/product/lime-30"');
  });
});
