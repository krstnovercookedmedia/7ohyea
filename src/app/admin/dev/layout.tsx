import type { Metadata } from 'next';

export const metadata: Metadata = {
  /**
   * Names the tab "Developer — 7OHYEA" instead of "Admin — 7OHYEA".
   *
   * Worth having because this tab and the shop panel's are otherwise identical,
   * and they are the two most likely to be open side by side while something is
   * being diagnosed — exactly when picking the wrong one wastes a minute.
   *
   * ⚠️ **`absolute`, and not a bare string.** The root layout sets
   * `template: '%s — 7OHYEA'`, which normally makes a bare title the right
   * answer — but the admin layout above sets a plain-string title, and that
   * leaves nothing for this depth to inherit. Verified in a browser: a bare
   * 'Developer' here renders as just "Developer", with no suffix at all.
   * `absolute` states the whole title outright, so it reads correctly whether a
   * template reaches this segment or not, and it cannot produce the
   * "X — 7OHYEA — 7OHYEA" doubling that once shipped on all 17 product pages.
   *
   * The developer role stays hidden from the OWNER's panel, not from the
   * developer's own tab; only someone already signed in here ever sees this.
   */
  title: { absolute: 'Developer — 7OHYEA' },
  // Inherited from the admin layout in practice, but stated rather than assumed:
  // a diagnostics page carrying live account detail must never be indexed, and
  // relying on a parent for that is one refactor away from being wrong.
  robots: { index: false, follow: false },
};

export default function DevLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
