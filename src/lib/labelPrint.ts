// Printing a shipping label from the admin panel.
//
// Client, 2026-09-13: "I'm not sure if it's possible to have it sent to the
// printer automatically when you hit 'buy label' in the backend, that would be
// sweet".
//
// 🔴 WHAT THIS CAN AND CANNOT DO, because the gap matters and the honest answer
// is not the one that was asked for. A web page cannot send a document to a
// printer without the person seeing a dialog: no browser exposes an API for it,
// deliberately, and a server on Vercel has no route to a printer in a warehouse
// in Nanaimo at all. What IS possible is removing every step except the final
// confirmation — buy the label and the print dialog is already open with the
// PDF loaded, so it is one keystroke rather than download, find the file, open
// it, print, close it.
//
// Truly unattended printing needs a piece of software running on the machine the
// printer is attached to (a local print agent such as PrintNode, or a printer
// with its own cloud-print endpoint). That is a subscription and a install, not
// a code change here, and it should be a decision rather than a surprise.
//
// ⚠️ Import-free: `/admin` is a client component. Same rule as `upload.ts`,
// `adminClient.ts` and `subscriberImport.ts`.

/** Where the admin panel reads a label PDF from — our own origin, see the route. */
export function labelProxyUrl(orderId: string): string {
  return `/api/admin/label?orderId=${encodeURIComponent(orderId)}`;
}

/**
 * Whether to open the print dialog automatically after buying a label.
 *
 * ⚠️ Per-browser, in `localStorage`, and **on by default** — the client asked
 * for this to happen, so the absence of a stored preference means yes. Reading
 * the flag has to tolerate a throw: `localStorage` throws outright in a
 * locked-down browser, and an exception here would take the Ship modal down
 * with it over a preference.
 */
export const AUTOPRINT_KEY = '7oh_admin_autoprint';

export function autoPrintEnabled(): boolean {
  try {
    return localStorage.getItem(AUTOPRINT_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setAutoPrint(on: boolean): void {
  try {
    localStorage.setItem(AUTOPRINT_KEY, on ? '1' : '0');
  } catch {
    /* private mode — the preference just does not persist */
  }
}

export type PrintOutcome = 'printed' | 'opened' | 'failed';

/**
 * Load a PDF and open the browser's print dialog on it.
 *
 * 🔴 **A `blob:` URL in a hidden iframe, NOT the carrier's URL.** Three things
 * make that the only shape that works:
 *   - the carrier's URL is cross-origin and serves no CORS headers, so script
 *     can display it and never read it — and `print()` on a cross-origin frame
 *     is refused;
 *   - the proxy route that CAN read it is authenticated by the `x-admin-key`
 *     header, which an `<iframe src>` cannot send. So the bytes are fetched with
 *     the header by the caller and handed here as a Blob;
 *   - a `blob:` URL is same-origin by construction and carries no credential,
 *     which is what keeps the session token out of the URL entirely.
 *
 * 🔴 **It always has a way out.** Chrome and Firefox print a PDF in an iframe;
 * Safari is unreliable about it, and a browser that refuses leaves the admin
 * staring at nothing having been told the label was sent to the printer. So a
 * refusal opens the PDF in a tab instead and says so — `'opened'` is a
 * different outcome from `'printed'`, and the caller must not report them the
 * same way. Reporting a print that did not happen is how a parcel ships with no
 * label on it.
 *
 * ⚠️ The object URL is revoked on a timer, not immediately after `print()`.
 * The dialog is modal but the document has to stay readable behind it — revoking
 * straight away empties the preview, and in some builds prints a blank page.
 */
export async function printPdfBlob(blob: Blob, timeoutMs = 8000): Promise<PrintOutcome> {
  const url = URL.createObjectURL(blob);
  const cleanup = () => setTimeout(() => URL.revokeObjectURL(url), 60_000);

  try {
    const frame = document.createElement('iframe');
    // Off-screen rather than `display: none`: a frame that is not laid out does
    // not always load its document, and a PDF viewer that never loaded has
    // nothing to print.
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;opacity:0;border:0;';
    frame.src = url;

    const loaded = new Promise<boolean>((resolve) => {
      let done = false;
      const finish = (ok: boolean) => { if (!done) { done = true; resolve(ok); } };
      frame.onload = () => finish(true);
      frame.onerror = () => finish(false);
      // A PDF viewer that never fires `load` must not leave the caller hanging
      // on a promise for ever, with the modal closed and nothing on screen.
      setTimeout(() => finish(false), timeoutMs);
    });
    document.body.appendChild(frame);

    if (await loaded) {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
        // The frame is left in the document: removing it while the dialog is
        // open cancels the job in Chrome.
        setTimeout(() => frame.remove(), 60_000);
        cleanup();
        return 'printed';
      } catch {
        /* falls through to the tab */
      }
    }
    frame.remove();
  } catch {
    /* falls through to the tab */
  }

  // Last resort, and still useful: the PDF is on screen and one keystroke from
  // the printer. A popup blocker can refuse even this, which is the only case
  // that reports an outright failure.
  const win = window.open(url, '_blank', 'noopener');
  cleanup();
  return win ? 'opened' : 'failed';
}
