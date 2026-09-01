import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';

// Live chat has to fail loudly, on both ends.
//
// The failure that prompted this: a customer's message reached neither the admin
// panel nor anything else, and NOTHING anywhere said so. The widget added the
// message to the thread optimistically and then checked `if (d.conversationId)`
// — so a 500 simply skipped the success branch. No error state existed at all
// (the component had no such state to set), leaving the visitor looking at their
// own message as though it had been delivered. Meanwhile the route returned the
// raw database error to the browser and recorded nothing, so error_log was empty
// and the admin's Messages tab was just… empty too.
//
// Both halves are asserted here because either one alone still hides the fault:
// reporting with no visitor-facing error means the customer is still misled, and
// a visitor-facing error with no report means nobody can find out why.

const strip = (s: string) => s.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
const read = (...p: string[]) => strip(readFileSync(join(__dirname, '..', ...p), 'utf8'));

describe('chat route reports failures instead of swallowing them', () => {
  const route = read('app', 'api', 'chat', 'route.ts');

  it('reports a failed conversation insert', () => {
    expect(route).toMatch(/reportError\(\s*'chat\.conversation'/);
  });

  it('reports a failed message insert', () => {
    expect(route).toMatch(/reportError\(\s*'chat\.message'/);
  });

  it('does not hand the raw database error to the browser', () => {
    // `error.message` from PostgREST names the table and the missing column,
    // which tells a prober the schema. The reason belongs in error_log.
    expect(route).not.toMatch(/error:\s*error\.message/);
    expect(route).not.toMatch(/error:\s*msgErr\.message/);
  });
});

describe('chat widget tells the visitor when a message did not send', () => {
  const widget = read('components', 'ChatWidget.tsx');

  it('has an error state', () => {
    expect(widget).toContain('sendError');
  });

  it('handles a 200 whose body carries no conversation id', () => {
    // The original had `if (d.conversationId) { ... }` and no else, so this exact
    // case — the one the outage produced — fell through in silence.
    //
    // `[^}]*` rather than a character budget: an earlier version of this test
    // allowed 120 characters of anything, which let the match run past the end
    // of the else block and find the `failed(` in the catch below. Emptying the
    // else branch still passed. Barring `}` keeps the match inside the block.
    expect(widget).toMatch(/\}\s*else\s*\{[^}]*failed\(/);
  });

  it('handles a thrown request too', () => {
    expect(widget).not.toMatch(/catch\s*\{\s*\/\*\s*keeps echoed message/);
    expect(widget).toMatch(/catch\s*\{[^}]*failed\(/);
  });

  it('renders the error where the visitor will see it', () => {
    expect(widget).toMatch(/role="alert"/);
  });

  it('offers the contact address as a way through', () => {
    // "Try again" is useless when every message is being rejected.
    expect(widget).toMatch(/mailto:\$\{SITE\.contactEmail\}/);
  });

  it('puts the unsent text back in the box', () => {
    // Retyping a long question because the server was down is its own insult.
    expect(widget).toMatch(/setInput\(text\)/);
  });
});

// 🔴 A conversation id that the server no longer recognises used to be a
// PERMANENT dead end. The widget keeps the id in localStorage, the route
// answered 404, and nothing ever cleared it — so every subsequent message came
// back "Not found. Your message is back in the box", forever, and the only
// remedy was clearing site data. Seen on the live site.
describe('a stale conversation id recovers instead of wedging chat', () => {
  const route = read('app', 'api', 'chat', 'route.ts');
  const widget = read('components', 'ChatWidget.tsx');

  it('the route marks the 404 as recoverable', () => {
    expect(route).toMatch(/reset:\s*true/);
  });

  it('the widget clears the stored conversation and retries', () => {
    expect(widget).toMatch(/removeItem\(STORE_KEY\)/);
    expect(widget).toMatch(/res\.status === 404/);
  });

  it('only retries on the server saying so, never on a 500', () => {
    // A database blip must not abandon a live conversation and split the
    // thread in the admin's inbox, so the retry is gated on `reset` as well as
    // the status — and on there having been a stored id to discard at all.
    expect(widget).toMatch(/res\.status === 404 && [^\n]*\breset\b[^\n]*&&[^\n]*conversationId/);
  });

  it('does not carry the dead thread\'s message cursor into the new one', () => {
    // seenIds would filter the new conversation's messages out as already seen,
    // and lastTs would ask the poll for messages after a timestamp from a
    // conversation that no longer exists.
    expect(widget).toMatch(/seenIds\.current = new Set\(\)/);
    expect(widget).toMatch(/lastTs\.current = null/);
  });
});

describe('chat distinguishes a missing conversation from an unreachable database', () => {
  const route = read('app', 'api', 'chat', 'route.ts');

  it('looks the conversation up with maybeSingle', () => {
    // single() reports "no rows" as an error, so it cannot tell the two apart —
    // and they need opposite answers: discard the conversation, or keep it and
    // retry. Same rule as /api/blog/[slug].
    expect(route).toMatch(/chat_conversations'\)[\s\S]{0,120}maybeSingle\(\)/);
  });

  it('does not tell the widget to reset over a lookup failure', () => {
    // A 404 with `reset` on a transient error would throw away a live
    // conversation the moment Supabase hiccuped.
    expect(route).toMatch(/reportError\(\s*'chat\.lookup'/);
  });
});
