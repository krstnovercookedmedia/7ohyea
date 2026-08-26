// The admin chat thread's merge rule.
//
// Extracted from the admin panel so it can be tested. The panel is one 4700-line
// client component and this is ordering logic over async responses — the kind of
// thing that looks obviously correct and is wrong under a race. Same reason
// `csv.ts` lives out here rather than inside the Orders table.

export interface ChatMsg {
  id: string;
  sender: 'visitor' | 'admin' | 'auto';
  body: string;
  created_at: string;
}

/** A message the panel has shown but the server hasn't confirmed yet. */
export const isPending = (m: ChatMsg) => m.id.startsWith('tmp-');

/**
 * Fold a freshly-fetched thread into what's already on screen.
 *
 * A union keyed by id, NOT a replacement. The thread was previously assigned
 * straight from each response, so any response that resolved out of order
 * rewound the conversation: the 3-second poll and the refetch fired right after
 * a send race each other, and when the poll's pre-send snapshot landed second it
 * erased the reply that had just been written. Nothing recovered it until the
 * page was reloaded — which is exactly what that looked like from the outside.
 *
 * Union makes arrival order irrelevant: a stale response can only contribute
 * messages that are already present. Chat messages are append-only and are never
 * edited or deleted, so nothing here needs replacement semantics.
 *
 * Pending placeholders survive until the real row arrives, then drop — matched on
 * sender and body, because their `tmp-` id exists only on this client and the
 * server's row will never carry it. Without that match, a reply whose POST
 * response was lost (a dropped connection, a backgrounded tab) would sit on
 * screen twice once the poll picked up the stored copy.
 */
export function mergeThread(current: ChatMsg[], incoming: ChatMsg[]): ChatMsg[] {
  const byId = new Map<string, ChatMsg>();
  for (const m of current) byId.set(m.id, m);
  // Incoming second, so the server's copy wins on any id present in both.
  for (const m of incoming) byId.set(m.id, m);

  const confirmed = [...byId.values()].filter(m => !isPending(m));
  const settled = new Set(confirmed.map(m => `${m.sender} ${m.body}`));
  const stillPending = [...byId.values()]
    .filter(m => isPending(m) && !settled.has(`${m.sender} ${m.body}`));

  return [...confirmed, ...stillPending].sort((a, b) => {
    const d = a.created_at.localeCompare(b.created_at);
    if (d !== 0) return d;
    // Same timestamp: keep pending last, so a just-sent reply stays at the
    // bottom of the thread rather than jumping above the message it answers.
    return Number(isPending(a)) - Number(isPending(b));
  });
}
