import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { mailtoReplyHref, gmailReplyHref, replySubject, replyBody, replyAddress, REPLY_QUOTE_MAX } from './inquiryReply';

const row = {
  email: 'buyer@example.com', name: 'Dana Smith', type: 'wholesale',
  subject: 'Bulk pricing', message: 'Hi there\nWe need 500 units.', created_at: '2026-09-29T18:00:00Z',
};

const decode = (href: string) => {
  const u = new URL(href);
  return { to: u.pathname || u.searchParams.get('to'), subject: u.searchParams.get('subject') ?? u.searchParams.get('su'), body: u.searchParams.get('body') };
};

describe('the reply links', () => {
  it('address the inquirer, with their subject and message quoted', () => {
    const m = decode(mailtoReplyHref(row)!);
    expect(m.to).toBe('buyer@example.com');
    expect(m.subject).toBe('Re: Bulk pricing');
    expect(m.body).toMatch(/^Hi Dana,\n/);
    expect(m.body).toContain('> Hi there\n> We need 500 units.');
  });

  it('offer Gmail too, since a bare mailto does nothing without a mail app', () => {
    const g = new URL(gmailReplyHref(row)!);
    expect(g.origin + g.pathname).toBe('https://mail.google.com/mail/');
    expect(g.searchParams.get('view')).toBe('cm');
    expect(g.searchParams.get('to')).toBe('buyer@example.com');
    expect(g.searchParams.get('su')).toBe('Re: Bulk pricing');
    expect(g.searchParams.get('body')).toContain('> We need 500 units.');
  });

  it('refuse an address that could rewrite the URL', () => {
    for (const bad of ['a@b.com?cc=x@y.com', 'a@b.com&bcc=x@y.com', 'a b@c.com', 'a@b.com#x', 'nope', '', 'a@b']) {
      expect(replyAddress(bad), bad).toBeNull();
      expect(mailtoReplyHref({ ...row, email: bad }), bad).toBeNull();
      expect(gmailReplyHref({ ...row, email: bad }), bad).toBeNull();
    }
    expect(replyAddress('  Mixed.Case+tag@Example.co.uk ')).toBe('Mixed.Case+tag@Example.co.uk');
  });

  it('never let the message break out of the body parameter', () => {
    const href = mailtoReplyHref({ ...row, message: 'x&cc=evil@example.com?subject=hi#frag' })!;
    const u = new URL(href);
    expect([...u.searchParams.keys()]).toEqual(['subject', 'body']);
    expect(u.searchParams.get('body')).toContain('x&cc=evil@example.com?subject=hi#frag');
  });

  it('fall back to a sensible subject, without stacking Re:', () => {
    expect(replySubject({ ...row, subject: '' })).toBe('Re: your wholesale inquiry');
    expect(replySubject({ ...row, subject: null, type: 'partner' })).toBe('Re: your partner application');
    expect(replySubject({ ...row, subject: null, type: 'contact' })).toBe('Re: your message');
    expect(replySubject({ ...row, subject: 'RE: order' })).toBe('RE: order');
  });

  it('greet without a name when none was given', () => {
    expect(replyBody({ ...row, name: null })).toMatch(/^Hi,\n/);
  });

  it('cap a long quote so the URL is not cut off mid-sequence', () => {
    const body = replyBody({ ...row, message: 'a'.repeat(5000) });
    expect(body.length).toBeLessThan(REPLY_QUOTE_MAX + 200);
    expect(body).toContain('[…]');
  });
});

describe('the Form inquiries card', () => {
  const src = readFileSync(path.join(process.cwd(), 'src', 'app', 'admin', 'page.tsx'), 'utf8');
  const start = src.indexOf('function InquiriesSection(');
  const body = src.slice(start, src.indexOf('\nfunction ', start + 10));

  it('renders both reply links from the shared helpers', () => {
    expect(start).toBeGreaterThan(0);
    expect(body).toMatch(/href=\{mailto\}/);
    expect(body).toMatch(/href=\{gmail\}[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
    expect(body).toContain('Reply by email');
    // No hand-built mailto left behind to drift from the helper.
    expect(body).not.toMatch(/`mailto:\$\{/);
  });

  it('marks the inquiry read when a reply is opened', () => {
    expect(body).toMatch(/const markRead = \(\) => \{ if \(!r\.read\) void patch\(r\.id, true\); \}/);
    expect(body.match(/onClick=\{markRead\}/g)?.length).toBe(2);
  });
});
