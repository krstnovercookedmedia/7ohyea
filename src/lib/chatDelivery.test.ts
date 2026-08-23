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
