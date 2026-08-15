import { describe, it, expect, vi, beforeEach } from 'vitest';

// Approving a review pays a loyalty point; unapproving or deleting it has to
// take that point back. It didn't until 2026-08-15 — a review pulled as spam
// kept its reward, and a deleted review left a ledger row pointing at nothing.

interface Row { user_id: string; type: string; ref: string; points: number }

/** Minimal stand-in for the ledger table, enforcing the real unique index. */
function fakeDb(rows: Row[] = [], config: Record<string, string> = {}) {
  const state = { rows: [...rows] };
  const client = {
    from(table: string) {
      if (table === 'site_content') {
        return {
          select: () => ({
            in: () => Promise.resolve({
              data: Object.entries({ loyalty_enabled: '1', loyalty_review_points: '1', ...config })
                .map(([key, value]) => ({ key, value })),
              error: null,
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: (_c: string, ref: string) => ({
            maybeSingle: () => Promise.resolve({ data: state.rows.find(r => r.ref === ref) ?? null }),
          }),
        }),
        delete: () => ({
          eq: (_c: string, ref: string) => {
            state.rows = state.rows.filter(r => r.ref !== ref);
            return Promise.resolve({ error: null });
          },
        }),
        upsert: (row: Row) => {
          // (user_id, ref) is unique, and ignoreDuplicates means first write wins.
          if (!state.rows.some(r => r.user_id === row.user_id && r.ref === row.ref)) state.rows.push(row);
          return Promise.resolve({ error: null });
        },
      };
    },
  };
  return { client, state };
}

const balance = (s: { rows: Row[] }) => s.rows.reduce((n, r) => n + r.points, 0);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const load = async () => await import('./loyalty') as any;

beforeEach(() => vi.resetModules());

describe('review point reversal', () => {
  it('takes the point back when a review is unapproved', async () => {
    const { awardReviewPoints, reverseReviewPoints } = await load();
    const { client, state } = fakeDb();
    await awardReviewPoints(client, 'u1', 'rev1');
    expect(balance(state)).toBe(1);
    await reverseReviewPoints(client, 'rev1');
    expect(balance(state)).toBe(0);
  });

  it('reverses the amount actually awarded, not the current setting', async () => {
    // The reward is admin-configurable. Reversing at today's rate after it was
    // lowered would leave the difference paid out for an unpublished review.
    const { reverseReviewPoints } = await load();
    const { client, state } = fakeDb(
      [{ user_id: 'u1', type: 'review', ref: 'review:rev1', points: 5 }],   // granted when it was 5
      { loyalty_review_points: '1' },                                       // it is 1 now
    );
    await reverseReviewPoints(client, 'rev1');
    expect(balance(state)).toBe(0);
    expect(state.rows.find(r => r.type === 'reverse_review')?.points).toBe(-5);
  });

  it('cannot double-subtract when unapproved twice', async () => {
    const { awardReviewPoints, reverseReviewPoints } = await load();
    const { client, state } = fakeDb();
    await awardReviewPoints(client, 'u1', 'rev1');
    await reverseReviewPoints(client, 'rev1');
    await reverseReviewPoints(client, 'rev1');
    await reverseReviewPoints(client, 'rev1');
    expect(balance(state)).toBe(0);
  });

  it('restores the point when the review is approved again', async () => {
    // approve → unapprove → approve must land where a single approve does. The
    // award clears the reversal first; without that the two rows cancel out and
    // re-approving silently pays nothing.
    const { awardReviewPoints, reverseReviewPoints } = await load();
    const { client, state } = fakeDb();
    await awardReviewPoints(client, 'u1', 'rev1');
    await reverseReviewPoints(client, 'rev1');
    await awardReviewPoints(client, 'u1', 'rev1');
    expect(balance(state)).toBe(1);
  });

  it('does nothing for a review that never earned anything', async () => {
    // Guest reviews earn no points at all, so unapproving one must not invent a
    // negative balance out of nothing.
    const { reverseReviewPoints } = await load();
    const { client, state } = fakeDb();
    await reverseReviewPoints(client, 'never-awarded');
    expect(state.rows).toEqual([]);
  });

  it('uses a separate ref from the award, or the unique index would collide', async () => {
    const { awardReviewPoints, reverseReviewPoints } = await load();
    const { client, state } = fakeDb();
    await awardReviewPoints(client, 'u1', 'rev1');
    await reverseReviewPoints(client, 'rev1');
    const refs = state.rows.map(r => r.ref);
    expect(new Set(refs).size).toBe(refs.length);
    expect(refs).toContain('review:rev1');
    expect(refs.some(r => r !== 'review:rev1')).toBe(true);
  });
});
