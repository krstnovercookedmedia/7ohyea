import { describe, it, expect } from 'vitest';
import { mergeThread, isPending, type ChatMsg } from './chatThread';

// The bug these cover: an admin reply vanished from the thread and only came
// back on a page reload.
//
// Three things caused it, and this file covers the one that can't be seen by
// reading the code — arrival order. The panel polls the thread every 3 seconds
// AND refetches straight after a send, so two requests are in flight over the
// same conversation at the moment a reply is written. The thread used to be
// assigned from whichever response landed last, so a poll that had left before
// the send but arrived after it rewound the conversation to its pre-send state.
// Nothing retried, so it stayed rewound.

let n = 0;
function msg(sender: ChatMsg['sender'], body: string, at: string, id?: string): ChatMsg {
  return { id: id ?? `id-${++n}`, sender, body, created_at: at };
}
const pending = (body: string, at: string) => msg('admin', body, at, `tmp-${at}`);

const bodies = (list: ChatMsg[]) => list.map(m => m.body);

describe('mergeThread', () => {
  it('keeps a message the incoming snapshot has not caught up with', () => {
    // The exact race. `current` holds the reply; `incoming` is the poll's
    // pre-send snapshot, which does not.
    const reply = msg('admin', 'on its way', '2026-08-26T10:00:05Z');
    const current = [msg('visitor', 'where is my order', '2026-08-26T10:00:00Z'), reply];
    const stale = [current[0]];

    expect(bodies(mergeThread(current, stale))).toEqual(['where is my order', 'on its way']);
  });

  it('is order-independent', () => {
    // The property that makes the race unable to matter, rather than merely
    // unlikely: merging A then B must equal merging B then A.
    const a = [msg('visitor', 'one', '2026-08-26T10:00:00Z')];
    const b = [msg('admin', 'two', '2026-08-26T10:00:01Z')];
    expect(bodies(mergeThread(a, b))).toEqual(bodies(mergeThread(b, a)));
  });

  it('adds new messages from the server', () => {
    const current = [msg('admin', 'anything else?', '2026-08-26T10:00:00Z')];
    const incoming = [...current, msg('visitor', 'no thanks', '2026-08-26T10:00:09Z')];
    expect(bodies(mergeThread(current, incoming))).toEqual(['anything else?', 'no thanks']);
  });

  it('does not duplicate a message present in both', () => {
    const both = msg('visitor', 'hello', '2026-08-26T10:00:00Z');
    expect(mergeThread([both], [both])).toHaveLength(1);
  });

  it('prefers the server copy of a message it also has locally', () => {
    // Same id, different body: the server is authoritative. Guards the map
    // insertion order — building `current` second would keep the local copy.
    const local = msg('admin', 'stale text', '2026-08-26T10:00:00Z', 'same');
    const server = msg('admin', 'stored text', '2026-08-26T10:00:00Z', 'same');
    expect(bodies(mergeThread([local], [server]))).toEqual(['stored text']);
  });

  it('drops a placeholder once the stored copy arrives', () => {
    // Otherwise a reply whose POST response was lost shows up twice: once as the
    // placeholder this client invented, once as the row the poll found.
    const current = [pending('on its way', '2026-08-26T10:00:05Z')];
    const incoming = [msg('admin', 'on its way', '2026-08-26T10:00:05.412Z')];
    const out = mergeThread(current, incoming);
    expect(out).toHaveLength(1);
    expect(isPending(out[0])).toBe(false);
  });

  it('matches a placeholder on sender as well as text', () => {
    // A visitor echoing the reply back ("on its way") must not be mistaken for
    // confirmation of the admin's own placeholder.
    const current = [pending('on its way', '2026-08-26T10:00:05Z')];
    const incoming = [msg('visitor', 'on its way', '2026-08-26T10:00:06Z')];
    const out = mergeThread(current, incoming);
    expect(out).toHaveLength(2);
    expect(out.filter(isPending)).toHaveLength(1);
  });

  it('keeps an unconfirmed placeholder on screen', () => {
    // Until the server says otherwise the operator should still see what they
    // sent — removing it optimistically is how a reply appears to be lost.
    const current = [pending('typing this now', '2026-08-26T10:00:05Z')];
    const incoming = [msg('visitor', 'hello', '2026-08-26T10:00:00Z')];
    expect(bodies(mergeThread(current, incoming))).toEqual(['hello', 'typing this now']);
  });

  it('orders by timestamp, not by arrival', () => {
    const current = [msg('admin', 'third', '2026-08-26T10:00:30Z')];
    const incoming = [
      msg('visitor', 'second', '2026-08-26T10:00:20Z'),
      msg('visitor', 'first', '2026-08-26T10:00:10Z'),
    ];
    expect(bodies(mergeThread(current, incoming))).toEqual(['first', 'second', 'third']);
  });

  it('puts a placeholder last when it ties with a stored message', () => {
    // Placeholders carry the client's clock, which can read a hair earlier than
    // the server's. A reply sorting above the question it answers reads as the
    // thread having scrambled itself.
    const at = '2026-08-26T10:00:00Z';
    const out = mergeThread([pending('answer', at)], [msg('visitor', 'question', at)]);
    expect(bodies(out)).toEqual(['question', 'answer']);
  });

  it('handles both sides being empty', () => {
    expect(mergeThread([], [])).toEqual([]);
  });

  it('returns the server thread when there is nothing on screen yet', () => {
    // Opening a conversation: `current` is empty because switching threads
    // clears it, so this is the plain first-load path.
    const incoming = [msg('visitor', 'hi', '2026-08-26T10:00:00Z')];
    expect(bodies(mergeThread([], incoming))).toEqual(['hi']);
  });

  it('does not mutate either argument', () => {
    const current = [msg('admin', 'a', '2026-08-26T10:00:00Z')];
    const incoming = [msg('visitor', 'b', '2026-08-26T10:00:01Z')];
    mergeThread(current, incoming);
    expect(current).toHaveLength(1);
    expect(incoming).toHaveLength(1);
  });
});

describe('isPending', () => {
  it('recognises only the client-invented ids', () => {
    expect(isPending(msg('admin', 'x', 'now', 'tmp-123'))).toBe(true);
    // A real uuid from Postgres, and one that merely contains "tmp".
    expect(isPending(msg('admin', 'x', 'now', '8f14e45f-ceea-467a-9f1c-1b1f0e6d2a10'))).toBe(false);
    expect(isPending(msg('admin', 'x', 'now', 'a-tmp-1'))).toBe(false);
  });
});
