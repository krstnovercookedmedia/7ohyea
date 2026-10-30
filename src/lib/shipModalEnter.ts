/**
 * What the Enter key does in the Ship modal.
 *
 * Owner via Kristine, 2026-10-30: *"when I hit the ship button and the window
 * pops up, is it possible to make it so that when I hit the enter button on my
 * keyboard it clicks the 'buy label' button?"*
 *
 * 🔑 **The ask names ONE button, and that is the whole design.** Opening the
 * modal on an ordinary order shows the shortcut labelled exactly *Buy label* —
 * the customer's own service, bought in one click — so the described flow
 * (Ship, then Enter) is a single unambiguous action and nothing else needs to
 * be reachable from a keypress.
 *
 * 🔴 **THE RULE IS "EXACTLY ONE BUY ON SCREEN", not a list of cases.** Buying
 * a label spends real money and cannot be undone by pressing Escape, so a
 * keypress may only fire it where there is no decision left to make. Counting
 * what is actually on screen covers every arrangement this modal has — and,
 * more to the point, the ones it grows later — without anybody having to
 * remember to add a case:
 *   - rates not loaded, the customer chose a service → the shortcut alone (1) → fires
 *   - rates loaded and collapsed to that service   → one Buy row (1) → fires
 *   - "Ship a different service" expanded          → four Buy rows (4) → nothing
 *   - their service is not being quoted            → shortcut + N rows → nothing
 *   - no rates, no chosen service                  → nothing on screen (0) → nothing
 * The last two are the cases where the screen is *asking* something. Firing
 * there would answer it for them.
 *
 * 🔴 **It NEVER fires "Mark as shipped".** That control fulfils the order and
 * sends the customer a shipped email with no parcel behind it — the 2026-09-13
 * report, where the manual form was the only red button on the screen and
 * somebody who came to buy a label pressed it. A keyboard shortcut onto that
 * button is the same accident with no click to regret.
 *
 * 🔴 **It never fires "Get rates" either**, and that is deliberate rather than
 * an oversight. Enter would load the rates, the rates would collapse to one Buy
 * row, and a second Enter — or a key held a moment too long — would buy a
 * label. Nothing should be able to chain a read into a purchase.
 *
 * ⚠️ **Import-free**, same rule as `shippingRates.ts` / `fx.ts` /
 * `numericField.ts` / `paymentMethod.ts` — `/admin` is a client component.
 */

export type ShipEnterAction = 'buy-chosen' | 'buy-rate' | null;

export interface ShipModalState {
  /**
   * Anything already in flight — a buy, a rate quote, or the order being
   * saved. Without this a second Enter during the ~10s a ClickShip purchase
   * takes is a second label on the same order, paid for twice.
   */
  busy: boolean;
  /** The "Buy label" shortcut is rendered. */
  shortcut: boolean;
  /** Buy buttons currently VISIBLE in the rate list — the filtered count, not `shipRates.length`. */
  visibleRates: number;
  /**
   * The delivery-address editor is open.
   *
   * 🔴 Suppressed outright, and this is the one state that is not about
   * ambiguity. An open editor means somebody is mid-correction; a label bought
   * now prints the address as it was stored, which is exactly the parcel the
   * correction exists to stop. `saveAddress` already throws the rate list away
   * for the same reason one level down — a rate token is bound to the shipment
   * the carrier already rated.
   */
  addressEditing: boolean;
}

export function shipModalEnterAction(s: ShipModalState): ShipEnterAction {
  if (s.busy || s.addressEditing) return null;
  const rates = Number.isFinite(s.visibleRates) ? Math.max(0, Math.trunc(s.visibleRates)) : 0;
  const choices = (s.shortcut ? 1 : 0) + rates;
  if (choices !== 1) return null;
  return s.shortcut ? 'buy-chosen' : 'buy-rate';
}

/**
 * A bare Enter, with no modifier and no IME composition in progress.
 *
 * ⚠️ **`isComposing` is not decoration.** On a Japanese, Chinese or Korean
 * keyboard Enter commits the candidate being typed; the browser still delivers
 * a keydown, and acting on it buys a label on the keystroke that finished a
 * word. The same guard every text editor needs.
 *
 * ⚠️ Modifiers are excluded rather than ignored: ⌘⏎ and Ctrl+⏎ are "submit" in
 * other apps and ⌥⏎/⇧⏎ are "newline", so a habit from elsewhere must not land
 * on a purchase here.
 */
export function isPlainEnter(e: {
  key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean;
  isComposing?: boolean; repeat?: boolean;
}): boolean {
  if (e.key !== 'Enter') return false;
  if (e.isComposing) return false;
  // A held key autorepeats. The purchase is guarded by `busy` as well, but that
  // flag is set by React state and the repeats arrive faster than a re-render.
  if (e.repeat) return false;
  return !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
}

/**
 * Whether the focused element answers Enter itself, so this handler must keep
 * out of the way.
 *
 * 🔴 **Text fields.** The modal holds the tracking-number box, the carrier
 * `<select>` and — with the address editor open — five more inputs. Enter in
 * any of them is somebody finishing a field, not asking to spend money, and a
 * text field that silently buys a label is the worst control in the panel.
 *
 * 🔴 **A focused BUTTON or link counts too, and the reason is the opposite of
 * the obvious one.** Enter on a focused `<button>` is activated by the browser
 * as the keydown's own default action — *after* this listener has run — so the
 * instinct is that without this rule the key would fire both. It would not:
 * the handler calls `preventDefault()`, which CANCELS that activation. So what
 * actually happens is worse. The focused button's own action is thrown away
 * and replaced by a label purchase: Enter on "Mark as shipped" buys a label
 * instead of marking the order shipped, and Enter on "Get rates" buys one
 * instead of quoting. **Measured in a browser, not reasoned about** — the
 * first version of this comment claimed the double-fire and was wrong.
 *
 * ⚠️ **Which is why the modal takes focus when it opens.** Clicking a button
 * focuses it in Chrome and Firefox, so without that the operator's Ship click
 * would leave the Ship button focused and this rule would suppress the feature
 * entirely — doing nothing, on the browsers it is used in. The dialog wanting
 * focus is correct anyway; here it is also what makes the key reach this at
 * all.
 */
export function focusConsumesEnter(tagName: string | null | undefined, isContentEditable?: boolean): boolean {
  if (isContentEditable) return true;
  const tag = String(tagName ?? '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
    || tag === 'BUTTON' || tag === 'A';
}
