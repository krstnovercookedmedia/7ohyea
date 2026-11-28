'use client';

import { Fragment, useState, useEffect, useCallback, useMemo, useRef, useId, type DragEvent } from 'react';
import { DEFAULT_FAQS, DEFAULT_CANNED, DEFAULT_AUTOREPLY, parseFaqs, parseCanned, type ChatFaq, type ChatCanned } from '@/lib/chatDefaults';
import { ordersToCsv, toCsv, csvMoney, CSV_BOM } from '@/lib/csv';
import Lightbox from '@/components/Lightbox';
import { formatPhone } from '@/lib/phone';
import { isPoBox, PO_BOX_CARRIERS } from '@/lib/poBox';
import { ADMIN_ROLES, CUSTOM_ROLE, NO_ROLE, permsForRole, roleFor, roleHelp, roleLabel } from '@/lib/adminRoles';
// Import-free module, so the panel reads the validation and the defaults
// without dragging anything server-side into the client bundle.
import {
  ETRANSFER_MAX_ANSWER, ETRANSFER_MAX_QUESTION, etransferWarnings, validateEtransferPayment,
  type EtransferDraft, type EtransferPayment,
} from '@/lib/etransferPayment';
import { EXPORT_SCOPES, selectOrdersForExport, exportFilename, inDateRange, type ExportScopeId } from '@/lib/orderExport';
import { orderTotals } from '@/lib/orderTotals';
import { repeatRate, type ProductSalesRow } from '@/lib/productSales';
import {
  notDelivered, recipientLines, type DeliveryCounts, type RecipientRow,
} from '@/lib/campaignDelivery';
import { describeSendTime } from '@/lib/campaign';
import { storeTimeOfDay } from '@/lib/storeTime';
import { ORDER_EMAIL_KINDS, EMAIL_KIND_LABELS, emailKindLabel, type OrderEmailKind, type EmailLogRow } from '@/lib/emailLog';
import { validateUpload, canRenderImage } from '@/lib/upload';
import { parseEmailList, chunk, IMPORT_CHUNK } from '@/lib/subscriberImport';
import { MIGRATE_CHUNK } from '@/lib/memberInvite';
import { labelProxyUrl, autoPrintEnabled, setAutoPrint, printPdfBlob } from '@/lib/labelPrint';
import {
  LOYALTY_FIELDS, LOYALTY_GROUPS, LOYALTY_KEYS, describeScheme, ledgerTypeLabel,
  minSpendToEarn, money, returnPct, spendPerPoint,
  type LoyaltyFieldSpec, type LoyaltySettings,
} from '@/lib/loyaltyAdmin';
import { blogImage } from '@/lib/blogImages';
import { mailtoReplyHref, gmailReplyHref } from '@/lib/inquiryReply';
import { aFetch, setAdminKey, clearAdminKey, getAdminKey } from '@/lib/adminClient';
import ErrorBoundary from '@/components/ErrorBoundary';
import ImageCropper from '@/components/ImageCropper';
import { TRACKING_LABELS, type TrackingStatus } from '@/lib/trackingStatus';
import { SITE } from '@/config/site';
import { mergeThread } from '@/lib/chatThread';
import { trackingUrl } from '@/lib/tracking';
import { isWelcomeCode } from '@/lib/welcomeOfferCopy';
import { promoState, promoWindowError, toLocalInput, fromLocalInput, PROMO_STATE_LABEL, type PromoState } from '@/lib/promoWindow';
import { inStoredOrder, reorderedIds, reorderVisible, canMove } from '@/lib/productOrder';
import type { ChatMsg } from '@/lib/chatThread';
import {
  FEATURED_LIMIT, validateSalePercent, parseSalePercent,
  applySale, packListPrice, packTierLabel, salePercentFor,
  // `packTierLabel` is also what the order rows use, so the packing screen and
  // the customer's receipt describe the same parcel in the same words.
  cleanUnit, CATEGORIES, STRENGTHS,
} from '@/lib/products';
import type { Product } from '@/lib/products';
import {
  soldByOf, unitForSoldBy, amountFromQty, qtyFromAmount, packSizeError,
  nextPackQty, packGridLabels, baseUnitLabel, priceUnitLabel, perWholeUnit, stockLabel,
  type ProductUnit, type SoldBy,
} from '@/lib/productUnit';
import { numericFieldValue } from '@/lib/numericField';
import { paymentMethodChip } from '@/lib/paymentMethod';
import { shipModalEnterAction, isPlainEnter, focusConsumesEnter, type ShipEnterAction } from '@/lib/shipModalEnter';
import { cleanSoldOutPacks } from '@/lib/packStock';
import { canDeleteOrder, needsShippingConfirm, labelRefundNote, shippingRef } from '@/lib/orderDelete';
import { TEST_SEND_MAX_PER_HOUR } from '@/lib/campaign';
import { CAMPAIGN_TEMPLATES, unfilledPlaceholders, templateWouldOverwrite, type CampaignTemplate } from '@/lib/campaignTemplates';

// ── Types ──────────────────────────────────────────────────────────────────

interface Order {
  id: string; order_number: string; created_at: string; email: string; name: string;
  total: number; payment_method: string;
  payment_status: 'pending' | 'paid' | 'failed' | 'refunded';
  fulfillment_status: 'unfulfilled' | 'fulfilled' | 'cancelled';
  tracking_number?: string; carrier?: string;
  /** Where the parcel is, from 2026_08_order_delivery_status.sql. Absent on
   *  orders shipped before it, and on any database where it is unapplied — the
   *  orders route selects '*', so these appear on their own once it is. */
  delivery_status?: string | null;
  delivery_detail?: string | null;
  delivery_checked_at?: string | null;
  /** The carrier's label PDF, saved when the label is bought. NULL on orders
   *  shipped before 2026_08_order_label_url.sql, and on ones marked shipped by
   *  hand — there is no label to print in either case. */
  label_url?: string | null;
  /** What the customer chose at checkout. `carrier` is what actually shipped —
   *  the gap between the two is how a substitution becomes visible. */
  shipping_method?: string | null;
  /** The customer's own note from checkout. Absent on orders placed before
   *  2026_09_order_notes.sql, and on any database where it is unapplied. */
  notes?: string | null;
  /** ⚠️ The CUSTOMER's note, above, is not the staff note — see `StaffNote`. */
  source?: string; medium?: string; campaign?: string; referrer?: string; landing?: string;
  /** Where the order was placed from, since 2026_10_order_client_ip.sql. NULL
   *  on orders predating it, on any database where it is unapplied, and when
   *  the request carried no usable header — those three are not the same thing
   *  and the column cannot tell them apart, so read it as "unknown", never as
   *  "nobody". */
  client_ip?: string | null;
  items: Array<{ id: string; qty: number; pack?: number }>;
  // /api/orders selects '*', so these arrive too — they were simply undeclared
  // until the CSV export needed them.
  address?: { street?: string; unit?: string; city?: string; province?: string; postal?: string; country?: string; phone?: string } | null;
  subtotal?: number; shipping?: number; tax?: number;
  discount_code?: string | null; discount_amount?: number;
  points_redeemed?: number | null; points_discount?: number | null;
}

/**
 * A private staff note on an order — the `order_notes` table, never a column on
 * `orders`.
 *
 * 🔴 The distinction from `Order.notes` is the whole point and they must never
 * be rendered in the same block. `Order.notes` is what the CUSTOMER typed at
 * checkout; it is shown back to them and printed in their confirmation email.
 * This is what staff wrote about the order, and `orders_select_own` is why it
 * cannot live beside it: RLS is row-level, so a column on `orders` is readable
 * by the customer the note is about.
 */
interface StaffNote {
  order_id: string;
  note: string;
  updated_by: string | null;
  updated_at: string;
}

interface DbProduct {
  id: string; name: string; sub: string; cat: string; strength: string; tone: string;
  // `| null`, not just optional. Clearing one of these has to SEND null:
  // JSON.stringify drops undefined keys entirely, so a PATCH built from an
  // object with `badge: undefined` carries no `badge` at all and Postgres
  // leaves the old value in place. That is why blanking these fields silently
  // did nothing — see the onChange handlers below.
  price: number; cost?: number | null; compare_at?: number | null; count: string; mg: string; purity: string; form: string;
  rating: number; reviews: number; badge?: string | null; blurb: string; use_note: string;
  serving: string; img?: string; gallery?: string[] | null;
  pack_prices?: Record<string, number> | null;
  pack_compare_at?: Record<string, number> | null;
  active: boolean; sort_order: number; stock?: number | null; featured?: boolean;
  /** Percent off every price this product sells at. 0 or null = no sale. */
  sale_percent?: number | null;
  /** Pack quantities taken off sale, e.g. [100, 200]. Empty = all on sale. */
  sold_out_packs?: number[] | null;
  /**
   * How a quantity is labelled. `{"label":"g","per":10}` means pack 10 is 1 g.
   * NULL = sold by the item, which is every tablet.
   *
   * ⚠️ Raw from the row, so pass it through `cleanUnit()` before use — the
   * fourth column whose absence from a mapping would be silent, after `unit`
   * itself in `dbToProduct`, `sale_percent` and `sold_out_packs`.
   */
  unit?: { label: string; per: number } | null;
}

interface DbPost {
  id: string; title: string; cat: string; read_time: string; date_label: string; tone: string;
  excerpt: string; body: string; img?: string; featured: boolean; published: boolean; sort_order: number;
}

// ── Helpers ────────────────────────────────────────────────────────────────

// The session key and the no-store fetch wrapper now live in adminClient, so
// this page and /admin/dev read the same signed session. Two module-level copies
// would mean signing in on one and being anonymous on the other.

/**
 * What a 401 from an admin section actually means.
 *
 * The old wording said only "ask an owner to grant it", which is wrong half the
 * time and actively misleading the other half: **permissions are signed into the
 * session token at login**, so a permission granted after you signed in is not
 * in the token you are holding. The server rejects it, and the screen tells you
 * to go and grant something you already have.
 *
 * It also explains why a section can work on a phone and fail on a desktop — the
 * token lives in sessionStorage, so every browser holds its own, issued at
 * whatever time that browser last signed in. That looks like a device bug and
 * is not one.
 */
function permDeniedMessage(section: string, noun: string): string {
  return `Your session does not carry the ${section} permission, so ${noun} cannot be shown. `
    + 'If it was granted recently, sign out and back in — permissions are baked into your session '
    + 'when you sign in, so a new one does not apply to a session that is already open. '
    + '(This is also why a section can work in one browser and not another.) '
    + 'Otherwise, ask an owner to grant it under Users.';
}

/**
 * A wide admin table's column list and its desktop floor, handed to CSS as
 * custom properties for `.admin-table` / `.admin-table-row`.
 *
 * 🔴 NOT `gridTemplateColumns` / `minWidth` inline, which is how all four of
 * these tables were written. **An inline style outranks a media query**, so
 * written that way the phone breakpoint cannot unpick the grid and the table
 * stays as wide as it is on a desktop — Orders at 1314px is 3.4 screens on a
 * phone. That is the trap this codebase has now paid for on `.buy-row`,
 * `.nl-copy`, `.ship-countdown`, the pack tiles, the shop-order arrows and
 * `.product-rail`.
 *
 * Only the column list travels inline, because it is DATA the stylesheet has
 * no way to obtain; every dimension stays in CSS. Same split, and the same
 * reason, as `railVars()` in `productRail.ts`.
 */
function tableVars(cols: string, minPx: number): React.CSSProperties {
  return { '--at-cols': cols, '--at-min': `${minPx}px` } as React.CSSProperties;
}

/**
 * The stat row above a table — its column shape, handed to `.admin-stats` as
 * custom properties.
 *
 * 🔴 Same rule as `tableVars` above, and it was broken the same way: these
 * rows wrote `repeat(auto-fit, minmax(Npx, 1fr))` inline, so **no breakpoint
 * could reach them** and auto-fit collapsed to a single full-width card on a
 * phone — Reports could not have done anything else, since its 200px floor
 * needs 414px and the admin content area is ~358px at 390px. `.admin-stats`
 * forces two columns at ≤760px, which is what Overview already looked like and
 * what the owner asked the rest to match.
 *
 * `md` is the ≤1024px shape, for the rows that used to ride
 * `.grid-4col-gap16` and stepped 4→2 there. Omit it and the desktop shape
 * simply carries on, which is right for the auto-fit rows.
 */
function statVars(cols: string, gapPx: number, md?: string): React.CSSProperties {
  return { '--as-cols': cols, '--as-gap': `${gapPx}px`, ...(md ? { '--as-cols-md': md } : {}) } as React.CSSProperties;
}

/** The ≤1024px shape for a row that was four-up on desktop. */
const STATS_MD_2 = 'repeat(2, minmax(0, 1fr))';

function Badge({ s, type }: { s: string; type: 'payment' | 'fulfillment' }) {
  const MAP: Record<string, { bg: string; color: string }> = {
    pending:     { bg: 'var(--warn-bg)',    color: 'var(--warn)' },
    paid:        { bg: 'var(--sage-tint)',  color: 'var(--forest-deep)' },
    failed:      { bg: '#fce8e8',           color: '#c0392b' },
    refunded:    { bg: 'var(--paper-2)',    color: 'var(--ink-3)' },
    // 🔴 Bright yellow with black text, asked for 2026-09-15: *"can we have the
    // 'unfulfilled' order icon be in a bright color like yellow with black text
    // so it stands out more"*. It was `--paper-2` on `--ink-3` — grey on
    // near-grey, the same treatment as `refunded`, which is a settled state
    // nobody has to act on. This is the opposite: it is the WORK QUEUE, the one
    // badge in the table that means somebody still has to do something, and it
    // was the quietest thing on the row.
    //
    // ⚠️ Not `--warn`, which is the muted amber `pending` already uses — most
    // orders are pending AND unfulfilled at once, and two identical badges side
    // by side would say nothing. A saturated fill reads as a different kind of
    // thing at a glance.
    //
    // Black on #ffd60a measures ~13:1, so it clears AA comfortably at this
    // size; the old grey-on-grey pairing did not. It is also outside
    // `brand.test.ts`'s red window (r is not > g + 45), so it cannot be
    // mistaken for the brand red drifting.
    unfulfilled: { bg: '#ffd60a',           color: '#111' },
    fulfilled:   { bg: 'var(--sage-tint)',  color: 'var(--forest-deep)' },
    cancelled:   { bg: '#fce8e8',           color: '#c0392b' },
  };
  const c = MAP[s] || { bg: 'var(--paper-2)', color: 'var(--ink-3)' };
  return (
    <span style={{ display: 'inline-block', padding: '4px 10px', borderRadius: 'var(--r-pill)', fontSize: 11, fontWeight: 600, background: c.bg, color: c.color, fontFamily: 'var(--mono)', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
      {s}
    </span>
  );
}

/**
 * How this order is being paid — Card · e-Transfer · Crypto.
 *
 * Deliberately NOT a `Badge`: the Payment and Fulfilment cells beside it are
 * uppercase mono letter-spaced because they are STATES somebody acts on, and
 * this is a property of the order that never changes. Sentence case and
 * proportional is what stops three adjacent pills reading as three of the same
 * kind of thing — which on a phone they literally are, as consecutive lines of
 * one card. The colours and the reasoning live in `paymentMethod.ts`.
 */
function MethodChip({ m }: { m?: string | null }) {
  const c = paymentMethodChip(m);
  return (
    <span style={{
      display: 'inline-block', maxWidth: '100%', padding: '3px 8px', borderRadius: 'var(--r-pill)',
      fontSize: 11.5, fontWeight: 600, background: c.bg, color: c.color,
      // The column is `minmax(84px, …)`, so a long label truncates rather than
      // pushing into Source. On the phone card the wrapping rule unsets this.
      minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
    }}>
      {c.label}
    </span>
  );
}

/**
 * Product image: upload a file, or paste a path.
 *
 * The text input stays because the existing catalogue references files in
 * public/products/ and those must keep working — and because pasting a known URL
 * is sometimes faster than a file picker. Uploading just fills the same field in.
 */
/**
 * The extra images shown beside the main one on a product page — alternate
 * photos, and lab certificates.
 *
 * Laid out as a row of thumbnails with an × on each, matching the photo picker
 * customers already use on the review form, so the two upload surfaces on the
 * site behave the same way.
 *
 * Three things it does that the customer-facing one does not:
 *
 * 1. **Order is editable**, with ‹ › under each tile. Order is meaningful here —
 *    it is the order the thumbnails appear in under the product photo, and page
 *    2 of a lab report after page 1 is not optional.
 * 2. **Cropping is offered, not imposed.** ImageField sends everything through
 *    the square cropper because the main tile is square. That is exactly wrong
 *    for a portrait certificate, so this opens the cropper with a "Use whole
 *    image" escape and defaults to keeping the file as it is.
 * 3. **Several files at once**, since adding both pages of a COA is one action.
 */
function GalleryField({
  value, productId, onChange,
}: {
  value: string[]; productId?: string; onChange: (v: string[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // Files chosen but not yet dealt with. The first is in the cropper; the rest
  // wait their turn, so picking four images asks about each in order rather than
  // stacking four dialogs.
  const [queue, setQueue] = useState<File[]>([]);
  // Which tile is being dragged, and which one it is currently over. `over` is
  // what draws the drop line — without it there is no way to tell where the
  // image will land until you let go.
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  // Index of the image open in the viewer, or null.
  const [viewing, setViewing] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const helpId = useId();

  const upload = async (file: File) => {
    setBusy(true); setErr('');
    try {
      const pre = validateUpload({ type: file.type, size: file.size });
      if (!pre.ok) { setErr(pre.error); return; }
      const body = new FormData();
      body.append('file', file);
      if (productId) body.append('productId', productId);
      body.append('scope', 'products');
      const res = await fetch('/api/admin/upload', {
        method: 'POST', headers: { 'x-admin-key': getAdminKey() }, body,
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(d.error || 'Upload failed.'); return; }
      onChange([...value, d.url]);
    } catch {
      setErr('Could not reach the server.');
    } finally {
      setBusy(false);
    }
  };

  // Take the next file off the queue after each decision, so the cropper
  // reopens for it rather than the whole batch being lost.
  const next = () => setQueue(q => q.slice(1));
  const handle = async (file: File | null) => {
    next();
    if (file) await upload(file);
  };

  const removeAt = (i: number) => onChange(value.filter((_, n) => n !== i));
  const moveBy = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= value.length) return;
    const nextVal = [...value];
    [nextVal[i], nextVal[j]] = [nextVal[j], nextVal[i]];
    onChange(nextVal);
  };
  /** Move `from` to sit at `to`, shifting the rest — what a drop should do. */
  const moveTo = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0 || from >= value.length || to >= value.length) return;
    const nextVal = [...value];
    const [moved] = nextVal.splice(from, 1);
    nextVal.splice(to, 0, moved);
    onChange(nextVal);
  };

  const chip: React.CSSProperties = {
    position: 'absolute', width: 20, height: 20, borderRadius: 99,
    border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink-3)',
    fontSize: 12, lineHeight: 1, cursor: 'pointer', padding: 0,
    display: 'grid', placeItems: 'center',
  };

  return (
    <div>
      {/* Not a <label>: this block holds many controls, and a label names
          exactly one — same trap as ImageField. */}
      <span style={{ fontSize: 12, color: 'var(--ink-3)', display: 'block', marginBottom: 6 }}>
        Extra images · lab certificates{value.length > 0 && <span style={{ color: 'var(--ink-4)' }}> · {value.length} added, shown in this order</span>}
      </span>

      {queue[0] && (
        <ImageCropper
          file={queue[0]}
          onCancel={next}
          onCropped={f => void handle(f)}
          onUseWhole={f => void handle(f)}
        />
      )}

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        {value.map((src, i) => (
          <span
            key={`${src}-${i}`}
            draggable
            onDragStart={e => { setDragFrom(i); e.dataTransfer.effectAllowed = 'move'; }}
            onDragEnter={() => setDragOver(i)}
            // preventDefault is what makes an element a valid drop target at
            // all; without it the browser refuses the drop and the tile springs
            // back with nothing changed.
            onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
            onDrop={e => { e.preventDefault(); if (dragFrom !== null) moveTo(dragFrom, i); setDragFrom(null); setDragOver(null); }}
            onDragEnd={() => { setDragFrom(null); setDragOver(null); }}
            style={{
              display: 'inline-block', cursor: 'grab',
              opacity: dragFrom === i ? 0.4 : 1,
              // A line on the edge the image would land against, rather than a
              // box around the tile — a box says "swap with this", and a drop
              // shifts the row instead.
              boxShadow: dragOver === i && dragFrom !== null && dragFrom !== i
                ? (dragFrom < i ? '3px 0 0 -1px var(--forest)' : '-3px 0 0 -1px var(--forest)')
                : 'none',
            }}
          >
            <span style={{ position: 'relative', display: 'block' }}>
              {/* Plain <img>, not next/image: the value can be pasted, and
                  next/image throws for a host missing from remotePatterns —
                  which would take the whole editor down over a typo. */}
              {/* A button, so the image can be opened full size — the thumbnail
                  is 72px and a lab certificate is unreadable at that size, which
                  makes "is this the right page?" unanswerable from here. */}
              <button type="button" onClick={() => setViewing(i)}
                aria-label={`View image ${i + 1} full size`} title="View full size"
                style={{ padding: 0, border: 0, background: 'none', display: 'block', cursor: 'zoom-in' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="" width={72} height={72} draggable={false}
                  style={{ width: 72, height: 72, objectFit: 'contain', background: 'var(--paper)', borderRadius: 'var(--r-sm)', border: '1px solid var(--line)', display: 'block' }} />
              </button>
              <button type="button" aria-label={`Remove image ${i + 1}`} onClick={() => removeAt(i)}
                style={{ ...chip, top: -6, right: -6 }}>×</button>
            </span>
            <span style={{ display: 'flex', justifyContent: 'center', gap: 4, marginTop: 4 }}>
              <button type="button" aria-label={`Move image ${i + 1} earlier`} disabled={i === 0}
                onClick={() => moveBy(i, -1)}
                style={{ ...chip, position: 'static', opacity: i === 0 ? 0.35 : 1, cursor: i === 0 ? 'default' : 'pointer' }}>‹</button>
              <button type="button" aria-label={`Move image ${i + 1} later`} disabled={i === value.length - 1}
                onClick={() => moveBy(i, 1)}
                style={{ ...chip, position: 'static', opacity: i === value.length - 1 ? 0.35 : 1, cursor: i === value.length - 1 ? 'default' : 'pointer' }}>›</button>
            </span>
          </span>
        ))}

        <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
          onClick={() => inputRef.current?.click()}>
          {busy ? 'Uploading…' : '+ Add images'}
        </button>
      </div>

      {viewing !== null && value[viewing] && (
        <Lightbox
          images={value}
          index={viewing}
          alt="Product image"
          onIndex={setViewing}
          onClose={() => setViewing(null)}
        />
      )}

      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,image/avif"
        style={{ display: 'none' }}
        onChange={e => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';   // so picking the same file twice still fires
          // Rejected here rather than after the owner has framed a crop.
          const bad = files.map(f => validateUpload({ type: f.type, size: f.size })).find(r => !r.ok);
          if (bad && !bad.ok) { setErr(bad.error); return; }
          setErr('');
          setQueue(files);
        }}
      />
      <div id={helpId} role={err ? 'alert' : undefined} style={{ fontSize: 11.5, color: err ? 'var(--warn)' : 'var(--ink-3)', marginTop: 6, lineHeight: 1.4 }}>
        {err || 'Drag a tile to reorder, or use ‹ ›. Tap an image to see it full size. Crop each one or keep it whole — a certificate should stay whole.'}
      </div>
    </div>
  );
}


/**
 * Put a whole product on a percentage sale.
 *
 * 🔴 IT PREVIEWS BEFORE IT SAVES, and that is the feature rather than a
 * flourish. The owner types one number and it silently reprices up to nine pack
 * tiers at once — the thing being changed is what customers are charged, and
 * there is no other screen in the panel where a typo is worth as much money.
 * "15% off, so the 0.5 g goes $65.00 → $55.25" is checkable at a glance;
 * "sale_percent: 15" is not.
 *
 * Nothing here writes a price. The percentage is stored on its own and applied
 * at read time by packPrice(), so clearing this box restores every figure below
 * exactly — see 2026_09_product_sale_percent.sql.
 */
function SaleField({
  value, price, packPrices, unit, onChange,
}: {
  value: number | null | undefined;
  price: number;
  packPrices: Record<string, number> | null | undefined;
  unit?: { label: string; per: number } | null;
  onChange: (pct: number) => void;
}) {
  // Held as typed text, not as a number. Bound to a number, "1" on the way to
  // "12.5" is a valid 1% sale, so a keystroke mid-word would reprice the
  // product in the preview and read as the box fighting the typist.
  const [raw, setRaw] = useState(value ? String(value) : '');
  const err = validateSalePercent(raw);
  const pct = err ? 0 : parseSalePercent(raw);

  const commit = (next: string) => {
    setRaw(next);
    // An invalid entry is shown and explained but never stored, so a
    // half-typed or nonsense value cannot reach a price. Same rule as the
    // loyalty editor: refuse on the way in.
    if (!validateSalePercent(next)) onChange(parseSalePercent(next));
  };

  const shape = { id: '', price, packPrices } as unknown as Product;
  const tiers = Object.keys(packPrices || {}).map(Number)
    .filter(n => Number.isInteger(n) && n > 0).sort((a, b) => a - b);
  const rows: { label: string; was: number; now: number }[] = tiers.length
    ? tiers.map(q => ({
        label: packTierLabel(q, unit),
        was: packListPrice(shape, q),
        now: applySale(packListPrice(shape, q), pct),
      }))
    : [{ label: 'Each', was: price, now: applySale(price, pct) }];

  return (
    <div style={{ border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', padding: 14, marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14, flexWrap: 'wrap' }}>
        <label style={{ display: 'block' }}>
          <span style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: 'var(--ink-2)', marginBottom: 6 }}>
            Sale % off (blank = no sale)
          </span>
          <input
            value={raw}
            onChange={e => commit(e.target.value)}
            inputMode="decimal"
            placeholder="15"
            aria-invalid={!!err}
            style={{
              width: 120, padding: '10px 14px', fontFamily: 'var(--sans)', fontSize: 14,
              border: '1px solid ' + (err ? 'var(--warn)' : 'var(--line)'),
              borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)',
            }}
          />
        </label>
        <p style={{ fontSize: 12.5, color: 'var(--ink-3)', lineHeight: 1.5, flex: '1 1 260px', minWidth: 0 }}>
          Takes this much off <strong>every</strong> pack size, at checkout as well as on
          the page. The regular prices below are not changed — clear this box and
          they come straight back.
        </p>
      </div>

      {err && (
        <p role="alert" style={{ fontSize: 12.5, color: 'var(--warn)', marginTop: 8 }}>{err}</p>
      )}

      {!err && pct > 0 && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 11, fontFamily: 'var(--mono)', letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--ink-4)', marginBottom: 6 }}>
            What customers will pay
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px' }}>
            {rows.map(r => (
              <span key={r.label} style={{ fontSize: 13, whiteSpace: 'nowrap' }}>
                <span style={{ color: 'var(--ink-3)' }}>{r.label} </span>
                <span style={{ color: 'var(--ink-4)', textDecoration: 'line-through' }}>${r.was.toFixed(2)}</span>
                <span style={{ color: 'var(--forest)', fontWeight: 700 }}> ${r.now.toFixed(2)}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Is this product sold by the item or by weight? — `products.unit`.
 *
 * 🔴 **THE COLUMN HAD NO INPUT ANYWHERE UNTIL 2026-10-28.** The storefront has
 * always read it, eight powders have always carried it, and the only way to set
 * one was a migration. Reported as *"I'm trying to add some MGM powder to the
 * site but I can't make it powder instead of tablets"* — and the panel made
 * that worse than a plain absence, because Category offered "7OH powder" and
 * Strength offered "Powder", so the product read as a powder in both filters
 * while still selling packs of tablets at a per-tablet price. Those two are
 * filter facets; this is the one that changes what is sold.
 *
 * ⚠️ **Switching an existing product REINTERPRETS its ladder rather than
 * converting it**, and that is deliberate. A tablet ladder of 1 / 10 / 100
 * becomes 0.1 g / 1 g / 10 g at the prices it already held — a 10 g bag for the
 * old 100-tablet price. Converting instead would guess what the owner meant and
 * rewrite a live price list, the one-way door `sale_percent` exists to avoid.
 * So the grid below relabels itself the moment this changes, which shows the
 * reinterpretation at the instant it is made, and the note says to check it.
 */
function SoldByField({ unit, hasLadder, onChange }: {
  unit: ProductUnit;
  hasLadder: boolean;
  onChange: (u: ProductUnit) => void;
}) {
  const current = soldByOf(unit);
  const choices: { id: SoldBy; label: string; hint: string }[] = [
    { id: 'each', label: 'Each (tablets)', hint: 'Sizes are a count — 1, 10, 100.' },
    { id: 'weight', label: 'By weight (grams)', hint: 'Sizes are in grams — 0.5, 1, 50.' },
  ];
  return (
    <div style={{ border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', padding: 14, marginBottom: 16 }}>
      <span style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: 'var(--ink-2)', marginBottom: 8 }}>
        Sold by
      </span>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18 }}>
        {choices.map(c => (
          <label key={c.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', flex: '1 1 220px', minWidth: 0 }}>
            <input
              type="radio" name="sold-by" value={c.id} checked={current === c.id}
              onChange={() => onChange(unitForSoldBy(c.id))}
              style={{ marginTop: 3 }}
            />
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 13.5, color: 'var(--ink)', fontWeight: current === c.id ? 600 : 400 }}>{c.label}</span>
              <span style={{ display: 'block', fontSize: 11.5, color: 'var(--ink-3)', lineHeight: 1.45 }}>{c.hint}</span>
            </span>
          </label>
        ))}
      </div>
      <p style={{ fontSize: 11.5, color: 'var(--ink-3)', lineHeight: 1.5, margin: '10px 0 0' }}>
        A powder is sold by weight. This is what puts <strong>0.5 g</strong> on the pack
        picker instead of <strong>5-pack</strong>, on the product page, the cart, the
        receipt and the packing screen alike.
        {hasLadder && (
          <>
            {' '}<strong style={{ color: 'var(--warn)' }}>Changing it re-reads the sizes below</strong> —
            they keep their prices, so check them before you save.
          </>
        )}
      </p>
    </div>
  );
}

function PackPriceField({
  prices, compareAt, singlePrice, soldOut, unit, onChange, onSoldOutChange,
}: {
  prices: Record<string, number> | null | undefined;
  compareAt: Record<string, number> | null | undefined;
  singlePrice: number;
  soldOut: number[] | null | undefined;
  /**
   * 🔴 The ladder is keyed in the product's own base unit — TENTHS of a gram
   * for a powder — so this grid takes grams in and writes tenths out. Without
   * it the owner types 0.5 for half a gram, the row is refused as "not a whole
   * number", and typing 5 instead sells half a gram at the price they meant for
   * five. That is the shape of "I can't make it powder instead of tablets".
   */
  unit: ProductUnit;
  onChange: (prices: Record<string, number> | null, compareAt: Record<string, number> | null) => void;
  onSoldOutChange: (qtys: number[]) => void;
}) {
  // 🔑 Sold-out lives in THIS grid rather than a section of its own, because it
  // is a fact about a row that is already on screen. A separate list of
  // quantities would be a second place to keep the same sizes in step, and the
  // owner would have to retype "100" to take the 100-pack off sale.
  const gone = new Set(cleanSoldOutPacks(soldOut));
  const heads = packGridLabels(unit);
  // 🔴 A refused size has to SAY so. The size box commits on blur and a bad
  // value is simply not written, so without this the figure sits in the box
  // looking saved while the ladder still holds the old one — the shape of
  // "it won't let me save" the Product ID field produced, and far easier to hit
  // on a powder, where 0.55 g is a plausible thing to type.
  const [sizeError, setSizeError] = useState('');
  const toggleGone = (qty: number, on: boolean) => {
    const next = new Set(gone);
    if (on) next.add(qty); else next.delete(qty);
    onSoldOutChange([...next].sort((a, b) => a - b));
  };
  const qtys = [...new Set([...Object.keys(prices || {}), ...Object.keys(compareAt || {})])]
    .map(Number).filter(n => Number.isInteger(n) && n > 0).sort((a, b) => a - b);

  const write = (nextQtys: number[], p: Record<string, number>, c: Record<string, number>) => {
    const P: Record<string, number> = {}; const C: Record<string, number> = {};
    for (const q of nextQtys) {
      if (Number.isFinite(p[q])) P[String(q)] = p[q];
      if (Number.isFinite(c[q])) C[String(q)] = c[q];
    }
    onChange(Object.keys(P).length ? P : null, Object.keys(C).length ? C : null);
  };
  const asNum = (o: Record<string, number> | null | undefined) =>
    Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [Number(k), Number(v)])) as Record<number, number>;

  const setCell = (qty: number, which: 'price' | 'was', raw: string) => {
    const p = asNum(prices); const c = asNum(compareAt);
    const v = raw.trim() === '' ? NaN : Number(raw);
    if (which === 'price') { if (Number.isFinite(v)) p[qty] = v; else delete p[qty]; }
    else { if (Number.isFinite(v)) c[qty] = v; else delete c[qty]; }
    write(qtys, p, c);
  };

  const setQty = (from: number, raw: string) => {
    // Grams in, tenths out — `qtyFromAmount` is the only place that scale is
    // applied, and it refuses rather than rounding a size that does not land on
    // a whole step. Rounding 0.55 g to 0.5 would sell less than was priced.
    const to = qtyFromAmount(raw, unit);
    if (to === null) { setSizeError(packSizeError(raw, unit) || 'That size cannot be used.'); return; }
    if (to !== from && qtys.includes(to)) {
      setSizeError(`${packTierLabel(to, unit)} is already in the list.`);
      return;
    }
    setSizeError('');
    const p = asNum(prices); const c = asNum(compareAt);
    if (from in p) { p[to] = p[from]; delete p[from]; }
    if (from in c) { c[to] = c[from]; delete c[from]; }
    // The sold-out mark follows the row it was ticked on. Without this,
    // renaming the 100-pack to 120 would leave "100" marked sold out — a
    // quantity the product no longer sells, so the mark does nothing and the
    // 120-pack is quietly back on sale.
    if (gone.has(from)) { const n = new Set(gone); n.delete(from); n.add(to); onSoldOutChange([...n].sort((a, b) => a - b)); }
    write(qtys.map(q => (q === from ? to : q)), p, c);
  };

  const addRow = () => {
    // ⚠️ The suggested sizes differ by unit. The tablet ladder starts at 1 and
    // offers 3, which on a powder is 0.1 g and 0.3 g — below anything this shop
    // sells and not a size any of the eight existing powders carries.
    const next = nextPackQty(qtys, unit);
    if (qtys.includes(next)) return;
    const p = asNum(prices); const c = asNum(compareAt);
    p[next] = Math.round(singlePrice * next * 100) / 100;
    write([...qtys, next], p, c);
  };

  const removeRow = (qty: number) => {
    const p = asNum(prices); const c = asNum(compareAt);
    delete p[qty]; delete c[qty];
    // Deleting the size deletes the mark with it — otherwise re-adding that
    // size later brings it back sold out, for no reason anyone could see.
    if (gone.has(qty)) toggleGone(qty, false);
    write(qtys.filter(q => q !== qty), p, c);
  };

  const cell: React.CSSProperties = {
    width: '100%', padding: '7px 9px', fontFamily: 'var(--mono)', fontSize: 12,
    border: '1px solid var(--line)', borderRadius: 'var(--r-sm)',
    background: 'var(--paper)', color: 'var(--ink)', outline: 'none',
  };

  return (
    <div>
      <span style={{ fontSize: 12, color: 'var(--ink-3)', display: 'block', marginBottom: 4 }}>
        Pack prices — the total for each size, not the {heads.per.replace(/^Per /, '')} price
      </span>
      {qtys.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr 1fr 90px 76px 80px', gap: 8, alignItems: 'center', marginBottom: 8 }}>
          <span style={{ fontSize: 11, color: 'var(--ink-4)' }}>{heads.size}</span>
          <span style={{ fontSize: 11, color: 'var(--ink-4)' }}>Price</span>
          <span style={{ fontSize: 11, color: 'var(--ink-4)' }}>Strikethrough price</span>
          <span style={{ fontSize: 11, color: 'var(--ink-4)' }}>{heads.per}</span>
          <span style={{ fontSize: 11, color: 'var(--ink-4)' }}>Sold out</span>
          <span />
          {qtys.map(q => {
            const price = (prices || {})[String(q)];
            // 🔴 Divided by the AMOUNT the customer gets, not by the stored
            // quantity. On a powder `q` is tenths, so `price / q` is the price
            // per tenth of a gram under a heading reading "Per g" — a tenth of
            // the real figure, on the one column somebody sanity-checks a
            // ladder against.
            const amount = Number(amountFromQty(q, unit));
            const per = Number.isFinite(price) && amount > 0 ? price / amount : NaN;
            const shown = amountFromQty(q, unit);
            const label = packTierLabel(q, unit);
            return (
              <Fragment key={q}>
                {/* 🔴 KEYED ON THE SCALE, not just the quantity. This box is
                    uncontrolled on purpose — bound to a value, "0." on the way
                    to "0.5" reformats under the typist, the reason `SaleField`
                    holds its percentage as raw text — and `defaultValue` is
                    applied once, at mount. So switching Sold by relabelled the
                    headings and left the OLD numbers sitting in the boxes: a
                    ladder of 1 and 10 kept reading "1" and "10" when it had
                    just become 0.1 g and 1 g, which is the one reading that
                    makes the reinterpretation invisible at the moment it
                    happens. Found in a browser; every static assertion passed.
                    Changing the key remounts the input, so it re-reads. */}
                <input key={`size-${unit ? unit.per : 0}`}
                  type="number" step="any" min={0} defaultValue={shown} aria-label={`Pack size, currently ${label}`}
                  onBlur={e => setQty(q, e.target.value)} style={cell} />
                <input type="number" step="0.01" min={0} value={Number.isFinite(price) ? String(price) : ''}
                  aria-label={`Price for ${label}`} onChange={e => setCell(q, 'price', e.target.value)} style={cell} />
                <input type="number" step="0.01" min={0}
                  value={Number.isFinite((compareAt || {})[String(q)]) ? String((compareAt || {})[String(q)]) : ''}
                  aria-label={`Strikethrough price for ${label}`} onChange={e => setCell(q, 'was', e.target.value)} style={cell} />
                <span style={{ fontFamily: 'var(--mono)', fontSize: 11.5, color: 'var(--ink-3)' }}>
                  {Number.isFinite(per) ? `$${per.toFixed(2)}` : '—'}
                </span>
                {/* ⚠️ Sold out is NOT Remove. Removing the row deletes the
                    price and the customer loses the size entirely; this keeps
                    the price and the tile, greyed, so putting it back on sale
                    later is one tick rather than retyping a ladder. */}
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--ink-3)', cursor: 'pointer' }}>
                  <input type="checkbox" checked={gone.has(q)}
                    aria-label={`Mark ${label} sold out`}
                    onChange={e => toggleGone(q, e.target.checked)} />
                  {gone.has(q) ? 'Off sale' : 'On sale'}
                </label>
                <button type="button" className="btn btn-ghost btn-sm"
                  aria-label={`Remove ${label}`} onClick={() => removeRow(q)}>Remove</button>
              </Fragment>
            );
          })}
        </div>
      )}
      {sizeError && (
        <p role="alert" style={{ fontSize: 12.5, color: 'var(--warn)', margin: '0 0 8px' }}>{sizeError}</p>
      )}
      <button type="button" className="btn btn-ghost btn-sm" onClick={addRow}>
        {qtys.length ? 'Add pack size' : 'Add pack pricing'}
      </button>
      <div style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 4, lineHeight: 1.4 }}>
        These sizes are exactly what the customer is offered. Leave it empty and the
        product is priced at quantity x the single price, with no bulk discount.
      </div>
    </div>
  );
}

function ImageField({
  value, productId, onChange,
  label = 'Product image',
  // Which admin permission the upload is checked against, and nothing more —
  // products and articles share one bucket because they are the same kind of
  // object (a public image the owner picked) and splitting them would mean a
  // second bucket to create, make public and keep in remotePatterns.
  scope = 'products',
  placeholder = '/products/blue-razz-30.webp',
}: {
  value: string; productId?: string; onChange: (v: string) => void;
  label?: string; scope?: 'products' | 'blog'; placeholder?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // File picked but not yet framed. Chosen files go through the cropper rather
  // than straight to upload: the route re-encodes to a 1200px longest edge, so a
  // photo with the subject small in frame arrives with no resolution left to crop
  // with. Framing has to happen before the bytes leave the browser.
  const [pending, setPending] = useState<File | null>(null);
  // Whether the preview is open full size. The thumbnail is 56px, which is
  // enough to see that *an* image is set and not enough to see which.
  const [viewing, setViewing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  // The other fields wrap their single input in a <label>. This one holds three
  // controls, so it must NOT — a label names exactly one control, and wrapping
  // several made the buttons' accessible names come out as the whole block's text
  // ("Product image Remove https://…"). Label the text input by id instead.
  const pathId = useId();
  const helpId = useId();

  const upload = async (file: File) => {
    // Check before sending. `accept` on a file input is only a filter hint — the
    // OS dialog still offers "All Files", and drag-and-drop ignores it entirely —
    // so without this a 5 MB PDF gets uploaded just to be rejected on arrival.
    // Same validator the route runs, so the two can't drift apart.
    const pre = validateUpload({ type: file.type, size: file.size });
    if (!pre.ok) { setErr(pre.error); return; }

    setBusy(true); setErr('');
    try {
      const body = new FormData();
      body.append('file', file);
      if (productId) body.append('productId', productId);
      body.append('scope', scope);
      // Not aFetch: it forces Content-Type: application/json, which would stop the
      // browser setting the multipart boundary and the body would be unparseable.
      const res = await fetch('/api/admin/upload', {
        method: 'POST', headers: { 'x-admin-key': getAdminKey() }, body,
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(d.error || 'Upload failed.'); return; }
      onChange(d.url);
    } catch {
      setErr('Could not reach the server.');
    } finally {
      setBusy(false);
    }
  };

  // Copy the address already in the box onto our storage. JSON rather than
  // multipart, which is how the route tells the two apart.
  //
  // ⚠️ It sends `value` — what is in the field — and NOT a url from anywhere
  // else, so what gets copied is what the warning above is about. The response
  // replaces the field, which is the whole confirmation: the address turns into
  // ours and the warning disappears on its own.
  const importUrl = async () => {
    setBusy(true); setErr('');
    try {
      const res = await fetch('/api/admin/upload', {
        method: 'POST',
        headers: { 'x-admin-key': getAdminKey(), 'content-type': 'application/json' },
        body: JSON.stringify({ url: value, productId, scope }),
      });
      const d = await res.json().catch(() => ({}));
      // fetch does not throw on a 4xx/5xx — the rule this panel keeps
      // relearning — so a refusal has to be read off the status or the field
      // would be left unchanged with nothing said.
      if (!res.ok) { setErr(d.error || 'Could not copy that image.'); return; }
      onChange(d.url);
    } catch {
      setErr('Could not reach the server.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <label htmlFor={pathId} style={{ fontSize: 12, color: 'var(--ink-3)', display: 'block', marginBottom: 4 }}>{label}</label>
      {pending && (
        <ImageCropper
          file={pending}
          onCancel={() => setPending(null)}
          onCropped={cropped => { setPending(null); void upload(cropped); }}
        />
      )}
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <div style={{ width: 56, height: 56, flexShrink: 0, borderRadius: 'var(--r-sm)', background: 'var(--sage-tint)', overflow: 'hidden', border: '1px solid var(--line)' }}>
          {/* Plain <img>, not next/image, on purpose: this field accepts a pasted
              value, and next/image throws at runtime for any host missing from
              remotePatterns — which would take the whole editor down over a typo.
              It's a 56px admin-only preview, so there's nothing to optimise. */}
          {value ? (
            <button type="button" onClick={() => setViewing(true)}
              aria-label={`View the ${label.toLowerCase()} full size`} title="View full size"
              style={{ padding: 0, border: 0, background: 'none', display: 'block', width: '100%', height: '100%', cursor: 'zoom-in' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={value} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            </button>
          ) : null}
        </div>
        {viewing && value && (
          <Lightbox images={[value]} index={0} alt={label} onIndex={() => {}} onClose={() => setViewing(false)} />
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
              onClick={() => inputRef.current?.click()}>
              {busy ? 'Uploading…' : value ? 'Replace image' : 'Upload image'}
            </button>
            {value && !busy && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { onChange(''); setErr(''); }}>Remove</button>
            )}
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            style={{ display: 'none' }}
            onChange={e => {
              const f = e.target.files?.[0];
              // Reset so picking the same file twice still fires a change.
              e.target.value = '';
              if (!f) return;
              // Validate before opening the cropper, so a PDF is refused here
              // rather than after the owner has spent time framing it.
              const pre = validateUpload({ type: f.type, size: f.size });
              if (!pre.ok) { setErr(pre.error); return; }
              setErr('');
              setPending(f);
            }}
          />
          <input id={pathId} aria-describedby={helpId} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
            style={{ width: '100%', padding: '8px 12px', fontFamily: 'var(--mono)', fontSize: 12, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' }} />
          {/* aria-live so an upload failure is announced, not just recoloured —
              the error and the hint share one slot and colour alone isn't a signal. */}
          <div id={helpId} role={err ? 'alert' : undefined} style={{ fontSize: 11.5, color: err ? 'var(--warn)' : 'var(--ink-3)', marginTop: 4, lineHeight: 1.4 }}>
            {err || 'JPEG, PNG, WebP or AVIF · up to 5 MB. Converted to WebP and resized automatically.'}
          </div>
          {/* 🔴 A value that will NOT render in public, said so here.
              `next/image` refuses a host outside `remotePatterns` before it
              fetches, so somebody else's url is a broken icon on the article
              and a blank tile on the shop — while the 56px preview two inches
              to the left loads it perfectly, because that is a plain `<img>`
              with no such rule. So the editor looked correct and the site did
              not, which is how three published articles went without a cover
              until Andrew noticed (2026-09-28).

              ⚠️ The warning is the half that matters; the button is only the
              convenience. A silent wrong value is what cost the time, and it
              would cost it again for the next url pasted into this box. */}
          {value && !canRenderImage(value) && (
            <div role="status" style={{ marginTop: 8, padding: '8px 10px', border: '1px solid var(--warn)', background: 'var(--warn-bg)', borderRadius: 'var(--r-sm)', fontSize: 11.5, lineHeight: 1.45, color: 'var(--warn)' }}>
              <strong>This picture is on someone else&rsquo;s website, so it will not show on the site.</strong>{' '}
              Copy it onto our storage and it becomes ours — the same as uploading it.
              <div style={{ marginTop: 6 }}>
                <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void importUrl()}>
                  {busy ? 'Copying…' : 'Copy it onto our storage'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Field({ label, value, onChange, textarea, placeholder, autoComplete, hint, inputMode }: { label: string; value: string; onChange: (v: string) => void; textarea?: boolean; placeholder?: string; autoComplete?: string; hint?: string; inputMode?: 'decimal' }) {
  const shared = { width: '100%', padding: '10px 14px', fontFamily: 'var(--sans)', fontSize: 14, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' };
  return (
    <label style={{ display: 'block' }}>
      <span style={{ fontSize: 12, color: 'var(--ink-3)', display: 'block', marginBottom: 4 }}>{label}</span>
      {textarea
        ? <textarea value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} rows={6} style={{ ...shared, resize: 'vertical', lineHeight: 1.5 }} />
        // ⚠️ `autoComplete` exists for the Add-user temp password. It stays a
        // VISIBLE input on purpose — the owner has to read that value back to
        // the person it is for, and masking it just produces a typo nobody can
        // check — but without `new-password` the browser offers to fill the
        // admin's OWN saved credentials into it, and then offers to save the
        // temp one over them.
        // ⚠️ `inputMode="decimal"` rather than `type="number"`: it brings up a
        // numeric keypad on a phone — which is where the `NaN` that prompted
        // `numericField.ts` was typed — without the spinner, the scroll-wheel
        // edits and the browser-dependent empty `.value` that `type="number"`
        // brings with it. It is a keyboard hint, not a guard, so the guard
        // still does the work on a desktop where any character can be typed.
        : <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} autoComplete={autoComplete} inputMode={inputMode} style={shared} />
      }
      {/* The gloss restating a weight product's figure in its own unit — see
          `baseUnitLabel`. Rendered only when there is one, so a tablet's fields
          are byte-identical to what they were. */}
      {hint && (
        <span style={{ fontSize: 11.5, color: 'var(--ink-3)', display: 'block', marginTop: 4, lineHeight: 1.4 }}>{hint}</span>
      )}
    </label>
  );
}

// ── Sections ───────────────────────────────────────────────────────────────

const CARRIERS = ['Canada Post', 'UPS', 'FedEx', 'Purolator', 'DHL', 'Other'];

interface ChatConvo { id: string; name?: string; email?: string; topic?: string; status: string; admin_unread: number; last_message_at: string; assigned_to?: string; }
interface ChatConvoDetail extends ChatConvo { page?: string; context?: string; created_at?: string; }

const TEAM = ['Kristine', 'Andrew', 'Jasmin'];
function avatarColor(s: string): string {
  let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `hsl(${h % 360} 52% 42%)`;
}
function initialsOf(name?: string, email?: string): string {
  const base = (name || email || 'V').trim();
  return (base.split(/\s+/).map(w => w[0]).slice(0, 2).join('') || base[0] || 'V').toUpperCase();
}

const EDIT_INP = { width: '100%', padding: '9px 12px', fontSize: 13, border: '1px solid var(--line)', borderRadius: 8, outline: 'none', background: 'var(--card)', color: 'var(--ink)' } as const;

function Collapsible({ title, subtitle, badge, defaultOpen, children }: { title: string; subtitle?: string; badge?: number; defaultOpen?: boolean; children: React.ReactNode }) {
  const [o, setO] = useState(!!defaultOpen);
  // aria-expanded/aria-controls: the header is a real <button> that shows and
  // hides a region, and without them a screen reader announces the title with
  // no indication that it toggles anything, or whether it is currently open.
  const panelId = useId();
  return (
    <div style={{ border: '1px solid var(--line)', borderRadius: 12, overflow: 'hidden', background: 'var(--card)' }}>
      <button onClick={() => setO(v => !v)} aria-expanded={o} aria-controls={panelId} style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '13px 15px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left' }}>
        <span>
          <span style={{ fontWeight: 600, fontSize: 14, display: 'block' }}>
            {title}{badge !== undefined && <span style={{ marginLeft: 7, fontSize: 11, fontWeight: 700, color: 'var(--ink-3)' }}>{badge}</span>}
          </span>
          {subtitle && <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>{subtitle}</span>}
        </span>
        <span aria-hidden="true" style={{ transform: o ? 'rotate(180deg)' : 'none', transition: 'transform .2s', color: 'var(--ink-3)', fontSize: 12, flexShrink: 0 }}>▼</span>
      </button>
      {o && <div id={panelId} style={{ padding: '0 15px 15px' }}>{children}</div>}
    </div>
  );
}

interface ReportBucket { key: string; label: string; revenue: number; profit: number; orders: number; }
interface ReportTotals { revenue: number; profit: number; orders: number; }
interface ReportBreak { name: string; revenue: number; profit: number; orders: number; }
interface ReportData { period: string; costsSet: boolean; custom: boolean; series: ReportBucket[]; bySource: ReportBreak[]; byPlace: ReportBreak[]; byMethod: ReportBreak[]; byProduct: ProductSalesRow[]; rangeTotal: ReportTotals; today: ReportTotals; week: ReportTotals; month: ReportTotals; }

function ReportsSection() {
  const [period, setPeriod] = useState<'day' | 'week' | 'month'>('day');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  // Which column the product table is ordered by. Revenue first because that is
  // the question asked most; the others exist because "what sells" and "what
  // people come back for" are different questions with different answers.
  const [prodSort, setProdSort] = useState<'revenue' | 'units' | 'orders' | 'repeat'>('revenue');

  useEffect(() => {
    setLoading(true);
    const range = from && to ? `&from=${from}&to=${to}` : '';
    // Normalise the arrays once here rather than guarding `data.series` etc. at
    // each of the ten places that read them. A 200 response missing a key used to
    // throw inside render, which blanks the whole admin page rather than just
    // this section.
    aFetch(`/api/admin/reports?period=${period}${range}`)
      .then(r => r.json())
      .then(d => {
        if (d.error) return;
        setData({ ...d, series: d.series ?? [], bySource: d.bySource ?? [], byPlace: d.byPlace ?? [], byMethod: d.byMethod ?? [], byProduct: d.byProduct ?? [] });
      })
      .catch(() => {}).finally(() => setLoading(false));
  }, [period, from, to]);

  const money = (n: number) => `$${Math.round(n).toLocaleString('en-CA')}`;
  const maxRev = Math.max(1, ...(data?.series || []).map(s => s.revenue));

  function exportCsv() {
    if (!data) return;
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rangeLabel = data.custom && from && to ? `${from} to ${to}` : periodLabel;
    const num = (n: number) => n.toFixed(2);
    const lines: string[] = [];
    lines.push('7OHYEA Sales Report');
    lines.push(`Range,${esc(rangeLabel)}`);
    lines.push('');
    lines.push(['Period', 'Revenue', 'Profit', 'Orders'].join(','));
    for (const s of data.series) lines.push([esc(s.label), num(s.revenue), num(s.profit), s.orders].join(','));
    lines.push('');
    lines.push(['By source', 'Revenue', 'Profit', 'Orders'].join(','));
    for (const r of data.bySource) lines.push([esc(r.name), num(r.revenue), num(r.profit), r.orders].join(','));
    lines.push('');
    lines.push(['By location', 'Revenue', 'Profit', 'Orders'].join(','));
    for (const r of data.byPlace) lines.push([esc(r.name), num(r.revenue), num(r.profit), r.orders].join(','));
    lines.push('');
    // Paid orders only, like every figure in this export — so this is money
    // that arrived by each route, not what was ordered on it.
    lines.push(['By payment method', 'Revenue', 'Profit', 'Orders'].join(','));
    for (const r of data.byMethod) lines.push([esc(r.name), num(r.revenue), num(r.profit), r.orders].join(','));
    lines.push('');
    // ⚠️ Units carry their own label per row and are NOT totalled — a column
    // adding tablets to grams is a number about nothing. Zero rows are exported
    // too: in a spreadsheet the bottom of this block is the discontinue list.
    lines.push(['By product', 'Revenue', 'Units', 'Unit', 'Orders', 'Buyers', 'Repeat buyers', 'Status'].join(','));
    for (const r of data.byProduct) {
      lines.push([esc(r.name), num(r.revenue), r.units, esc(r.unitLabel), r.orders, r.buyers, r.repeatBuyers, r.active ? 'Active' : 'Retired'].join(','));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `7ohyea-report-${data.custom && from ? `${from}_${to}` : period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
  const periodLabel = period === 'day' ? 'Daily (30 days)' : period === 'week' ? 'Weekly (12 weeks)' : 'Monthly (12 months)';
  const cards = [{ label: 'Today', v: data?.today }, { label: 'This week', v: data?.week }, { label: 'This month', v: data?.month }];

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 12, flexWrap: 'wrap' }}>
        <h2 style={{ fontSize: 20 }}>Reports</h2>
        <div style={{ display: 'flex', gap: 4, background: 'var(--paper-2)', padding: 4, borderRadius: 10 }}>
          {(['day', 'week', 'month'] as const).map(p => (
            <button key={p} onClick={() => setPeriod(p)} style={{ fontSize: 13, fontWeight: 600, padding: '6px 14px', borderRadius: 7, border: 'none', cursor: 'pointer', background: period === p ? 'var(--card)' : 'transparent', color: period === p ? 'var(--ink)' : 'var(--ink-3)', boxShadow: period === p ? '0 1px 2px rgba(0,0,0,.08)' : 'none' }}>
              {p === 'day' ? 'Daily' : p === 'week' ? 'Weekly' : 'Monthly'}
            </button>
          ))}
        </div>
      </div>

      {/* Date range */}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 20, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>Date range</span>
        <input type="date" value={from} onChange={e => setFrom(e.target.value)} style={{ padding: '7px 10px', fontSize: 13, border: '1px solid var(--line)', borderRadius: 8, background: 'var(--paper)', color: 'var(--ink)' }} />
        <span style={{ color: 'var(--ink-3)' }}>→</span>
        <input type="date" value={to} onChange={e => setTo(e.target.value)} style={{ padding: '7px 10px', fontSize: 13, border: '1px solid var(--line)', borderRadius: 8, background: 'var(--paper)', color: 'var(--ink)' }} />
        {(from || to) && <button className="btn btn-sm btn-ghost" onClick={() => { setFrom(''); setTo(''); }} style={{ fontSize: 12 }}>Clear</button>}
        {data?.custom && <span style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>· Range: <strong style={{ color: 'var(--ink)' }}>${Math.round(data.rangeTotal.revenue).toLocaleString('en-CA')}</strong> rev · <strong style={{ color: '#1f9d55' }}>${Math.round(data.rangeTotal.profit).toLocaleString('en-CA')}</strong> profit · {data.rangeTotal.orders} orders</span>}
        <button className="btn btn-sm" onClick={exportCsv} disabled={!data} style={{ marginLeft: 'auto', background: 'var(--forest)', color: '#fff', fontSize: 12.5 }}>↓ Export CSV</button>
      </div>

      {/* Summary: today / week / month */}
      <div className="admin-stats" style={{ ...statVars('repeat(auto-fit, minmax(200px, 1fr))', 14), marginBottom: 20 }}>
        {cards.map(({ label, v }) => (
          <div key={label} className="card" style={{ padding: '16px 20px' }}>
            <div style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>{label}</div>
            <div className="display" style={{ fontSize: 26, fontWeight: 800, marginTop: 6 }}>{v ? money(v.revenue) : '—'}</div>
            <div style={{ fontSize: 13, marginTop: 4 }}>
              <span style={{ color: '#1f9d55', fontWeight: 600 }}>{v ? `${money(v.profit)} profit` : ''}</span>
              <span style={{ color: 'var(--ink-3)' }}>{v ? ` · ${v.orders} orders` : ''}</span>
            </div>
          </div>
        ))}
      </div>

      {data && !data.costsSet && (
        <div className="card" style={{ padding: '12px 16px', marginBottom: 16, fontSize: 13, color: 'var(--ink-2)' }}>
          💡 Profit currently equals revenue because product costs aren’t set. Go to <strong>Products</strong> → edit each product → fill the <strong>Cost</strong> field for real profit.
        </div>
      )}

      {/* Chart */}
      <div className="card" style={{ padding: '20px 22px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700 }}>Revenue &amp; profit — {periodLabel}</h3>
          <div style={{ display: 'flex', gap: 14, fontSize: 12, color: 'var(--ink-3)' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: 'var(--forest)' }} /> Revenue</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: '#1f9d55' }} /> Profit</span>
          </div>
        </div>
        {loading && <div style={{ padding: 20, color: 'var(--ink-3)', fontSize: 13 }}>Loading…</div>}
        {!loading && (!data || data.series.length === 0) && <div style={{ padding: 20, color: 'var(--ink-3)', fontSize: 13 }}>No paid orders in this range yet.</div>}
        {!loading && data && data.series.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 200, overflowX: 'auto', paddingBottom: 20 }}>
            {data.series.map(s => (
              <div key={s.key} title={`${s.label}: ${money(s.revenue)} revenue · ${money(s.profit)} profit · ${s.orders} orders`}
                style={{ flex: '1 0 24px', minWidth: 24, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
                <div style={{ width: '100%', height: 160, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 2 }}>
                  <div style={{ width: '42%', background: 'var(--forest)', borderRadius: '3px 3px 0 0', height: `${(s.revenue / maxRev) * 100}%`, minHeight: s.revenue > 0 ? 2 : 0 }} />
                  <div style={{ width: '42%', background: '#1f9d55', borderRadius: '3px 3px 0 0', height: `${(Math.max(0, s.profit) / maxRev) * 100}%`, minHeight: s.profit > 0 ? 2 : 0 }} />
                </div>
                <span style={{ fontSize: 9.5, color: 'var(--ink-3)', whiteSpace: 'nowrap' }}>{s.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Table */}
      {data && data.series.length > 0 && (
        <div className="card" style={{ marginTop: 16, padding: 0, overflow: 'hidden' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr 0.7fr', padding: '12px 20px', background: 'var(--paper-2)', fontSize: 11, fontFamily: 'var(--mono)', letterSpacing: '.05em', textTransform: 'uppercase', color: 'var(--ink-3)' }}>
            <span>Period</span><span>Revenue</span><span>Profit</span><span>Orders</span>
          </div>
          {[...data.series].reverse().map(s => (
            <div key={s.key} style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr 0.7fr', padding: '11px 20px', borderTop: '1px solid var(--line-2)', fontSize: 13 }}>
              <span>{s.label}</span>
              <span style={{ fontWeight: 600 }}>{money(s.revenue)}</span>
              <span style={{ color: '#1f9d55', fontWeight: 600 }}>{money(s.profit)}</span>
              <span style={{ color: 'var(--ink-3)' }}>{s.orders}</span>
            </div>
          ))}
        </div>
      )}

      {/* By product — the breakdown Kyle asked for. */}
      {data && <ProductSalesCard rows={data.byProduct} sort={prodSort} setSort={setProdSort} money={money} />}

      {/* Breakdowns: source · payment method · location. `.report-breaks`, not
          `.overview-grid` — see globals.css for why the shared class can't take
          a third card. */}
      {data && (
        <div className="report-breaks" style={{ marginTop: 16 }}>
          <BreakdownCard title="By source" caption="How buyers arrived" rows={data.bySource} money={money} />
          <BreakdownCard title="By payment method" caption="Money received — paid orders only" rows={data.byMethod} money={money} preserveCase />
          <BreakdownCard title="By location" caption="Province" rows={data.byPlace} money={money} />
        </div>
      )}

    </div>
  );
}

const PRODUCT_TABLE_VARS = tableVars('2.2fr 1fr 1.1fr 0.8fr 1.2fr', 760);

/**
 * Sales by product — top sellers AND the ones nobody is buying.
 *
 * 🔴 **The zero rows are the feature, not a side effect.** Kyle's ask was to
 * see top and bottom performers so he can discontinue weak SKUs and rotate
 * stock; a table grouped from orders shows only what sold, so the products
 * worth dropping would be the exact rows missing from it. The list is seeded
 * from the catalogue instead — see `productSales.ts` — so the bottom of this
 * table IS the answer to half the question.
 *
 * ⚠️ Units are labelled PER ROW and never totalled: powders sell by the gram
 * and tablets by the tablet, so one column summing both is meaningless. Same
 * reason `orderLine.ts` routes every quantity through `packTierLabel`.
 */
function ProductSalesCard({ rows, sort, setSort, money }: {
  rows: ProductSalesRow[];
  sort: 'revenue' | 'units' | 'orders' | 'repeat';
  setSort: (s: 'revenue' | 'units' | 'orders' | 'repeat') => void;
  money: (n: number) => string;
}) {
  const sorted = [...rows].sort((a, b) => {
    if (sort === 'units') return b.units - a.units || a.name.localeCompare(b.name);
    if (sort === 'orders') return b.orders - a.orders || a.name.localeCompare(b.name);
    // ⚠️ Sorted by the RATE, but a product with one buyer who happened to come
    // back is 100% and tells you nothing — so ties break on how many buyers
    // there were, keeping the rows with real evidence at the top.
    if (sort === 'repeat') return repeatRate(b) - repeatRate(a) || b.buyers - a.buyers;
    return b.revenue - a.revenue || a.name.localeCompare(b.name);
  });
  const max = Math.max(1, ...rows.map(r => r.revenue));
  const sold = rows.filter(r => r.orders > 0).length;
  const quiet = rows.filter(r => r.orders === 0 && r.active);
  const SORTS = [
    { k: 'revenue' as const, label: 'Revenue' },
    { k: 'units' as const, label: 'Units' },
    { k: 'orders' as const, label: 'Orders' },
    { k: 'repeat' as const, label: 'Repeat rate' },
  ];

  return (
    <div className="card" style={{ marginTop: 16, padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: '15px 20px', borderBottom: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div>
          <h3 style={{ fontSize: 15, fontWeight: 700 }}>By product</h3>
          <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 1 }}>
            {sold} of {rows.length} products sold in this range
            {quiet.length > 0 && <> · <strong style={{ color: 'var(--forest-text)' }}>{quiet.length} live product{quiet.length === 1 ? '' : 's'} sold nothing</strong></>}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 4, background: 'var(--paper-2)', padding: 4, borderRadius: 10, flexWrap: 'wrap' }}>
          {SORTS.map(o => (
            <button key={o.k} onClick={() => setSort(o.k)}
              style={{ fontSize: 12, fontWeight: 600, padding: '5px 11px', borderRadius: 7, border: 'none', cursor: 'pointer', background: sort === o.k ? 'var(--card)' : 'transparent', color: sort === o.k ? 'var(--ink)' : 'var(--ink-3)' }}>
              {o.label}
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 && <div style={{ padding: 20, color: 'var(--ink-3)', fontSize: 13 }}>No products to report on.</div>}

      {rows.length > 0 && (
        <div className="admin-table" style={PRODUCT_TABLE_VARS}>
          <div className="admin-table-head" style={{ padding: '11px 20px', background: 'var(--paper-2)', fontSize: 11, fontFamily: 'var(--mono)', letterSpacing: '.05em', textTransform: 'uppercase', color: 'var(--ink-3)' }}>
            <span>Product</span><span>Revenue</span><span>Units</span><span>Orders</span><span>Repeat buyers</span>
          </div>
          {sorted.map((r, i) => {
            // A live product with no sales at all in the range — the row the
            // whole table exists for. Dimmed rather than hidden or flagged red:
            // it is information, not a fault.
            const idle = r.orders === 0;
            return (
              <div key={r.id} className="admin-table-row"
                style={{ padding: '11px 20px', borderTop: '1px solid var(--line-2)', alignItems: 'center', fontSize: 13, background: i % 2 ? 'rgba(0,0,0,.012)' : 'transparent', opacity: idle ? 0.62 : 1 }}>
                <div data-l="Product" style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</div>
                  <div style={{ height: 5, background: 'var(--paper-2)', borderRadius: 3, overflow: 'hidden', marginTop: 5, maxWidth: 220 }}>
                    <div style={{ height: '100%', width: `${(r.revenue / max) * 100}%`, background: 'var(--forest)', borderRadius: 3 }} />
                  </div>
                </div>
                <span data-l="Revenue" className="display" style={{ fontWeight: 700, minWidth: 0 }}>{money(r.revenue)}</span>
                {/* The unit comes from the row, never a shared heading: "310 g"
                    and "1,240 units" sit in one column and mean different things. */}
                <span data-l="Units" style={{ color: 'var(--ink-2)', minWidth: 0 }}>
                  {r.units > 0 ? `${r.units.toLocaleString('en-CA')} ${r.unitLabel}` : '—'}
                </span>
                <span data-l="Orders" style={{ color: 'var(--ink-3)', minWidth: 0 }}>{r.orders || '—'}</span>
                <span data-l="Repeat buyers" style={{ color: 'var(--ink-3)', fontSize: 12.5, minWidth: 0 }}>
                  {r.buyers > 0
                    ? `${r.repeatBuyers} of ${r.buyers} (${Math.round(repeatRate(r) * 100)}%)`
                    : '—'}
                  {!r.active && <span style={{ marginLeft: 6, fontSize: 11, color: 'var(--ink-3)' }}>· retired</span>}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Stated on screen because the two figures sit one card apart and would
          otherwise read as a discrepancy: the card above is what customers PAID
          (shipping and tax included), this is what the GOODS earned. */}
      <div style={{ padding: '11px 20px', borderTop: '1px solid var(--line-2)', fontSize: 12, color: 'var(--ink-3)', lineHeight: 1.5 }}>
        Revenue here is product value only — it excludes shipping and tax, so it will not match the totals above.
        Repeat buyers counts people who bought the same product in more than one separate order; guest checkouts can’t be matched to a person, so they’re in Orders but not here.
      </div>
    </div>
  );
}

/**
 * ⚠️ `preserveCase` exists for ONE reason and must default off. The row name is
 * `textTransform: capitalize`, which is right for By source — those are raw
 * keys (`direct` → `Direct`) — and WRONG for By payment method, where the label
 * already arrives display-cased from `paymentMethodChip`. Capitalised, the
 * shared map renders "E-Transfer" here while /admin → Orders renders
 * "e-Transfer" from the same string, which is the two-surfaces-disagree failure
 * that map exists to prevent. Found by rendering the card, not by reading it.
 */
function BreakdownCard({ title, caption, rows, money, preserveCase = false }: { title: string; caption: string; rows: ReportBreak[]; money: (n: number) => string; preserveCase?: boolean }) {
  const max = Math.max(1, ...rows.map(r => r.revenue));
  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: '15px 20px', borderBottom: '1px solid var(--line)' }}>
        <h3 style={{ fontSize: 15, fontWeight: 700 }}>{title}</h3>
        <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 1 }}>{caption}</div>
      </div>
      {rows.length === 0 && <div style={{ padding: 20, color: 'var(--ink-3)', fontSize: 13 }}>No data in this range.</div>}
      {rows.map(r => (
        <div key={r.name} style={{ padding: '11px 20px', borderTop: '1px solid var(--line-2)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, fontSize: 13, marginBottom: 6 }}>
            <span style={{ fontWeight: 600, textTransform: preserveCase ? 'none' : 'capitalize', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
            <span style={{ flexShrink: 0, color: 'var(--ink-3)', fontSize: 12 }}>
              <strong style={{ color: 'var(--ink)' }}>{money(r.revenue)}</strong> · <span style={{ color: '#1f9d55' }}>{money(r.profit)}</span> · {r.orders}
            </span>
          </div>
          <div style={{ height: 6, background: 'var(--paper-2)', borderRadius: 3, overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${(r.revenue / max) * 100}%`, background: 'var(--forest)', borderRadius: 3 }} />
          </div>
        </div>
      ))}
    </div>
  );
}


interface OverviewData {
  revenueToday: number; paidToday: number; ordersToday: number;
  pending: number; pendingValue: number; activeChats: number;
  recentOrders: Array<{ order_number: string; name?: string; source?: string; total: number; payment_status: string; created_at: string }>;
  recentChats: Array<{ id: string; name?: string; topic?: string; preview?: string; admin_unread: number; last_message_at: string }>;
}

function OverviewSection({ onNavigate }: { onNavigate: (t: Tab) => void }) {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = () => aFetch('/api/admin/overview').then(r => r.json()).then(d => { if (!d.error) setData(d); }).catch(() => {}).finally(() => setLoading(false));
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, []);

  const initials = (name?: string) => ((name || 'V').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase() || 'V');

  const money = (n: number) => `$${n.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  // The sub-lines exist because "Revenue today $0" beside "Orders today 2" reads
  // as a contradiction at a glance. It isn't — revenue counts paid orders only —
  // but nothing on the card said so. Pending carries its dollar value because
  // that's the number used to match a Square deposit back to an order.
  const cards: { label: string; value: string | number; sub?: string }[] = [
    {
      label: 'Revenue today',
      value: data ? money(data.revenueToday) : '—',
      sub: data ? `${data.paidToday} paid order${data.paidToday === 1 ? '' : 's'}` : undefined,
    },
    {
      label: 'Orders today',
      value: data ? data.ordersToday : '—',
      sub: data && data.ordersToday > data.paidToday
        ? `${data.ordersToday - data.paidToday} awaiting payment`
        : undefined,
    },
    {
      label: 'Pending payment',
      value: data ? data.pending : '—',
      sub: data && data.pending > 0 ? `${money(data.pendingValue)} to reconcile` : undefined,
    },
    { label: 'Active chats', value: data ? data.activeChats : '—' },
  ];

  return (
    <div>
      <h2 style={{ fontSize: 20, marginBottom: 16 }}>Overview</h2>

      <div className="admin-stats" style={{ ...statVars('repeat(auto-fit, minmax(160px, 1fr))', 14), marginBottom: 20 }}>
        {cards.map(c => (
          <div key={c.label} className="card" style={{ padding: '18px 20px' }}>
            <div style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>{c.label}</div>
            <div className="display" style={{ fontSize: 30, fontWeight: 800, marginTop: 6 }}>{c.value}</div>
            {/* Reserve the line even when empty so the four cards stay the same
                height — otherwise the grid jitters as orders come and go. */}
            <div style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 4, minHeight: 16 }}>{c.sub ?? ''}</div>
          </div>
        ))}
      </div>

      <div className="overview-grid">
        {/* Recent orders */}
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid var(--line)' }}>
            <h3 style={{ fontSize: 15, fontWeight: 700 }}>Recent orders</h3>
            <button className="btn btn-sm btn-ghost" onClick={() => onNavigate('orders')} style={{ fontSize: 12 }}>View all →</button>
          </div>
          {loading && <div style={{ padding: 24, color: 'var(--ink-3)', fontSize: 13 }}>Loading…</div>}
          {!loading && (!data || data.recentOrders.length === 0) && <div style={{ padding: 24, color: 'var(--ink-3)', fontSize: 13 }}>No orders yet.</div>}
          {/* `?.` on the array too, not just on `data`. A payload missing this key
              threw inside render and blanked the whole admin page — a partial API
              response shouldn't cost you the panel. */}
          {data?.recentOrders?.map(o => (
            <div key={o.order_number} style={{ display: 'grid', gridTemplateColumns: 'auto 1fr auto auto', gap: 12, alignItems: 'center', padding: '12px 20px', borderBottom: '1px solid var(--line-2)', fontSize: 13 }}>
              <span className="mono" style={{ fontWeight: 700, color: 'var(--forest-deep)', fontSize: 12 }}>{o.order_number}</span>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.name || '—'}</span>
              <span style={{ fontSize: 11.5, color: 'var(--ink-3)', textTransform: 'capitalize' }}>{o.source || 'direct'}</span>
              <Badge s={o.payment_status} type="payment" />
            </div>
          ))}
        </div>

        {/* Live chat */}
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid var(--line)' }}>
            <h3 style={{ fontSize: 15, fontWeight: 700 }}>Live chat</h3>
            <button className="btn btn-sm btn-ghost" onClick={() => onNavigate('messages')} style={{ fontSize: 12 }}>Open →</button>
          </div>
          {!loading && (!data || data.recentChats.length === 0) && <div style={{ padding: 24, color: 'var(--ink-3)', fontSize: 13 }}>No conversations yet.</div>}
          {data?.recentChats?.map(c => (
            <button key={c.id} onClick={() => onNavigate('messages')} style={{ display: 'flex', gap: 11, alignItems: 'flex-start', width: '100%', textAlign: 'left', padding: '13px 20px', borderBottom: '1px solid var(--line-2)', background: 'none', border: 'none', cursor: 'pointer' }}>
              <span style={{ flexShrink: 0, width: 34, height: 34, borderRadius: '50%', background: 'var(--paper-2)', color: 'var(--ink-2)', display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 700 }}>{initials(c.name)}</span>
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontWeight: 600, fontSize: 13.5 }}>{c.name || 'Visitor'}</span>
                  {c.admin_unread > 0 && <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--forest)' }} />}
                </span>
                <span style={{ display: 'block', fontSize: 12.5, color: 'var(--ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.preview || c.topic || '—'}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function MessagesSection({ onUnread }: { onUnread?: (n: number) => void }) {
  const [convos, setConvos] = useState<ChatConvo[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [curConv, setCurConv] = useState<ChatConvoDetail | null>(null);
  const [curOrders, setCurOrders] = useState<Array<{ order_number: string; source?: string; total: number; payment_status: string; fulfillment_status: string; created_at: string }>>([]);
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  // A failed reply used to be indistinguishable from a sent one. This says so.
  const [sendError, setSendError] = useState('');
  // Mirrors `sel` for the async callbacks. `loadThread` runs from a 3-second
  // interval and from send(); by the time a response lands the operator may
  // have clicked a different conversation, and the closure's `sel` is whatever
  // it was when the request went out.
  const selRef = useRef<string | null>(null);
  const [loading, setLoading] = useState(true);
  // Distinguishes "no conversations" from "could not load conversations".
  const [listError, setListError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<string>('all');
  const [showCanned, setShowCanned] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const thread = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mq = () => setIsMobile(window.innerWidth < 720);
    mq(); window.addEventListener('resize', mq);
    return () => window.removeEventListener('resize', mq);
  }, []);

  // Settings (stored in site_content).
  const [autoEnabled, setAutoEnabled] = useState(true);
  const [autoMsg, setAutoMsg] = useState('');
  const [online, setOnline] = useState(false);
  const [expectation, setExpectation] = useState('');
  const [faqs, setFaqs] = useState<ChatFaq[]>(DEFAULT_FAQS);
  const [canned, setCanned] = useState<ChatCanned[]>(DEFAULT_CANNED);
  const [autoSaved, setAutoSaved] = useState(false);
  const [autoSaving, setAutoSaving] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  // Saving reported nothing but success before this, in any circumstance.
  const [saveError, setSaveError] = useState('');
  // The settings as last loaded or last saved. Null until the load answers, so
  // "unsaved changes" can't be claimed before there is anything to compare to.
  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(null);

  useEffect(() => {
    aFetch('/api/admin/content').then(r => r.json()).then(d => {
      const c = d.content || {};
      const nextAuto = c['chat_autoreply_enabled'] !== '0';
      const nextMsg = c['chat_autoreply_message'] || DEFAULT_AUTOREPLY;
      const nextOnline = c['chat_online'] === '1';
      const nextExpectation = c['chat_expectation'] || 'We typically reply within a few hours.';
      const nextFaqs = parseFaqs(c['chat_faqs']);
      const nextCanned = parseCanned(c['chat_canned']);
      setAutoEnabled(nextAuto);
      setAutoMsg(nextMsg);
      setOnline(nextOnline);
      setExpectation(nextExpectation);
      setFaqs(nextFaqs);
      setCanned(nextCanned);
      // Built from the same values in the same order as snapshot(), so an
      // untouched panel is never reported as modified.
      setSavedSnapshot(JSON.stringify({
        autoEnabled: nextAuto, autoMsg: nextMsg, online: nextOnline,
        expectation: nextExpectation, faqs: nextFaqs, canned: nextCanned,
      }));
    }).catch(() => setAutoMsg(DEFAULT_AUTOREPLY));
  }, []);

  // What's currently in the form, as one comparable value. Used for the unsaved
  // marker and to reset the baseline after a successful save.
  const snapshot = () => JSON.stringify({ autoEnabled, autoMsg, online, expectation, faqs, canned });
  const dirty = savedSnapshot !== null && snapshot() !== savedSnapshot;

  // Half-filled rows. These used to be dropped silently on save — a question
  // typed with no answer yet simply never persisted, and because the panel keeps
  // its own state the row stayed on screen looking saved. Named and blocked
  // instead: it takes one keystroke to fix and there is no honest way to guess.
  const incomplete = [
    ...faqs.map((f, i) => (f.q.trim() || f.a.trim()) && !(f.q.trim() && f.a.trim())
      ? `FAQ ${i + 1} is missing its ${f.q.trim() ? 'answer' : 'question'}` : ''),
    ...canned.map((c, i) => (c.label.trim() || c.text.trim()) && !(c.label.trim() && c.text.trim())
      ? `Saved reply ${i + 1} is missing its ${c.label.trim() ? 'text' : 'label'}` : ''),
  ].filter(Boolean) as string[];

  const saveAuto = async () => {
    if (incomplete.length) { setSaveError(incomplete.join('. ') + '.'); return; }
    setAutoSaving(true);
    setSaveError('');

    // Each PUT is checked. `aFetch` does not throw on 4xx/5xx, so the old
    // `try { …six awaits… } catch {}` flashed "✓ Saved" whatever happened —
    // including a 401 after the admin session expired, which is precisely when
    // nothing saves. The route takes one key per request, so a failure partway
    // leaves the earlier keys written: the message names which keys did not
    // land rather than claiming the whole thing worked or failed.
    const put = async (key: string, value: string): Promise<string | null> => {
      try {
        const res = await aFetch('/api/admin/content', { method: 'PUT', body: JSON.stringify({ key, value }) });
        if (res.ok) return null;
        return res.status === 401 ? `${key} (not permitted — sign out and back in)` : `${key} (HTTP ${res.status})`;
      } catch {
        return `${key} (unreachable)`;
      }
    };

    const failures = (await Promise.all([
      put('chat_autoreply_enabled', autoEnabled ? '1' : '0'),
      put('chat_autoreply_message', autoMsg.trim()),
      put('chat_online', online ? '1' : '0'),
      put('chat_expectation', expectation.trim()),
      put('chat_faqs', JSON.stringify(faqs.filter(f => f.q.trim() && f.a.trim()))),
      put('chat_canned', JSON.stringify(canned.filter(c => c.label.trim() && c.text.trim()))),
    ])).filter(Boolean) as string[];

    if (failures.length) {
      setSaveError(`Not saved: ${failures.join(', ')}. Other settings on this panel may have saved.`);
    } else {
      // Baseline moves only on a clean save, so the unsaved marker stays up if
      // anything failed.
      setSavedSnapshot(snapshot());
      setAutoSaved(true);
      setTimeout(() => setAutoSaved(false), 2000);
    }
    setAutoSaving(false);
  };

  // Closing the panel with unsaved edits used to lose them without a word — the
  // toggle just unmounted the fields. Everything here is typed by hand, and the
  // auto-reply and the FAQ answers are paragraphs.
  const closeSettings = () => {
    if (showSettings && dirty && !confirm('You have unsaved changes to the chat settings. Close anyway and lose them?')) return;
    setShowSettings(s => !s);
    setSaveError('');
  };

  // Back to the shipped set. There was no route here at all: the defaults were
  // reachable only by deleting every row and reloading, which relied on `[]`
  // falling back to them — and that fallback is exactly what stopped an admin
  // clearing the list on purpose. Now the two are separate, so both need to be
  // possible on purpose.
  const resetFaqs = () => {
    if (!confirm('Replace the FAQ list with the default six? Your current questions will be discarded.')) return;
    setFaqs(DEFAULT_FAQS.map(f => ({ ...f })));
  };
  const resetCanned = () => {
    if (!confirm('Replace the saved replies with the default five? Your current replies will be discarded.')) return;
    setCanned(DEFAULT_CANNED.map(c => ({ ...c })));
  };

  // FAQ + canned editors
  const updateFaq = (i: number, key: 'q' | 'a', v: string) => setFaqs(list => list.map((f, j) => j === i ? { ...f, [key]: v } : f));
  const addFaq = () => setFaqs(list => [...list, { q: '', a: '' }]);
  const removeFaq = (i: number) => setFaqs(list => list.filter((_, j) => j !== i));
  const updateCanned = (i: number, key: 'label' | 'text', v: string) => setCanned(list => list.map((c, j) => j === i ? { ...c, [key]: v } : c));
  const addCanned = () => setCanned(list => [...list, { label: '', text: '' }]);
  const removeCanned = (i: number) => setCanned(list => list.filter((_, j) => j !== i));

  const loadList = async () => {
    // Anything other than an array of conversations used to leave `convos` at []
    // and say nothing — so "you don't have the Messages permission", "the request
    // failed" and "nobody has written in" were the same empty screen. Customers
    // reported unanswered messages that were sitting here unread.
    try {
      const res = await aFetch('/api/admin/chat');
      const d = await res.json().catch(() => ({}));
      if (Array.isArray(d.conversations)) {
        setConvos(d.conversations);
        setListError('');
        onUnread?.(d.conversations.filter((c: ChatConvo) => (c.admin_unread || 0) > 0).length);
      } else {
        setListError(res.status === 401
          ? permDeniedMessage('Messages', 'conversations')
          : (typeof d.error === 'string' ? d.error : `Could not load conversations (HTTP ${res.status}).`));
      }
    } catch {
      setListError('Could not reach the server. Conversations may be waiting — this list is not empty, it is unavailable.');
    }
    setLoading(false);
  };

  const loadThread = async (id: string) => {
    try {
      const d = await aFetch(`/api/admin/chat?c=${encodeURIComponent(id)}`).then(r => r.json());
      // Merged, not assigned — see mergeThread. Also guarded on `id` still
      // being the open conversation: a response for a thread you have since
      // clicked away from would otherwise paint into the new one.
      if (Array.isArray(d.messages)) {
        setMsgs(prev => (id === selRef.current ? mergeThread(prev, d.messages) : prev));
      }
      if (d.conversation) setCurConv(d.conversation);
      setCurOrders(Array.isArray(d.orders) ? d.orders : []);
    } catch {}
  };

  useEffect(() => { loadList(); const t = setInterval(loadList, 8000); return () => clearInterval(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    selRef.current = sel;
    if (!sel) return;
    // A new conversation starts with an empty thread rather than inheriting the
    // last one's: mergeThread unions by id, so without this the previous
    // conversation's messages would sit above the new one's until they aged out.
    setMsgs([]);
    setSendError('');
    loadThread(sel);
    loadList(); // clears the unread badge for this convo
    const t = setInterval(() => loadThread(sel), 3000);
    return () => clearInterval(t);
  }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { thread.current?.scrollTo({ top: 1e9 }); }, [msgs]);

  // Sending a reply. Three things went wrong here before, and all three read to
  // the operator as "sent messages don't show up until I reload":
  //
  //  1. `await aFetch(...)` was the whole error handling. fetch does not throw
  //     on 401/400/500, so a rejected send ran the success path — the draft was
  //     already cleared, the refetch wiped the placeholder, and a message that
  //     never reached the database looked identical to one that did.
  //  2. The refetch replaced the thread wholesale, so the 3-second poll could
  //     land a pre-send snapshot afterwards and erase the reply.
  //  3. The POST returned only `{ok:true}`, so there was no real row to show and
  //     a refetch was the only way to learn what had been stored.
  //
  // Now: the placeholder is swapped for the row the server returns, so nothing
  // depends on a refetch at all; and a failure says so and gives the text back.
  const send = async () => {
    const text = reply.trim();
    if (!text || !sel || sending) return;
    const tmpId = 'tmp-' + Date.now();
    setSending(true);
    setSendError('');
    setMsgs(prev => [...prev, { id: tmpId, sender: 'admin', body: text, created_at: new Date().toISOString() }]);
    setReply('');

    const failed = (why: string) => {
      // Take the placeholder back off screen and hand the typing back, so the
      // reply can be retried without retyping it.
      setMsgs(prev => prev.filter(m => m.id !== tmpId));
      setReply(r => r || text);
      setSendError(why);
    };

    try {
      const res = await aFetch('/api/admin/chat', {
        method: 'POST',
        body: JSON.stringify({ conversationId: sel, body: text }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        failed(res.status === 401
          ? 'Your session has expired, or this account no longer has the Messages permission. Sign out and back in.'
          : (typeof d.error === 'string' ? d.error : `That didn't send (HTTP ${res.status}).`));
      } else if (d.message?.id) {
        // The confirmed row replaces the placeholder in one update — no refetch,
        // so there is no window for a poll to race.
        setMsgs(prev => mergeThread(prev.filter(m => m.id !== tmpId), [d.message]));
        loadList();   // move the conversation up the list and clear its badge
      } else {
        // 200 with no row: shouldn't happen, but fall back to asking the server
        // rather than leaving a placeholder that may never be confirmed.
        loadThread(sel);
      }
    } catch {
      failed("That didn't send — the server could not be reached. Your message is still in the box.");
    }
    setSending(false);
  };

  const setStatus = async (id: string, status: string) => {
    await aFetch('/api/admin/chat', { method: 'PATCH', body: JSON.stringify({ conversationId: id, status }) });
    loadList();
  };

  const assign = async (id: string, who: string) => {
    setCurConv(c => c ? { ...c, assigned_to: who } : c);
    await aFetch('/api/admin/chat', { method: 'PATCH', body: JSON.stringify({ conversationId: id, assigned_to: who }) });
    loadList();
  };

  const current = convos.find(c => c.id === sel);
  const label = (c: ChatConvo) => c.name || c.email || 'Visitor';
  const when = (t: string) => new Date(t).toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

  const q = search.trim().toLowerCase();
  const byFilter = convos.filter(c => {
    if (filter === 'open') return c.status !== 'closed';
    if (filter === 'unanswered') return (c.admin_unread || 0) > 0;
    if (filter.startsWith('topic:')) return c.topic === filter.slice(6);
    return true;
  });
  const filtered = q
    ? byFilter.filter(c => [c.name, c.email, c.topic, c.assigned_to].filter(Boolean).some(v => v!.toLowerCase().includes(q)))
    : byFilter;

  // Basic analytics
  const openCount = convos.filter(c => c.status !== 'closed').length;
  const unanswered = convos.filter(c => (c.admin_unread || 0) > 0).length;
  const topicCounts: Record<string, number> = {};
  for (const c of convos) if (c.topic) topicCounts[c.topic] = (topicCounts[c.topic] || 0) + 1;
  const topics = Object.keys(topicCounts);
  const topTopic = Object.entries(topicCounts).sort((a, b) => b[1] - a[1])[0];

  const stat = (label: string, value: string | number, color?: string) => (
    <div className="card" style={{ padding: '12px 16px' }}>
      <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.04em' }}>{label}</div>
      <div className="display" style={{ fontSize: 22, fontWeight: 700, marginTop: 2, color: color || 'inherit' }}>{value}</div>
    </div>
  );

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, gap: 12, flexWrap: 'wrap' }}>
        <h2 style={{ fontSize: 20 }}>Messages</h2>
        <button className="btn btn-sm btn-ghost" onClick={closeSettings} style={{ fontSize: 13 }}>
          {showSettings ? 'Hide settings' : '⚙ Settings'}
          {/* Visible from outside the panel too, so unsaved work isn't hidden
              behind a collapsed section. */}
          {dirty && <span style={{ color: 'var(--warn)', fontWeight: 700 }}> ·</span>}
        </button>
      </div>

      {/* Analytics */}
      <div className="admin-stats" style={{ ...statVars('repeat(auto-fit, minmax(130px, 1fr))', 12), marginBottom: 16 }}>
        {stat('Conversations', convos.length)}
        {stat('Open', openCount)}
        {stat('Unanswered', unanswered, unanswered > 0 ? '#c0392b' : '#1f9d55')}
        {stat('Top topic', topTopic ? `${topTopic[0]}` : '—')}
      </div>

      {/* Settings (inline, collapsible) */}
      {showSettings && (
        <div className="card" style={{ marginBottom: 16, overflow: 'hidden', padding: 0 }}>
          <div style={{ padding: 14, display: 'grid', gap: 10, background: 'var(--paper-2)' }}>
              <Collapsible title="Availability" subtitle="Online / away status shown to visitors" defaultOpen>
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, cursor: 'pointer', marginBottom: 12 }}>
                  <span style={{ fontSize: 13.5 }}>Show as “Online” to visitors</span>
                  <input type="checkbox" checked={online} onChange={e => setOnline(e.target.checked)} />
                </label>
                <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 6 }}>“Away” expectation line</div>
                <input value={expectation} onChange={e => setExpectation(e.target.value)} placeholder="We typically reply within a few hours." style={EDIT_INP} />
              </Collapsible>

              <Collapsible title="Automatic first reply" subtitle="Instant greeting when a chat starts">
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, cursor: 'pointer', marginBottom: 10 }}>
                  <span style={{ fontSize: 13.5 }}>Enabled</span>
                  <input type="checkbox" checked={autoEnabled} onChange={e => setAutoEnabled(e.target.checked)} />
                </label>
                {autoEnabled && (
                  <textarea value={autoMsg} onChange={e => setAutoMsg(e.target.value)} rows={3} placeholder={DEFAULT_AUTOREPLY}
                    style={{ ...EDIT_INP, resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.5 }} />
                )}
              </Collapsible>

              <Collapsible title="Quick FAQ answers" badge={faqs.length} subtitle="Tappable questions in the chat">
                <div style={{ display: 'grid', gap: 10 }}>
                  {faqs.map((f, i) => (
                    <div key={i} style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 12, background: 'var(--paper)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.04em' }}>Question {i + 1}</span>
                        <button onClick={() => removeFaq(i)} title="Remove" style={{ background: 'none', border: 'none', color: 'var(--ink-3)', cursor: 'pointer', fontSize: 18, lineHeight: 1 }}>×</button>
                      </div>
                      <input value={f.q} onChange={e => updateFaq(i, 'q', e.target.value)} placeholder="Question (e.g. Shipping times?)" style={EDIT_INP} />
                      <textarea value={f.a} onChange={e => updateFaq(i, 'a', e.target.value)} rows={2} placeholder="Answer shown when tapped" style={{ ...EDIT_INP, marginTop: 8, resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.5 }} />
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button onClick={addFaq} className="btn btn-sm btn-ghost" style={{ fontSize: 13 }}>+ Add question</button>
                  <button onClick={resetFaqs} className="btn btn-sm btn-ghost" style={{ fontSize: 13, marginLeft: 'auto', color: 'var(--ink-3)' }}>Restore defaults</button>
                </div>
                {faqs.length === 0 && (
                  <p style={{ fontSize: 12.5, color: 'var(--ink-3)', margin: '10px 0 0' }}>
                    No quick questions — the chat will open straight into a message box. Saving an empty
                    list now sticks; it used to bring the defaults back on the next load.
                  </p>
                )}
              </Collapsible>

              <Collapsible title="Saved replies" badge={canned.length} subtitle="One-click replies in a conversation">
                <div style={{ display: 'grid', gap: 10 }}>
                  {canned.map((c, i) => (
                    <div key={i} style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 12, background: 'var(--paper)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.04em' }}>Reply {i + 1}</span>
                        <button onClick={() => removeCanned(i)} title="Remove" style={{ background: 'none', border: 'none', color: 'var(--ink-3)', cursor: 'pointer', fontSize: 18, lineHeight: 1 }}>×</button>
                      </div>
                      <input value={c.label} onChange={e => updateCanned(i, 'label', e.target.value)} placeholder="Button label (e.g. Shipping)" style={EDIT_INP} />
                      <textarea value={c.text} onChange={e => updateCanned(i, 'text', e.target.value)} rows={2} placeholder="Reply text" style={{ ...EDIT_INP, marginTop: 8, resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.5 }} />
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button onClick={addCanned} className="btn btn-sm btn-ghost" style={{ fontSize: 13 }}>+ Add reply</button>
                  <button onClick={resetCanned} className="btn btn-sm btn-ghost" style={{ fontSize: 13, marginLeft: 'auto', color: 'var(--ink-3)' }}>Restore defaults</button>
                </div>
                {canned.length === 0 && (
                  <p style={{ fontSize: 12.5, color: 'var(--ink-3)', margin: '10px 0 0' }}>
                    No saved replies — the ⚡ shortcut button is hidden until there is at least one.
                  </p>
                )}
              </Collapsible>
            </div>

          {/* Failures used to be swallowed whole: the save was six awaited PUTs
              inside `try { } catch {}`, and aFetch doesn't throw on 4xx/5xx, so
              "✓ Saved" appeared even when a 401 meant nothing was written. */}
          {(saveError || incomplete.length > 0) && (
            <div role="alert" style={{
              padding: '11px 16px', borderTop: '1px solid var(--line)',
              background: 'var(--warn-bg)', color: 'var(--warn)', fontSize: 12.5, lineHeight: 1.5,
            }}>
              {saveError || `${incomplete.join('. ')}.`}
            </div>
          )}

          <div style={{ padding: '13px 16px', borderTop: '1px solid var(--line)', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <button className="btn btn-sm" onClick={saveAuto} disabled={autoSaving || incomplete.length > 0} style={{ background: 'var(--forest)', color: '#fff' }}>
              {autoSaving ? 'Saving…' : 'Save all settings'}
            </button>
            {autoSaved && <span style={{ fontSize: 12.5, color: 'var(--forest)' }}>✓ Saved</span>}
            {/* Unsaved state has to be visible: the panel is six sections of
                hand-typed paragraphs behind a toggle that used to discard them
                silently. */}
            {dirty && !autoSaved && <span style={{ fontSize: 12.5, color: 'var(--warn)' }}>Unsaved changes</span>}
            <button className="btn btn-sm btn-ghost" onClick={closeSettings} style={{ marginLeft: 'auto' }}>Hide</button>
          </div>
        </div>
      )}

      <div className="card" style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '300px 1fr', minHeight: 520, overflow: 'hidden', padding: 0 }}>
        {/* Conversation list — hidden on mobile once a chat is open */}
        {(!isMobile || !sel) && (
        <div style={{ borderRight: isMobile ? 'none' : '1px solid var(--line)', overflowY: 'auto', maxHeight: isMobile ? undefined : 620 }}>
          <div style={{ padding: 10, borderBottom: '1px solid var(--line-2)', position: 'sticky', top: 0, background: 'var(--card)', zIndex: 1 }}>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 8 }}>
              {[['all', 'All'], ['open', 'Open'], ['unanswered', 'Unanswered']].map(([id, lbl]) => (
                <button key={id} onClick={() => setFilter(id)} style={{
                  fontSize: 11.5, fontWeight: 600, padding: '4px 10px', borderRadius: 999, cursor: 'pointer',
                  border: '1px solid ' + (filter === id ? 'var(--forest)' : 'var(--line)'),
                  background: filter === id ? 'var(--forest)' : 'var(--paper)', color: filter === id ? '#fff' : 'var(--ink-2)',
                }}>{lbl}</button>
              ))}
              {topics.map(t => (
                <button key={t} onClick={() => setFilter(`topic:${t}`)} style={{
                  fontSize: 11.5, fontWeight: 600, padding: '4px 10px', borderRadius: 999, cursor: 'pointer',
                  border: '1px solid ' + (filter === `topic:${t}` ? 'var(--forest)' : 'var(--line)'),
                  background: filter === `topic:${t}` ? 'var(--forest)' : 'var(--paper)', color: filter === `topic:${t}` ? '#fff' : 'var(--ink-2)',
                }}>{t}</button>
              ))}
            </div>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, email, topic…"
              style={{ width: '100%', padding: '8px 11px', fontSize: 13, border: '1px solid var(--line)', borderRadius: 8, outline: 'none', background: 'var(--paper)', color: 'var(--ink)' }} />
          </div>
          {loading && <div style={{ padding: 24, color: 'var(--ink-3)', fontSize: 13 }}>Loading…</div>}
          {/* An error must never render as "No messages yet." — that sentence is
              a statement about customers, and getting it wrong means a real
              enquiry sits unanswered while the screen says there is nothing to
              answer. */}
          {!loading && listError && (
            <div role="alert" style={{ margin: 16, padding: '12px 14px', background: 'var(--warn-bg)', border: '1px solid var(--warn)', borderRadius: 8, color: 'var(--warn)', fontSize: 13, lineHeight: 1.5 }}>
              {listError}
            </div>
          )}
          {!loading && !listError && filtered.length === 0 && <div style={{ padding: 24, color: 'var(--ink-3)', fontSize: 13 }}>{convos.length ? 'No matches.' : 'No messages yet.'}</div>}
          {filtered.map(c => {
            const unread = (c.admin_unread || 0) > 0;
            return (
              <button key={c.id} onClick={() => setSel(c.id)} style={{
                display: 'flex', gap: 10, alignItems: 'flex-start', width: '100%', textAlign: 'left', padding: '12px 14px',
                background: sel === c.id ? 'var(--paper-2)' : 'none', border: 'none', borderBottom: '1px solid var(--line-2)', cursor: 'pointer',
              }}>
                <span style={{ flexShrink: 0, width: 34, height: 34, borderRadius: '50%', background: avatarColor(c.name || c.email || c.id), color: '#fff', display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 700 }}>
                  {initialsOf(c.name, c.email)}
                </span>
                <span style={{ minWidth: 0, flex: 1 }}>
                  <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontWeight: unread ? 800 : 600, fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label(c)}</span>
                    {unread
                      ? <span style={{ flexShrink: 0, width: 9, height: 9, borderRadius: '50%', background: 'var(--forest)' }} />
                      : null}
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                    {c.topic && <span style={{ fontSize: 10.5, fontWeight: 600, background: 'var(--paper-2)', color: 'var(--ink-2)', padding: '1px 7px', borderRadius: 6 }}>{c.topic}</span>}
                    {c.assigned_to && <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--forest)' }}>→ {c.assigned_to}</span>}
                    <span style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>{when(c.last_message_at)}{c.status === 'closed' ? ' · closed' : ''}</span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        )}

        {/* Thread — hidden on mobile until a chat is selected */}
        {(!isMobile || sel) && (
        <div style={{ display: 'flex', flexDirection: 'column', maxHeight: 620 }}>
          {!current && <div style={{ margin: 'auto', color: 'var(--ink-3)', fontSize: 14 }}>Select a conversation.</div>}
          {current && (
            <>
              <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--line)' }}>
                {isMobile && <button onClick={() => setSel(null)} style={{ background: 'none', border: 'none', color: 'var(--forest)', cursor: 'pointer', fontSize: 13, fontWeight: 600, padding: '0 0 10px' }}>← All conversations</button>}
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{label(current)}</div>
                    {current.email && <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>{current.email}</div>}
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexShrink: 0, alignItems: 'center' }}>
                    <select value={curConv?.assigned_to || ''} onChange={e => assign(current.id, e.target.value)}
                      title="Assign to"
                      style={{ fontSize: 12, padding: '5px 8px', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--paper)', color: curConv?.assigned_to ? 'var(--forest)' : 'var(--ink-3)', fontWeight: 600, cursor: 'pointer' }}>
                      <option value="">Unassigned</option>
                      {TEAM.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                    <button className="btn btn-sm btn-ghost" onClick={() => setStatus(current.id, current.status === 'closed' ? 'open' : 'closed')} style={{ fontSize: 12 }}>
                      {current.status === 'closed' ? 'Reopen' : 'Close'}
                    </button>
                  </div>
                </div>
                {/* Handoff context */}
                {(curConv?.topic || curConv?.page || curConv?.context) && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                    {curConv?.topic && <span style={{ fontSize: 11, background: 'var(--paper-2)', padding: '2px 8px', borderRadius: 6, color: 'var(--ink-2)' }}>🏷 {curConv.topic}</span>}
                    {curConv?.page && <span style={{ fontSize: 11, background: 'var(--paper-2)', padding: '2px 8px', borderRadius: 6, color: 'var(--ink-2)' }}>📍 {curConv.page}</span>}
                    {curConv?.context && <span style={{ fontSize: 11, background: 'var(--paper-2)', padding: '2px 8px', borderRadius: 6, color: 'var(--ink-2)' }}>🛒 {curConv.context}</span>}
                  </div>
                )}
                {/* Linked order history (matched by email) */}
                {curOrders.length > 0 && (
                  <div style={{ marginTop: 8, background: 'var(--paper-2)', borderRadius: 8, padding: '8px 10px' }}>
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 5 }}>Order history · {curOrders.length}</div>
                    <div style={{ display: 'grid', gap: 4 }}>
                      {curOrders.map(o => (
                        <div key={o.order_number} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5, flexWrap: 'wrap' }}>
                          <span className="mono" style={{ fontWeight: 700, color: 'var(--forest-deep)' }}>{o.order_number}</span>
                          <span style={{ fontWeight: 600 }}>${o.total.toFixed(2)}</span>
                          <Badge s={o.payment_status} type="payment" />
                          <Badge s={o.fulfillment_status} type="fulfillment" />
                          {o.source && <span style={{ color: 'var(--ink-3)', textTransform: 'capitalize' }}>via {o.source}</span>}
                          <span style={{ color: 'var(--ink-4)' }}>{new Date(o.created_at).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div ref={thread} style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 10, background: 'var(--paper)' }}>
                {msgs.map(m => {
                  const mine = m.sender === 'admin' || m.sender === 'auto';
                  return (
                    <div key={m.id} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '78%' }}>
                      <div style={{
                        padding: '9px 13px', borderRadius: 14, fontSize: 13.5, lineHeight: 1.45, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                        background: m.sender === 'admin' ? 'var(--forest)' : m.sender === 'auto' ? 'var(--paper-2)' : '#fff',
                        color: m.sender === 'admin' ? '#fff' : 'var(--ink)',
                        border: m.sender === 'visitor' ? '1px solid var(--line)' : m.sender === 'auto' ? '1px solid var(--line-2)' : 'none',
                      }}>{m.body}</div>
                      <div style={{ fontSize: 10.5, color: 'var(--ink-4)', marginTop: 3, textAlign: mine ? 'right' : 'left' }}>{m.sender === 'auto' ? 'Auto-reply · ' : ''}{when(m.created_at)}</div>
                    </div>
                  );
                })}
              </div>
              {/* Canned replies dropdown */}
              <div style={{ position: 'relative', padding: '10px 12px 0' }}>
                <button onClick={() => setShowCanned(v => !v)}
                  style={{ fontSize: 12, fontWeight: 600, background: 'var(--paper-2)', border: '1px solid var(--line)', color: 'var(--ink-2)', padding: '5px 12px', borderRadius: 999, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  Saved replies <span style={{ fontSize: 10 }}>{showCanned ? '▲' : '▼'}</span>
                </button>
                {showCanned && (
                  <div style={{ position: 'absolute', bottom: '100%', left: 12, marginBottom: 6, background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 10, boxShadow: 'var(--sh-2)', minWidth: 200, maxHeight: 220, overflowY: 'auto', zIndex: 5 }}>
                    {canned.length === 0 && <div style={{ padding: '10px 12px', fontSize: 12.5, color: 'var(--ink-3)' }}>No saved replies.</div>}
                    {canned.map((c, i) => (
                      <button key={i} onClick={() => { setReply(r => (r ? r + '\n' : '') + c.text); setShowCanned(false); }}
                        style={{ display: 'block', width: '100%', textAlign: 'left', padding: '9px 12px', fontSize: 13, background: 'none', border: 'none', borderBottom: i < canned.length - 1 ? '1px solid var(--line-2)' : 'none', cursor: 'pointer', color: 'var(--ink)' }}>
                        {c.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {/* role="alert" so it's announced, not just drawn. A reply that
                  didn't send is the one thing here worth interrupting for: the
                  customer is waiting on it. */}
              {sendError && (
                <div role="alert" style={{
                  borderTop: '1px solid var(--line)', padding: '10px 12px',
                  background: 'var(--warn-bg)', color: 'var(--warn)',
                  fontSize: 12.5, lineHeight: 1.5,
                }}>
                  {sendError}
                </div>
              )}
              <div style={{ borderTop: '1px solid var(--line)', padding: 12, display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                <textarea value={reply} onChange={e => { setReply(e.target.value); if (sendError) setSendError(''); }} rows={1} placeholder="Type a reply…"
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
                  style={{ flex: 1, resize: 'none', maxHeight: 110, padding: '10px 12px', fontSize: 14, fontFamily: 'inherit', border: '1px solid var(--line)', borderRadius: 10, outline: 'none', background: 'var(--paper)', color: 'var(--ink)' }} />
                <button className="btn btn-sm" onClick={send} disabled={sending || !reply.trim()} style={{ background: 'var(--forest)', color: '#fff', flexShrink: 0 }}>
                  {sending ? 'Sending…' : 'Send'}
                </button>
              </div>
            </>
          )}
        </div>
        )}
      </div>
    </div>
  );
}

/**
 * What was actually ordered, and where it goes.
 *
 * Both were already on the Order object — `items` and `address` arrive because
 * /api/orders selects '*' — but nothing rendered them, so filling an order meant
 * opening Supabase to find out what to put in the box and who to post it to.
 *
 * Deliberately shows no per-line prices. Items store {id, qty, pack} and nothing
 * else, so any money here would have to be recomputed from today's catalogue —
 * which silently misreports every order placed before a price change. The row
 * above already carries the real totals as charged.
 */
/**
 * ⚠️ `onPrint` / `printing` / `notice` come in as PROPS rather than this
 * component owning them. The print path needs the admin session header, which
 * lives in `aFetch` in the section above, and the outcome line has to sit beside
 * the button that caused it. A second copy of that logic here is how two screens
 * end up disagreeing about whether a label was printed — the `trackingUrl()`
 * failure this codebase already records.
 */
/**
 * One line of the order's money column.
 *
 * At module scope deliberately: a component declared inside another is a new
 * type on every render, so React unmounts and remounts the subtree — the
 * `ReadRow` lesson from the account page.
 *
 * An undefined amount prints "—" rather than "$0.00". Orders placed before a
 * column existed genuinely have no value, and a confident zero is worse than an
 * honest blank on a screen someone is reconciling against a bank statement.
 */
function MoneyRow({ label, value, strong, tone }: {
  label: string; value?: number | null; strong?: boolean; tone?: string;
}) {
  const n = value === null || value === undefined ? null : Number(value);
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '3px 0' }}>
      <span style={{ color: strong ? 'var(--ink)' : 'var(--ink-3)', fontWeight: strong ? 700 : 400, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
      <span className="mono" style={{ fontWeight: strong ? 700 : 600, color: tone || (strong ? 'var(--ink)' : 'var(--ink-2)'), flexShrink: 0 }}>
        {n === null || Number.isNaN(n) ? '—' : `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(2)}`}
      </span>
    </div>
  );
}

/**
 * Add or correct a tracking number on an order that is ALREADY fulfilled.
 *
 * 🔴 There was no way to do this anywhere in the panel. The Ship button is
 * rendered only while `fulfillment_status === 'unfulfilled'`, so the moment an
 * order was marked shipped the number could never be filled in — and marking
 * shipped with an empty box is a supported workflow that emails the customer
 * *"your tracking number will follow shortly"*. The store made that promise and
 * then had no screen that could keep it. Reported as "people still not getting
 * tracking emails" (Kyle, 2026-09-22).
 *
 * Saving PATCHes `fulfillment_status: 'fulfilled'` alongside the number, which
 * is what `shouldSendShipped` needs to see to send the follow-up — the same
 * shape `submitFulfill` already sends, so there is one request body for both.
 */
function TrackingEditor({ o, onSave }: {
  o: { tracking_number?: string; carrier?: string };
  onSave: (tn: string, carrier: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [tn, setTn] = useState(o.tracking_number || '');
  const [carrier, setCarrier] = useState(o.carrier || 'Canada Post');
  const [saving, setSaving] = useState(false);
  const had = Boolean(o.tracking_number);

  if (!open) {
    return (
      <button className="btn btn-ghost btn-sm" style={{ fontSize: 11, padding: '4px 10px', marginTop: 2 }}
        onClick={() => { setTn(o.tracking_number || ''); setCarrier(o.carrier || 'Canada Post'); setOpen(true); }}>
        {had ? 'Edit tracking' : '+ Add tracking number'}
      </button>
    );
  }
  return (
    <div style={{ marginTop: 6, display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <select value={carrier} onChange={e => setCarrier(e.target.value)}
          style={{ padding: '6px 8px', fontSize: 12.5, border: '1px solid var(--line)', borderRadius: 6, background: 'var(--paper)', color: 'var(--ink)' }}>
          {['Canada Post', 'Purolator', 'UPS', 'FedEx', 'DHL'].map(c => <option key={c}>{c}</option>)}
        </select>
        <input value={tn} onChange={e => setTn(e.target.value)} placeholder="Tracking number"
          style={{ flex: 1, minWidth: 0, padding: '6px 10px', fontSize: 12.5, fontFamily: 'var(--mono)', border: '1px solid var(--line)', borderRadius: 6, background: 'var(--paper)', color: 'var(--ink)' }} />
      </div>
      {/* ⚠️ Says plainly that saving EMAILS the customer. This is the one
          control in the panel whose whole purpose is to send a message, and a
          button that quietly mails a customer is worse than one that does
          nothing. */}
      <p style={{ fontSize: 11.5, color: 'var(--ink-3)', margin: 0 }}>
        Saving emails the customer their tracking number
        {had ? ' again, with the corrected value.' : ' — the one they were told would follow.'}
      </p>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn btn-primary btn-sm" style={{ fontSize: 11.5 }} disabled={saving || !tn.trim()}
          onClick={async () => { setSaving(true); await onSave(tn.trim(), carrier); setSaving(false); setOpen(false); }}>
          {saving ? 'Saving…' : 'Save and email'}
        </button>
        <button className="btn btn-ghost btn-sm" style={{ fontSize: 11.5 }} disabled={saving} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/**
 * Correct the delivery address before the label is bought.
 *
 * Client, 2026-09-27: *"is there a way you can allow me to edit the address to
 * add a note on the shipping label in the backend before it gets printed? In
 * case someone forgets the unit number etc."*
 *
 * 🔴 **The PROVINCE is shown and cannot be changed**, and the panel says why
 * rather than just greying it out. It is the tax basis — `calcTax` charged from
 * it and that money is already taken — so a silent read-only field reads as a
 * bug, and somebody works around it by editing the postal code instead. That is
 * refused too, by the same rule, and this line is what stops the attempt.
 *
 * ⚠️ The unit carries ClickShip's 30-character cap, the same one the checkout
 * field does, and says the number. A `maxLength` that stops the typing with
 * nothing on screen saying why reads as a broken field — and the alternative,
 * accepting more, is an instruction shown in full everywhere except on the
 * parcel.
 */
function AddressEditor({ address, onSave, onOpenChange }: {
  address: NonNullable<Order['address']>;
  onSave: (a: { street: string; unit: string; city: string; postal: string; phone: string }) => Promise<string>;
  /**
   * 🔴 The modal's Enter shortcut must not buy a label while somebody is
   * mid-correction here — the parcel would be routed to the address the edit
   * exists to fix. The state is private to this component, so it is reported
   * up rather than lifted: every other caller is unaffected and the editor
   * keeps owning its own draft. Every `setOpen` goes through `show()`, or the
   * parent's copy silently stops matching.
   */
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const show = (v: boolean) => { setOpen(v); onOpenChange?.(v); };
  const [f, setF] = useState({
    street: address.street || '', unit: address.unit || '',
    city: address.city || '', postal: address.postal || '', phone: address.phone || '',
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const start = () => {
    setF({
      street: address.street || '', unit: address.unit || '',
      city: address.city || '', postal: address.postal || '', phone: address.phone || '',
    });
    setErr(''); show(true);
  };

  const line = [address.street, address.unit, address.city, address.province, address.postal]
    .filter(Boolean).join(', ');

  if (!open) {
    return (
      <div style={{ marginBottom: 18, fontSize: 12.5, color: 'var(--ink-3)', display: 'flex', alignItems: 'flex-start', gap: 10 }}>
        <div style={{ minWidth: 0, flex: '1 1 auto', lineHeight: 1.45 }}>
          <div style={{ color: 'var(--ink-4)', fontSize: 11.5 }}>Shipping to</div>
          <div style={{ color: 'var(--ink-2)' }}>{line || 'No address on this order'}</div>
          {!address.unit && (
            // The case Kyle described, and the one nothing else would surface:
            // a missing unit is not an error anywhere — the label prints, the
            // courier reaches the building, and the parcel stops in the lobby.
            <div style={{ color: 'var(--ink-4)', fontSize: 11.5, marginTop: 2 }}>No unit or buzzer number.</div>
          )}
        </div>
        <button className="btn btn-ghost btn-sm" style={{ fontSize: 11, padding: '4px 10px', flexShrink: 0 }} onClick={start}>
          Edit
        </button>
      </div>
    );
  }

  const field = (
    key: 'street' | 'unit' | 'city' | 'postal' | 'phone',
    label: string, hint?: string, max?: number,
  ) => (
    <label style={{ display: 'block', fontSize: 11.5, color: 'var(--ink-3)' }}>
      {label}
      <input
        value={f[key]}
        maxLength={max}
        onChange={e => setF(v => ({ ...v, [key]: e.target.value }))}
        style={{ width: '100%', boxSizing: 'border-box', marginTop: 3, padding: '7px 9px', fontSize: 13, border: '1px solid var(--line)', borderRadius: 6, background: 'var(--paper)', color: 'var(--ink)', outline: 'none' }}
      />
      {hint && <span style={{ display: 'block', color: 'var(--ink-4)', fontSize: 11, marginTop: 2 }}>{hint}</span>}
    </label>
  );

  return (
    <div style={{ marginBottom: 18, padding: '12px 14px', background: 'var(--sage-tint)', borderRadius: 'var(--r-sm)', display: 'grid', gap: 9 }}>
      <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ink-2)' }}>Delivery address</div>
      {field('street', 'Street')}
      {field('unit', 'Unit / buzzer — prints on the label', `Up to 30 characters (ClickShip's limit).`, 30)}
      {field('city', 'City')}
      <div style={{ display: 'flex', gap: 9 }}>
        <div style={{ flex: '1 1 0', minWidth: 0 }}>{field('postal', 'Postal code')}</div>
        <div style={{ flex: '1 1 0', minWidth: 0 }}>
          <label style={{ display: 'block', fontSize: 11.5, color: 'var(--ink-3)' }}>
            Province
            <input value={address.province || ''} readOnly disabled
              style={{ width: '100%', boxSizing: 'border-box', marginTop: 3, padding: '7px 9px', fontSize: 13, border: '1px solid var(--line)', borderRadius: 6, background: 'var(--line)', color: 'var(--ink-3)' }} />
            <span style={{ display: 'block', color: 'var(--ink-4)', fontSize: 11, marginTop: 2 }}>
              Fixed — it set the tax already charged.
            </span>
          </label>
        </div>
      </div>
      {field('phone', 'Phone', 'Carriers refuse to book a shipment without one.')}
      {err && <p style={{ fontSize: 11.5, color: 'var(--warn)', margin: 0 }}>{err}</p>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn btn-primary btn-sm" style={{ fontSize: 11.5 }} disabled={saving}
          onClick={async () => {
            setSaving(true);
            const problem = await onSave({
              street: f.street.trim(), unit: f.unit.trim(), city: f.city.trim(),
              postal: f.postal.trim(), phone: f.phone.trim(),
            });
            setSaving(false);
            setErr(problem);
            // Stays open on a refusal, with the typing intact — closing would
            // discard the correction AND look like it saved.
            if (!problem) show(false);
          }}>
          {saving ? 'Saving…' : 'Save address'}
        </button>
        <button className="btn btn-ghost btn-sm" style={{ fontSize: 11.5 }} disabled={saving} onClick={() => show(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** How long a staff note may be. Mirrors MAX_NOTE in /api/admin/order-notes. */
const MAX_STAFF_NOTE = 2000;

/**
 * The private note on an order — "a place for me to add notes to orders that
 * only I can see" (owner via the client, 2026-09-27).
 *
 * 🔴 **It says on screen that the customer cannot see it**, and that line is
 * the feature rather than decoration. The box sits inches below the CUSTOMER's
 * own checkout note, in the same panel, and the whole value of a private note
 * is being sure of it before you write "refund chaser — do not ship again".
 * Somebody who is not sure writes nothing, or writes it somewhere worse.
 *
 * ⚠️ Read-only until Edit, like the account details form. A textarea sitting
 * open on every expanded row reads as work waiting to be done, and this panel
 * is opened to pack parcels far more often than to write.
 */
function StaffNoteEditor({ note, migrationPending, onSave }: {
  note: StaffNote | undefined;
  migrationPending: boolean;
  onSave: (note: string) => Promise<string>;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(note?.note || '');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const start = () => { setDraft(note?.note || ''); setErr(''); setOpen(true); };

  const save = async () => {
    setSaving(true);
    const problem = await onSave(draft.trim().slice(0, MAX_STAFF_NOTE));
    setSaving(false);
    setErr(problem);
    // Stays open on a failure, with the typed text intact. Closing would
    // discard the note AND look like it saved.
    if (!problem) setOpen(false);
  };

  const label = (
    <div className="mono" style={{ fontSize: 10.5, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--ink-3)', fontWeight: 700, marginBottom: 4 }}>
      Staff note · not shown to the customer
    </div>
  );

  if (!open) {
    return (
      <div style={{ marginTop: 12, padding: '10px 12px', background: 'var(--sage-tint)', border: '1px dashed var(--line)', borderRadius: 'var(--r-sm)' }}>
        {label}
        {note?.note
          ? <div style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{note.note}</div>
          : <div style={{ fontSize: 12.5, color: 'var(--ink-4)' }}>No note on this order.</div>}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-ghost btn-sm" style={{ fontSize: 11, padding: '4px 10px' }} onClick={start}>
            {note?.note ? 'Edit note' : '+ Add a note'}
          </button>
          {note?.updated_at && (
            <span style={{ fontSize: 11, color: 'var(--ink-4)' }}>
              {note.updated_by ? `${note.updated_by} · ` : ''}{new Date(note.updated_at).toLocaleString('en-CA')}
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div style={{ marginTop: 12, padding: '10px 12px', background: 'var(--sage-tint)', border: '1px dashed var(--line)', borderRadius: 'var(--r-sm)' }}>
      {label}
      <textarea
        value={draft}
        onChange={e => setDraft(e.target.value)}
        maxLength={MAX_STAFF_NOTE}
        rows={3}
        placeholder="Anything you want to remember about this order…"
        style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontFamily: 'var(--sans)', fontSize: 13, lineHeight: 1.5, border: '1px solid var(--line)', borderRadius: 6, background: 'var(--paper)', color: 'var(--ink)', outline: 'none', resize: 'vertical' }}
      />
      {migrationPending && (
        <p style={{ fontSize: 11.5, color: 'var(--warn)', margin: '6px 0 0' }}>
          Notes are not stored yet — run <span className="mono">2026_09_order_staff_notes.sql</span> in Supabase.
        </p>
      )}
      {err && <p style={{ fontSize: 11.5, color: 'var(--warn)', margin: '6px 0 0' }}>{err}</p>}
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button className="btn btn-primary btn-sm" style={{ fontSize: 11.5 }} disabled={saving} onClick={save}>
          {saving ? 'Saving…' : 'Save note'}
        </button>
        <button className="btn btn-ghost btn-sm" style={{ fontSize: 11.5 }} disabled={saving} onClick={() => setOpen(false)}>
          Cancel
        </button>
        {/* Clearing is the same PUT with an empty body, so it can never leave a
            row holding '' that the table would then mark as an order with a
            note on it. The red is the allow-listed destructive one (see
            brand.test.ts), deliberately NOT the brand red — deleting must not
            look like a brand button. */}
        {note?.note && (
          <button className="btn btn-ghost btn-sm" style={{ fontSize: 11.5, color: '#c0392b' }} disabled={saving}
            onClick={async () => {
              if (!confirm('Delete this note? It is not kept anywhere else.')) return;
              setSaving(true);
              const problem = await onSave('');
              setSaving(false);
              setErr(problem);
              if (!problem) setOpen(false);
            }}>
            Delete
          </button>
        )}
      </div>
    </div>
  );
}

function OrderDetail({ o, names, catalogUnits, onPrint, printing, notice, onSaveTracking, staffNote, notesMigration, onSaveNote }: {
  o: Order; names: Record<string, string>; catalogUnits: Record<string, Product['unit']>;
  onPrint: (orderId: string) => void; printing: string; notice: string;
  onSaveTracking: (orderId: string, tn: string, carrier: string) => Promise<void>;
  staffNote: StaffNote | undefined; notesMigration: boolean;
  onSaveNote: (note: string) => Promise<string>;
}) {
  const [copied, setCopied] = useState(false);
  /**
   * Re-send the "your order has been processed" email.
   *
   * 🔴 Here because a failed send could not be retried at all. Both send paths
   * treat email as best-effort — `sendEmail` returns false rather than throwing,
   * so the mail provider refusing never fails a label purchase — and the order
   * is left `fulfilled` either way. The orders PATCH then will not re-send,
   * because it gates on the TRANSITION to fulfilled and that already happened.
   * So the customer simply never got it, permanently, and the only trace was an
   * `error_log` row nobody was looking at. Reported 2026-09-16: about four
   * customers in one day.
   */
  const a = o.address || {};
  const addressLines = [
    o.name,
    a.street,
    // Its own line, not appended to the street. This block is copied straight
    // into a carrier form, and every one of them has a separate line 2 —
    // pasting "123 Main Street Apt 4" into line 1 is how an address gets
    // rejected or silently truncated.
    a.unit,
    [a.city, a.province].filter(Boolean).join(', '),
    a.postal,
    a.country || 'Canada',
    // Part of the copied block, not a separate line to remember: every carrier
    // form asks for a recipient phone, and the point of the copy button is that
    // the whole label can be pasted in one go.
    a.phone ? formatPhone(a.phone) : '',
  ].filter(Boolean) as string[];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(addressLines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch { /* clipboard blocked — the text is on screen to copy by hand */ }
  };

  const items = Array.isArray(o.items) ? o.items : [];

  return (
    <div style={{
      borderTop: '1px solid var(--line-2)', background: 'var(--paper-2)',
      padding: '16px 20px 18px',
      display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)', gap: 28,
    }}>
      {/* Items */}
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 11, fontFamily: 'var(--mono)', letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--ink-3)', marginBottom: 10 }}>
          Items ordered
        </div>
        {items.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--ink-3)' }}>No line items recorded on this order.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {items.map((it, i) => {
              const pack = it.pack ?? 1;
              const units = it.qty * pack;
              const unit = catalogUnits[it.id];
              return (
                <div key={`${it.id}::${pack}::${i}`} style={{ display: 'flex', alignItems: 'baseline', gap: 10, fontSize: 13 }}>
                  <span className="mono" style={{ fontWeight: 700, color: 'var(--forest)', flexShrink: 0 }}>{it.qty}×</span>
                  <span style={{ fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {/* Falls back to the raw id: a product deleted since the order
                        was placed still has to be identifiable to pick it. */}
                    {names[it.id] || it.id}
                  </span>
                  {/* 🔴 `packTierLabel`, not the raw number. This printed
                      `${pack}-pack · ${units} units` for everything, so a 1 g
                      powder (pack 10, because quantities are stored in tenths
                      of a gram) read "10-pack · 10 units" — which on the screen
                      used to PACK THE PARCEL reads as ten grams, ten times what
                      was bought. Reported 2026-09-14. A powder says "1 g"; a
                      tablet keeps its pack count and the unit total beside it,
                      which is the number the picker actually counts out. */}
                  <span style={{ fontSize: 12, color: 'var(--ink-3)', flexShrink: 0 }}>
                    {unit
                      ? packTierLabel(pack, unit)
                      : pack > 1 ? `${pack}-pack · ${units} units` : '1 unit'}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* 🔴 THE MONEY. This block did not exist, and its absence is why a
            discount code applying to the wrong products went unnoticed for
            weeks: the panel listed quantities and no prices, no code and no
            total, so the only way to see what a customer was actually charged
            was to read it off their own screenshot. Owner, 2026-09-17: "this
            took me a bit to catch this because dollar amounts and discounts
            don't show in the backend".

            Read straight off the stored columns — the figures the customer was
            charged — never recomputed here. A second implementation of the
            pricing would eventually disagree with `priceOrder`, and then this
            screen would be confidently wrong instead of merely silent. */}
        <div style={{ marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--line-2)', fontSize: 13 }}>
          <MoneyRow label="Subtotal" value={o.subtotal} />
          {Number(o.discount_amount) > 0 && (
            <MoneyRow
              label={o.discount_code ? `Discount · ${o.discount_code}` : 'Discount'}
              value={-Number(o.discount_amount)}
              tone="var(--forest-deep)"
            />
          )}
          {Number(o.points_discount) > 0 && (
            <MoneyRow
              label={`Points${o.points_redeemed ? ` · ${o.points_redeemed} redeemed` : ''}`}
              value={-Number(o.points_discount)}
              tone="var(--forest-deep)"
            />
          )}
          <MoneyRow label={o.shipping_method ? `Shipping · ${o.shipping_method}` : 'Shipping'} value={o.shipping} />
          <MoneyRow label="Tax" value={o.tax} />
          <MoneyRow label="Total" value={o.total} strong />
        </div>
        {o.shipping_method && (
          <div style={{ marginTop: 12, fontSize: 12, color: 'var(--ink-3)' }}>
            Chose <strong style={{ color: 'var(--ink-2)' }}>{o.shipping_method}</strong> at checkout
          </div>
        )}

        {/* SHIPMENT — what actually went out.
            Nothing here was on screen before: once an order was fulfilled the
            expanded row still showed only what the customer CHOSE, so the
            carrier that shipped, the tracking number and whether it had been
            substituted were all only visible by opening Shippo. The tracking
            number was in the row's actions column, truncated to ten characters
            and unlinked.
            `carrier` is what shipped; `shipping_method` is what was sold. The
            gap between them is the whole point of showing both. */}
        {/* 🔴 The `(tracking_number || carrier)` half of this condition was
            removed. A fulfilled order with NEITHER is exactly the state that
            needs a screen — marked shipped by hand with the box empty — and it
            was the one state that rendered no shipment block at all, so there
            was nothing to attach "add tracking" to. */}
        {o.fulfillment_status === 'fulfilled' && (
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--line-2)' }}>
            <div style={{ fontSize: 11, fontFamily: 'var(--mono)', letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--ink-3)', marginBottom: 8 }}>
              Shipment
            </div>
            <div style={{ display: 'grid', gap: 6, fontSize: 12.5 }}>
              {o.carrier && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ color: 'var(--ink-3)', minWidth: 74 }}>Shipped by</span>
                  <strong style={{ color: 'var(--ink-2)' }}>{o.carrier}</strong>
                  {/* Only when it disagrees with what was sold. A substitution is
                      invisible otherwise, and it is the case worth catching: the
                      customer's shipped email names this carrier, not theirs. */}
                  {shippedDiffers(o) && (
                    <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--warn)', background: 'var(--warn-bg)', borderRadius: 4, padding: '1px 6px' }}>
                      NOT WHAT THEY PAID FOR
                    </span>
                  )}
                </div>
              )}
              {o.tracking_number && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'baseline' }}>
                  <span style={{ color: 'var(--ink-3)', minWidth: 74 }}>Tracking</span>
                  {/* The full number, selectable, and linked to the carrier's own
                      page rather than shown as dead text. */}
                  <a
                    href={trackingUrl(o.carrier, o.tracking_number)}
                    target="_blank"
                    rel="noreferrer noopener"
                    style={{ fontFamily: 'var(--mono)', color: 'var(--forest)', wordBreak: 'break-all' }}
                  >
                    {o.tracking_number}
                  </a>
                  <button
                    className="btn btn-ghost btn-sm"
                    style={{ fontSize: 11, padding: '3px 9px' }}
                    onClick={() => { void navigator.clipboard?.writeText(o.tracking_number!); }}
                  >
                    Copy
                  </button>
                </div>
              )}
              {/* 🔴 The tracking editor, and the amber line when there is no
                  number. The customer has already been emailed "your tracking
                  number will follow shortly" — that sentence is in
                  `shippedEmail.ts` — so an order sitting here with nothing is a
                  promise outstanding, not merely an empty field. */}
              {!o.tracking_number && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'baseline' }}>
                  <span style={{ color: 'var(--ink-3)', minWidth: 74 }}>Tracking</span>
                  <span style={{ color: 'var(--warn)', fontWeight: 600 }}>
                    None — the customer was told one would follow
                  </span>
                </div>
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <span style={{ minWidth: 74 }} />
                <TrackingEditor o={o} onSave={(tn, c) => onSaveTracking(o.id, tn, c)} />
              </div>
              {o.shipping != null && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ color: 'var(--ink-3)', minWidth: 74 }}>Customer paid</span>
                  <span>${Number(o.shipping).toFixed(2)} for shipping</span>
                </div>
              )}
              {/* The label itself. Saved on purchase since
                  2026_08_order_label_url.sql; before that the URL was returned by
                  buyLabel and thrown away, so re-printing meant signing in to the
                  carrier account — which is Kyle's, not the owner's — and finding
                  the shipment by tracking number. Older orders have no URL to
                  offer, so they still get told where the file is rather than a
                  dead button. */}
              {o.label_url ? (
                <div style={{ marginTop: 4, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  {/* 🔴 Print goes through OUR origin; the link goes straight to
                      the carrier. Both are kept, and they are not redundant:
                      the link is the one that still works if the print path is
                      refused by the browser, and it is the only way to save the
                      file rather than print it. */}
                  <button
                    className="btn btn-ghost btn-sm"
                    style={{ fontSize: 11.5, padding: '4px 12px' }}
                    onClick={() => onPrint(o.id)}
                    disabled={printing === o.id}
                  >
                    {printing === o.id ? 'Opening…' : '🖨 Print label'}
                  </button>
                  <a
                    href={o.label_url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="btn btn-ghost btn-sm"
                    style={{ fontSize: 11.5, padding: '4px 12px', textDecoration: 'none' }}
                  >
                    ⬇ Label PDF
                  </a>
                  {notice && printing !== o.id && <span style={{ fontSize: 11.5, color: 'var(--warn)' }}>{notice}</span>}
                </div>
              ) : (
                <div style={{ fontSize: 11.5, color: 'var(--ink-4)', marginTop: 2 }}>
                  No label saved for this order — if one was bought, the PDF is in
                  your Shippo account under this tracking number.
                </div>
              )}
              {/* Where the parcel actually is. Until this existed the panel knew
                  only that the order had been dispatched, so a returned or
                  failed delivery sat here unnoticed indefinitely. */}
              <DeliveryStatus order={o} />
              {/* Beside the shipment rather than in Actions: "did the customer
                  hear about this?" is information about the order, not
                  something you do to it — the same reasoning that moved the
                  tracking number out of the actions cell. */}
              <OrderEmails order={o} />
            </div>
          </div>
        )}
      </div>

      {/* Ship to */}
      <div style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <span style={{ fontSize: 11, fontFamily: 'var(--mono)', letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--ink-3)' }}>
            Ship to
          </span>
          {/* 🔴 PO BOX — Canada Post is the only carrier this store sells that
              delivers to one, so this is a constraint on the label, not a note
              about the address. `getRates()` already refuses to offer the other
              two for it, but the Ship modal RE-QUOTES at fulfilment time and a
              hand-entered tracking number bypasses the quote entirely, so the
              person packing the parcel has to be able to see it.
              ⚠️ DERIVED from the address, never a stored column: a flag written
              at order time would be a second copy of one fact, and the two
              would disagree the moment the rule is refined. */}
          {isPoBox(a.street, a.unit) && (
            <span className="mono" style={{ fontSize: 10, letterSpacing: '.06em', fontWeight: 700, color: 'var(--warn)', background: 'var(--warn-bg)', border: '1px solid rgba(180,83,9,.25)', borderRadius: 'var(--r-sm)', padding: '2px 6px' }}
              title={`A PO box — only ${PO_BOX_CARRIERS.join(', ')} delivers to one. Purolator and UPS cannot.`}>
              PO BOX · {PO_BOX_CARRIERS.join('/')} ONLY
            </span>
          )}
          {/* Gated on the street, not on addressLines having entries: name and
              country are always present, so the looser check offered Copy on an
              order with no address at all and would have put "<name>\nCanada" on
              the clipboard. */}
          {a.street && (
            <button className="btn btn-ghost btn-sm" style={{ fontSize: 11, padding: '3px 9px' }} onClick={copy}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          )}
        </div>
        {a.street ? (
          <address style={{ fontStyle: 'normal', fontSize: 13, lineHeight: 1.55 }}>
            {addressLines.map((l, i) => (
              <div key={i} style={{ fontWeight: i === 0 ? 600 : 400, overflow: 'hidden', textOverflow: 'ellipsis' }}>{l}</div>
            ))}
          </address>
        ) : (
          <div style={{ fontSize: 13, color: 'var(--ink-3)' }}>No address on this order.</div>
        )}
        <div style={{ marginTop: 10, fontSize: 12.5, color: 'var(--ink-3)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          <a href={`mailto:${o.email}`} style={{ color: 'var(--forest)' }}>{o.email}</a>
        </div>
        {/* Where it was placed from. Quiet by design — this is operational
            metadata, not something to read on every order — but it has to be
            ON SCREEN somewhere, because a value that is only ever written is
            the `inquiries` table again: captured for months, read by nothing,
            and discovered to be useless at the moment it was needed.
            Selectable rather than a button: the next step is pasting it into
            Vercel's firewall, and `user-select: all` makes that one click
            without adding a control to a row that already has several. */}
        {o.client_ip && (
          <div className="mono" style={{ marginTop: 4, fontSize: 11.5, color: 'var(--ink-4)' }}>
            <span style={{ letterSpacing: '.05em' }}>IP </span>
            <span style={{ userSelect: 'all', color: 'var(--ink-3)' }}>{o.client_ip}</span>
          </div>
        )}
        {/* 🔴 The customer's own note, and it is styled to be NOTICED. It is the
            one thing on this screen the customer wrote themselves, and it is
            usually a packing instruction — so it gets a tinted block rather
            than another quiet line under the address, which is where it would
            be scrolled past.
            `pre-wrap` because someone writing three instructions puts them on
            three lines, and collapsing that into a paragraph loses the list.
            It is NOT in the copy-to-clipboard address block above: that block
            is pasted into carrier forms, and a note that never reaches the
            courier has no business travelling with the address. */}
        {o.notes && (
          <div style={{ marginTop: 12, padding: '10px 12px', background: 'var(--warn-bg)', border: '1px solid rgba(180,83,9,.18)', borderRadius: 'var(--r-sm)' }}>
            <div className="mono" style={{ fontSize: 10.5, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--warn)', fontWeight: 700, marginBottom: 4 }}>
              Customer note
            </div>
            <div style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{o.notes}</div>
          </div>
        )}
        {/* 🔴 The STAFF note, directly below the customer's own and styled to be
            unmistakably a different thing: dashed border, sage rather than the
            customer note's amber, and a label that says who cannot see it. The
            two sitting inches apart is exactly why the distinction has to be
            visible rather than remembered — one of them is printed in the
            customer's confirmation email and one of them must never be.
            Always rendered, unlike `o.notes`: an empty box is the affordance,
            and there is nowhere else in the panel to discover this exists. */}
        <StaffNoteEditor note={staffNote} migrationPending={notesMigration} onSave={onSaveNote} />
      </div>
    </div>
  );
}

interface Inquiry {
  id: string;
  type: string;
  name: string | null;
  email: string;
  subject: string | null;
  message: string;
  read: boolean;
  created_at: string;
}

// Wholesale quotes, partner applications and contact-form messages — the
// `inquiries` table, which was written by /api/contact and read by nothing.
// Every one of those submissions depended on a notification email reaching
// someone; the rows have been accumulating here unseen the whole time.
//
// It lives under the Messages tab rather than as a fifteenth sidebar item for
// two reasons: these are customer messages arriving through a form instead of
// the chat widget, and the sidebar's vertical budget is already spent (see the
// admin nav note in CLAUDE.md — a fifteenth row pushes Users below the fold at
// 800px tall).
//
// The list is owned by MessagesTab above, not fetched here, so its unread count
// keeps feeding the sidebar badge while you're reading the chat thread.
function InquiriesSection({ rows, loading, error, capped, limit, onReload }: {
  rows: Inquiry[];
  loading: boolean;
  error: string;
  capped: boolean;
  limit: number;
  onReload: () => void;
}) {
  const [type, setType] = useState('all');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'new' | 'old'>('new');
  const [busy, setBusy] = useState('');

  const TYPES: { id: string; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'wholesale', label: 'Wholesale' },
    { id: 'partner', label: 'Partner' },
    { id: 'contact', label: 'Contact' },
  ];

  // A type the table's CHECK doesn't know about can't be inserted, so anything
  // here is one of the three — but the chips are driven off the data anyway, so
  // adding a fourth form doesn't need a change here to stay visible.
  const counts: Record<string, number> = {};
  for (const r of rows) counts[r.type] = (counts[r.type] || 0) + 1;

  const patch = async (id: string, read: boolean) => {
    setBusy(id);
    // Optimistic, then reload: the sidebar badge is computed from the parent's
    // copy of these rows, so it has to hear about the change.
    try {
      await aFetch('/api/admin/inquiries', { method: 'PATCH', body: JSON.stringify({ id, read }) });
    } catch {}
    setBusy('');
    onReload();
  };

  const remove = async (r: Inquiry) => {
    if (!confirm(`Delete this ${r.type} inquiry from ${r.name || r.email}? This cannot be undone.`)) return;
    setBusy(r.id);
    try {
      await aFetch(`/api/admin/inquiries?id=${encodeURIComponent(r.id)}`, { method: 'DELETE' });
    } catch {}
    setBusy('');
    onReload();
  };

  const q = search.trim().toLowerCase();
  const visible = rows
    .filter(r => type === 'all' || r.type === type)
    .filter(r => !unreadOnly || !r.read)
    .filter(r => !q || [r.name, r.email, r.subject, r.message].filter(Boolean).some(v => v!.toLowerCase().includes(q)))
    .sort((a, b) => sort === 'old'
      ? +new Date(a.created_at) - +new Date(b.created_at)
      : +new Date(b.created_at) - +new Date(a.created_at));


  const unread = rows.filter(r => !r.read).length;
  const when = (t: string) => new Date(t).toLocaleString('en-CA', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

  // The stripe marks UNREAD, not type — same convention as the Reviews list,
  // where it marks pending. Colouring it by type meant wholesale got a 3px bar
  // in `--forest`, which on this site is the brand red, so every bulk enquiry
  // looked like an error state. Type is already carried by the chip on the row,
  // which is legible at a glance and doesn't need a second encoding.

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 16, gap: 12, flexWrap: 'wrap' }}>
        {/* No heading: the segment button above is already labelled "Form
            inquiries", and repeating it directly underneath said the same thing
            twice in the same two words. */}
        <p style={{ fontSize: 12.5, color: 'var(--ink-3)', margin: 0, maxWidth: 460 }}>
          Sent from the Wholesale, Partner and Contact pages. Press Reply to answer from your mailbox — it opens a draft addressed to them, with their message quoted.
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search name, email, message…"
            style={{ ...FBAR_SELECT, cursor: 'text', minWidth: 200 }}
          />
          <select value={sort} onChange={e => setSort(e.target.value as typeof sort)} style={FBAR_SELECT}>
            <option value="new">Newest first</option>
            <option value="old">Oldest first</option>
          </select>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        {TYPES.map(t => {
          const n = t.id === 'all' ? rows.length : (counts[t.id] || 0);
          // 'all' always shows; a type with nothing in it would be a chip that
          // filters to an empty list.
          if (t.id !== 'all' && n === 0) return null;
          return (
            <button key={t.id} onClick={() => setType(t.id)} style={fbarChip(type === t.id)}>
              {t.label} ({n})
            </button>
          );
        })}
        {unread > 0 && (
          <button onClick={() => setUnreadOnly(v => !v)} style={fbarChip(unreadOnly)}>
            Unread ({unread})
          </button>
        )}
      </div>

      {/* Not an empty list: says so, because an inquiry list that silently reads
          as "nobody has written in" is the exact failure this section fixes. */}
      {error && (
        <div className="card" style={{ padding: '14px 16px', marginBottom: 14, background: 'var(--warn-bg)', color: 'var(--warn)', fontSize: 13.5 }}>
          {error}
        </div>
      )}

      {capped && (
        <p style={{ fontSize: 12.5, color: 'var(--ink-3)', margin: '0 0 12px' }}>
          Showing the most recent {limit}. Older inquiries are still in the database.
        </p>
      )}

      {loading && rows.length === 0 ? (
        <p style={{ color: 'var(--ink-3)', fontSize: 14 }}>Loading…</p>
      ) : visible.length === 0 ? (
        <div className="card" style={{ padding: 36, textAlign: 'center', color: 'var(--ink-3)', fontSize: 14 }}>
          {error
            ? 'Nothing to show while the list is unavailable.'
            : rows.length === 0
              ? 'No inquiries yet. Submissions from /wholesale, /partner and /contact appear here.'
              : <>
                  No inquiries match the current filters.
                  <button className="btn btn-ghost btn-sm" style={{ marginLeft: 10, fontSize: 13 }}
                    onClick={() => { setType('all'); setUnreadOnly(false); setSearch(''); }}>Clear filters</button>
                </>}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {visible.map(r => (
            <div key={r.id} className="card" style={{
              padding: '16px 18px',
              borderLeft: `3px solid ${r.read ? 'var(--line)' : 'var(--warn)'}`,
              background: r.read ? 'var(--card)' : 'var(--paper-2)',
            }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
                {/* minWidth: 0 so the long strings below can actually shrink —
                    without it a flex child refuses to go under its content width
                    and pushes the buttons off the card on a phone. */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                    <span className="mono" style={{
                      fontSize: 10.5, letterSpacing: '.06em', textTransform: 'uppercase',
                      padding: '2px 7px', borderRadius: 4,
                      background: 'var(--sage-tint)', color: 'var(--forest-deep)',
                    }}>{r.type}</span>
                    {!r.read && (
                      <span style={{
                        fontSize: 10.5, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase',
                        padding: '2px 7px', borderRadius: 4, background: 'var(--warn-bg)', color: 'var(--warn)',
                      }}>New</span>
                    )}
                    <span style={{ fontWeight: 600, fontSize: 14 }}>{r.name || 'No name given'}</span>
                    <span style={{ fontSize: 11.5, color: 'var(--ink-4)' }}>{when(r.created_at)}</span>
                  </div>
                  {r.subject && (
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-2)', marginBottom: 6, overflowWrap: 'anywhere' }}>
                      {r.subject}
                    </div>
                  )}
                  {/* pre-wrap: the wholesale form posts a multi-line body
                      (phone, volume, then the message). Collapsed to one line it
                      reads as a run-on sentence with a phone number in it. */}
                  <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--ink-2)', margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                    {r.message}
                  </p>
                  <div style={{ marginTop: 8, fontSize: 12.5, overflowWrap: 'anywhere', color: 'var(--ink-3)' }}>
                    {r.email}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 }}>
                  {/* Reply is THE action on an inquiry, so it is the one red
                      button. Opening a reply also marks it read — the draft is
                      open, so it is being dealt with, and leaving it "New"
                      keeps the Messages badge counting something answered. */}
                  {(() => {
                    const mailto = mailtoReplyHref(r);
                    const gmail = gmailReplyHref(r);
                    const markRead = () => { if (!r.read) void patch(r.id, true); };
                    if (!mailto || !gmail) {
                      return <span style={{ fontSize: 11.5, color: 'var(--warn)', maxWidth: 140 }}>This address can&apos;t be replied to from here — copy it above.</span>;
                    }
                    return (
                      <>
                        <a className="btn btn-primary btn-sm" style={{ fontSize: 12 }} href={mailto} onClick={markRead}>
                          ✉ Reply by email
                        </a>
                        <a className="btn btn-ghost btn-sm" style={{ fontSize: 12 }} href={gmail} target="_blank" rel="noopener noreferrer" onClick={markRead}
                          title="Opens a reply in Gmail in a new tab — use this if Reply by email does nothing on this computer">
                          Reply in Gmail ↗
                        </a>
                      </>
                    );
                  })()}
                  <button className="btn btn-sm btn-ghost" style={{ fontSize: 12 }}
                    disabled={busy === r.id}
                    onClick={() => patch(r.id, !r.read)}>
                    {r.read ? 'Mark unread' : 'Mark read'}
                  </button>
                  <button className="btn btn-sm btn-ghost" style={{ fontSize: 12, color: '#c0392b', borderColor: '#fce8e8' }}
                    disabled={busy === r.id}
                    onClick={() => remove(r)}>
                    Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Owns the Messages tab's two views: the live chat widget's conversations, and
// the form inquiries.
//
// Neither count here is what keeps the sidebar badge alive — the panel polls
// both independently from whatever tab is open (see the badge effect in
// AdminPage). These callbacks exist so that reading a chat or marking an
// inquiry read clears the badge immediately instead of on the next poll.
function MessagesTab({ onChatUnread, onInqUnread }: {
  onChatUnread: (n: number) => void;
  onInqUnread: (n: number) => void;
}) {
  const [view, setView] = useState<'chat' | 'inquiries'>('chat');
  const [chatUnread, setChatUnread] = useState(0);
  const [rows, setRows] = useState<Inquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [capped, setCapped] = useState(false);
  const [limit, setLimit] = useState(0);

  const load = useCallback(async () => {
    try {
      const res = await aFetch('/api/admin/inquiries');
      const d = await res.json().catch(() => ({}));
      if (Array.isArray(d.inquiries) && !d.error) {
        setRows(d.inquiries);
        setCapped(!!d.capped);
        setLimit(Number(d.limit) || 0);
        setError('');
        // Reported from here rather than from an effect on `rows`: the badge is
        // being told what this response said, which is a fact about the fetch,
        // not a value to re-derive on every render. It also means a failed load
        // leaves the panel's own polled count alone instead of zeroing it.
        onInqUnread(d.inquiries.filter((r: Inquiry) => !r.read).length);
      } else {
        setError(res.status === 401
          ? permDeniedMessage('Messages', 'inquiries')
          : (typeof d.error === 'string' ? d.error : `Could not load inquiries (HTTP ${res.status}).`));
      }
    } catch {
      setError('Could not reach the server. Inquiries may be waiting — this list is not empty, it is unavailable.');
    }
    setLoading(false);
  }, [onInqUnread]);

  // 30s rather than the chat list's 8s: a form submission is answered in hours,
  // not seconds, and this polls whichever view is open.
  useEffect(() => { load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, [load]);

  // Kept locally for the segment badge and passed straight up in the same call,
  // so the sidebar clears the moment a conversation is read.
  const takeChatUnread = useCallback((n: number) => { setChatUnread(n); onChatUnread(n); }, [onChatUnread]);

  const inqUnread = rows.filter(r => !r.read).length;

  const segment = (id: 'chat' | 'inquiries', label: string, badge: number) => (
    <button key={id} onClick={() => setView(id)} style={{
      ...fbarChip(view === id),
      display: 'inline-flex', alignItems: 'center', gap: 7,
    }}>
      {label}
      {badge > 0 && (
        <span style={{
          background: view === id ? 'rgba(255,255,255,.24)' : 'var(--forest)',
          color: '#fff', borderRadius: 99, fontSize: 10, padding: '1px 6px', fontWeight: 700,
        }}>{badge}</span>
      )}
    </button>
  );

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
        {segment('chat', 'Live chat', chatUnread)}
        {segment('inquiries', 'Form inquiries', inqUnread)}
      </div>

      {/* Both are mounted-on-demand rather than hidden with CSS: the chat view
          polls two endpoints every few seconds, and leaving that running behind
          an invisible panel is a request every 3s for a screen nobody is
          looking at. */}
      {view === 'chat'
        ? <MessagesSection onUnread={takeChatUnread} />
        : <InquiriesSection rows={rows} loading={loading} error={error} capped={capped} limit={limit} onReload={load} />}
    </div>
  );
}

function OrdersSection({ onPendingCount }: { onPendingCount?: (n: number) => void }) {
  const [orders, setOrders] = useState<Order[]>([]);
  // Is the loyalty programme running? Comes back with the orders payload (see
  // /api/orders GET). Starts false so the cancel dialog never claims points are
  // reversed before the answer has arrived.
  const [loyaltyOn, setLoyaltyOn] = useState(false);
  // 🔴 The DATABASE'S own count of orders, not `orders.length`. Those two were
  // the same expression until the shop passed a thousand orders and PostgREST
  // silently capped the read — at which point the card read "Total orders
  // 1000" for a table holding more, and the owner reported the backend as
  // maxing out. `truncated` says the rows on screen are knowingly incomplete.
  const [totalOrders, setTotalOrders] = useState<number | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updating, setUpdating] = useState<string | null>(null);
  const [fulfillModal, setFulfillModal] = useState<string | null>(null);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const [exportScope, setExportScope] = useState<ExportScopeId>('screen');
  // Bulk selection, by order id. Held across filter changes on purpose — see
  // toggleAllShown.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState('');
  // Deleting has its own flag rather than borrowing bulkBusy, whose label reads
  // "Updating N / M" — a permanent delete announcing itself as an update is the
  // one place in this panel where the wrong word could stop somebody cancelling
  // it in time.
  const [deleting, setDeleting] = useState(false);
  const [exportFrom, setExportFrom] = useState('');
  const [exportTo, setExportTo] = useState('');

  // Escape has to be a document listener: focus stays on the Export button that
  // opened the dialog, so a keydown handler on the overlay div would never fire.
  useEffect(() => {
    if (!exportOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setExportOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [exportOpen]);
  const [trackingNum, setTrackingNum] = useState('');
  const [carrier, setCarrier] = useState('Canada Post');
  const [shipRates, setShipRates] = useState<{ provider: 'shippo' | 'clickship'; id: string; carrier: string; service: string; amount: number; currency: string; days: number | null }[]>([]);
  const [ratesLoading, setRatesLoading] = useState(false);
  const [ratesError, setRatesError] = useState('');
  const [ratesLoaded, setRatesLoaded] = useState(false);
  const [buyingRate, setBuyingRate] = useState<string | null>(null);
  // The one-click path, which spans a quote AND a purchase — so it can't be
  // tracked by `buyingRate`, which only exists once a rate is in hand.
  const [buyingChosen, setBuyingChosen] = useState(false);
  const [buyError, setBuyError] = useState('');
  // Which order's label is being fetched for printing, and the one line that
  // reports anything the print path could not do.
  const [printing, setPrinting] = useState('');
  const [notice, setNotice] = useState('');
  /**
   * Open the print dialog automatically after buying a label (client,
   * 2026-09-13: "have it sent to the printer automatically when you hit buy
   * label... that would be sweet").
   *
   * ⚠️ Read in an EFFECT, not in the state initialiser. `localStorage` does not
   * exist during the server render, and reading it in the initialiser is the
   * hydration mismatch `blogView.ts` records. Default `true`, because the client
   * asked for it — an absent preference means yes.
   */
  const [autoPrint, setAutoPrintState] = useState(true);
  useEffect(() => { setAutoPrintState(autoPrintEnabled()); }, []);
  // The customer already picked and paid for a service, so the alternatives
  // start collapsed — a menu of four Buy buttons invites shipping something
  // other than what was sold.
  const [showAllRates, setShowAllRates] = useState(false);
  // Manual carrier + tracking. Hidden while a label can actually be bought, so
  // the modal shows ONE primary action instead of two red buttons competing.
  const [manualOpen, setManualOpen] = useState(false);
  // Reported up by `AddressEditor` so the Enter shortcut can keep out of the
  // way while a delivery address is being corrected. See `shipModalEnter.ts`.
  const [addressEditing, setAddressEditing] = useState(false);
  // The modal's own card, focused when it opens. Without that the operator's
  // Ship click leaves the Ship BUTTON focused in Chrome and Firefox, and
  // `focusConsumesEnter` then suppresses the shortcut on exactly the browsers
  // it is used in — the feature doing nothing, with nothing to say why.
  const fulfillCardRef = useRef<HTMLDivElement | null>(null);
  const [query, setQuery] = useState('');
  // Which orders have their detail panel open. A set, not a single id: filling a
  // batch means having several open side by side, and closing the one you were
  // reading just to look at the next is the wrong trade.
  const [openOrders, setOpenOrders] = useState<Set<string>>(new Set());
  const toggleOrder = (id: string) => setOpenOrders(prev => {
    // New Set every time — mutating in place keeps the same reference and React
    // would not re-render.
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  // id -> product name. From the ADMIN catalogue, not /api/products, because that
  // one hides inactive products and a discontinued item still has to be named on
  // the order that bought it.
  const [names, setNames] = useState<Record<string, string>>({});
  // How each product's quantities are labelled, so a powder's line reads "1 g"
  // rather than "10-pack · 10 units". Fetched alongside the names from the same
  // response — a second request for one field on the same rows.
  const [catalogUnits, setCatalogUnits] = useState<Record<string, Product['unit']>>({});
  const [filter, setFilter] = useState<'all' | 'pending' | 'paid' | 'unfulfilled' | 'fulfilled' | 'delivered' | 'problem'>('all');
  const [osort, setOsort] = useState<'new' | 'old' | 'high' | 'low'>('new');
  /**
   * Private staff notes, keyed by order id (`order_notes`, see
   * `2026_09_order_staff_notes.sql`).
   *
   * 🔴 A SEPARATE table and a separate request, not a column on the order.
   * `orders_select_own` gives a signed-in customer their whole row, and
   * `/account` reads it with `select('*')` from the browser — so a note stored
   * there would reach the person it is about.
   *
   * Loaded for every order rather than per expanded row, because the point of
   * writing a note is finding it again: the table marks WHICH orders carry one.
   */
  const [staffNotes, setStaffNotes] = useState<Record<string, StaffNote>>({});
  // True when `order_notes` does not exist yet. Every migration here is applied
  // by hand, and a note box that silently refuses to save is reported as the
  // admin being broken — so the editor says which SQL to run instead.
  const [notesMigration, setNotesMigration] = useState(false);

  // Names are cosmetic, so this never blocks or fails the orders list — an
  // unresolved id still renders, just as the id.
  useEffect(() => {
    aFetch('/api/admin/products')
      .then(r => r.json())
      .then(d => {
        if (!Array.isArray(d.products)) return;
        setNames(Object.fromEntries(d.products.map((p: DbProduct) => [p.id, p.name])));
        // `cleanUnit`, not the raw value: a malformed row would otherwise
        // divide by zero and print "Infinity g" on the packing screen.
        setCatalogUnits(Object.fromEntries(
          d.products.map((p: DbProduct) => [p.id, cleanUnit(p.unit)]),
        ));
      })
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const res = await aFetch('/api/orders'); const d = await res.json();
      if (d.orders) {
        setOrders(d.orders);
        // `?? null` rather than `|| d.orders.length`: a deployment that does
        // not send a total yet should fall back to counting rows, but a real
        // total of 0 must not be mistaken for a missing one.
        setTotalOrders(typeof d.total === 'number' ? d.total : null);
        setTruncated(!!d.truncated);
        // Served alongside the orders so the cancel dialog can tell the truth
        // about points without needing the `loyalty` permission. Defaults to
        // false, which is the safe reading: it omits a line rather than
        // promising a consequence that cannot happen.
        setLoyaltyOn(!!d.loyaltyEnabled);
        onPendingCount?.(d.orders.filter((o: Order) => o.payment_status === 'pending').length);
      } else setError('Could not load orders.');
    } catch { setError('Network error.'); }
    // Its own request, and deliberately NOT allowed to fail the orders list: a
    // note is an aid, and losing the whole Orders tab because a private memo
    // could not be read is the wrong trade. A failed read leaves the notes
    // empty, which the route makes safe by answering 500 rather than {} — so
    // "no note here" can only come from there genuinely being none.
    try {
      const nres = await aFetch('/api/admin/order-notes');
      const nd = await nres.json().catch(() => ({}));
      if (nres.ok) { setStaffNotes(nd.notes || {}); setNotesMigration(!!nd.needsMigration); }
    } catch { /* leave whatever was already on screen */ }
    setLoading(false);
  }, [onPendingCount]);

  useEffect(() => { load(); }, [load]);

  const patch = async (id: string, body: object) => {
    setUpdating(id);
    const res = await aFetch('/api/orders', { method: 'PATCH', body: JSON.stringify({ id, ...body }) });
    const out = await res.json().catch(() => ({}));
    await load();
    setUpdating(null);
    return out as { labelRefund?: { state: string; message?: string } | null };
  };

  /**
   * Save (or clear) one order's private note.
   *
   * ⚠️ **`res.ok` is checked.** `aFetch` does not throw on a 4xx — the rule this
   * panel keeps relearning — so an expired session would otherwise leave the
   * typed note sitting on screen looking saved, and the owner would close the
   * row believing it was written down.
   *
   * ⚠️ It updates state from the SAVED ROW rather than from what was typed, so
   * "edited by · just now" can only describe something the database actually
   * holds. On a clear it deletes the key, because two spellings of "no note" is
   * how the marker on the table starts pointing at empty ones.
   */
  const saveNote = async (orderId: string, note: string): Promise<string> => {
    const res = await aFetch('/api/admin/order-notes', {
      method: 'PUT', body: JSON.stringify({ orderId, note }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return d.error || 'Could not save that note.';
    if (d.needsMigration) {
      setNotesMigration(true);
      return 'Not saved — run supabase/migrations/2026_09_order_staff_notes.sql first.';
    }
    setNotesMigration(false);
    setStaffNotes(prev => {
      const next = { ...prev };
      if (d.note) next[orderId] = d.note as StaffNote; else delete next[orderId];
      return next;
    });
    return '';
  };

  // Cancelling is irreversible in the ways that matter — points are clawed back
  // and a label refund can't be un-requested — so it confirms, and the wording
  // names the specific consequences for THIS order rather than a generic warning.
  const cancelOrder = async (o: Order) => {
    const effects = ['Stock goes back on the shelf'];
    // Only while the programme is actually running. With `loyalty_enabled` at 0
    // nothing was awarded on this order, so nothing is reversed, and listing a
    // consequence that cannot happen teaches the reader to skim the ones that
    // can — which here includes an irreversible label refund.
    if (o.payment_status === 'paid' && loyaltyOn) effects.push('Loyalty points earned on it are reversed');
    if (o.fulfillment_status === 'fulfilled') effects.push('A refund is requested for the shipping label');
    const money = o.payment_status === 'paid'
      ? `\n\nThis order is marked PAID. Cancelling does NOT move any money — if the customer actually paid, refund them separately in Square or by e-Transfer.`
      : '';
    if (!confirm(`Cancel order ${o.order_number}?\n\n· ${effects.join('\n· ')}${money}`)) return;

    const out = await patch(o.id, { fulfillment_status: 'cancelled' });
    const r = out?.labelRefund;
    if (r?.state === 'error') {
      alert(`Order cancelled, but the shipping label refund failed:\n\n${r.message || 'unknown error'}\n\nRefund it by hand in the Shippo dashboard — the postage is already paid.`);
    } else if (r?.state === 'queued') {
      alert('Order cancelled. The label refund is queued with Shippo — it can take a few days to appear.');
    }
  };

  /**
   * Delete cancelled orders for good.
   *
   * 🔴 The only action in this panel with no undo whatsoever — Cancel can be
   * re-paid, "Mark paid" has "Not paid", and this has nothing. So the confirm
   * lists what does and does not move, and is written to be *read*: every line
   * is a consequence that actually applies to these rows, because a dialog
   * padded with warnings that cannot happen is one people learn to dismiss.
   *
   * ⚠️ The filter is `canDeleteOrder`, the SAME rule the route re-applies to the
   * stored row. One copy, so the button and the server cannot disagree about
   * what is deletable — and the server is the one that decides, since a request
   * naming an order id is trivial to shape by hand.
   */
  const deleteOrders = async (list: Order[]) => {
    if (deleting) return;
    // ⚠️ `{ confirmShipping: true }` here so the list is everything the server
    // would accept once confirmed — the dialog below is what actually decides,
    // and filtering them out first would make the Delete button on a shipped
    // row silently do nothing.
    const ok = list.filter(o => canDeleteOrder(o, { confirmShipping: true }));
    if (!ok.length) return;
    const n = ok.length;
    const paid = ok.filter(o => o.payment_status === 'paid').length;
    const shipped = ok.filter(needsShippingConfirm);
    const lines = [
      n === 1
        ? `Permanently delete order ${ok[0].order_number}?`
        : `Permanently delete ${n} cancelled orders?`,
      '',
      'This CANNOT be undone. The order, the customer’s address and what they bought are gone for good.',
      '',
      '· Stock is not affected — cancelling already put it back on the shelf.',
      '· Loyalty balances are not affected.',
      '· Any discount code used on them is freed, so that customer can use it again.',
    ];
    // Named because it is the one consequence that shows up somewhere else
    // entirely, days later, as a number that no longer matches: Reports counts
    // every order marked paid, cancelled or not.
    if (paid) {
      lines.push('', `⚠ ${paid} of ${n === 1 ? 'these' : 'them'} ${paid === 1 ? 'is' : 'are'} marked PAID, so Reports will show that much less revenue afterwards.`);
    }
    // 🔴 The labelled rows are named ONE BY ONE, not counted. This is the half
    // of the dialog carrying the irreversible, money-adjacent consequence, and
    // "3 of these had labels" is not something the reader can check against the
    // rows in front of them — which is the whole test a confirm has to pass.
    // `labelRefundNote` also says what became of each refund, so the question
    // they actually have ("am I throwing postage away?") is answered here
    // rather than left to a guess that defaults to not pressing the button.
    if (shipped.length) {
      lines.push(
        '',
        shipped.length === 1
          ? 'This order had a shipping label bought for it:'
          : `${shipped.length} of these had a shipping label bought for them:`,
      );
      for (const o of shipped) lines.push(`· ${o.order_number}: ${labelRefundNote(o)}`);
      lines.push('', 'Deleting does not refund anything — the refund was already attempted when the order was cancelled. Your carrier account stays the record of what was spent.');
    }
    if (!confirm(lines.join('\n'))) return;

    setDeleting(true);
    // 🔴 Sent only when a labelled row is actually in this batch, so the flag
    // cannot become something every delete carries by default — at which point
    // it stops being an acknowledgement and the server-side check it feeds is
    // decorative.
    const res = await aFetch('/api/orders', {
      method: 'DELETE',
      body: JSON.stringify({ ids: ok.map(o => o.id), ...(shipped.length ? { confirmShipping: true } : {}) }),
    });
    // ⚠️ aFetch does NOT throw on a 4xx. Reading the body and reloading without
    // checking is how a delete that the server refused outright reports itself
    // as done — the shape this panel keeps getting wrong.
    const out = await res.json().catch(() => ({})) as { deleted?: number; error?: string; refused?: { id: string; message: string }[] };
    setDeleting(false);
    // Only the rows that really went leave the selection, and they are named by
    // the SERVER rather than assumed from the count — a refusal is not
    // necessarily the last row in the batch, and dropping the wrong ids would
    // silently deselect an order that is still sitting there.
    if (out.deleted) {
      const kept = new Set((out.refused || []).map(r => r.id));
      setSelected(prev => {
        const next = new Set(prev);
        for (const o of ok) if (!kept.has(o.id)) next.delete(o.id);
        return next;
      });
    }
    await load();
    if (!res.ok) { alert(out.error || 'Delete failed.'); return; }
    if (out.refused?.length) {
      alert(`${out.deleted} deleted. ${out.refused.length} kept:\n\n· ${out.refused.map(r => r.message).join('\n· ')}`);
    }
  };

  // The counterpart to "Mark paid", which had no undo: one misclick left an
  // order permanently paid, feeding phantom revenue into Reports.
  const unmarkPaid = async (o: Order) => {
    if (!confirm(`Set order ${o.order_number} back to pending?\n\nUse this if it was marked paid by mistake. Loyalty points awarded for it are reversed. It does not move any money.`)) return;
    await patch(o.id, { payment_status: 'pending' });
  };

  const openFulfill = (id: string) => {
    setFulfillModal(id); setTrackingNum(''); setCarrier('Canada Post');
    setShipRates([]); setRatesLoaded(false); setRatesError(''); setBuyError(''); setBuyingRate(null); setBuyingChosen(false); setShowAllRates(false); setManualOpen(false);
    // The AddressEditor remounts per order (it is keyed on the id), so its own
    // `open` starts false — but this copy is the parent's and would otherwise
    // carry a previous order's editor forward and suppress Enter for ever.
    setAddressEditing(false);
  };

  /**
   * Save a corrected delivery address, then THROW THE QUOTE AWAY.
   *
   * 🔴 Clearing the rates is not tidiness. A Shippo rate id is a token bound to
   * the shipment Shippo already rated, so buying one quoted before the edit
   * produces a label for the OLD address — postage paid, parcel routed exactly
   * where the correction was meant to stop it going, and nothing failing
   * anywhere. The price on screen would be stale for ClickShip too, which
   * re-sends the whole shipment at booking.
   *
   * ⚠️ `res.ok` is checked: `aFetch` does not throw on a 4xx, so the refusals
   * the route exists for (an incomplete postal code, a province that
   * contradicts it) would otherwise close the form looking saved.
   */
  const saveAddress = async (
    orderId: string,
    address: { street: string; unit: string; city: string; postal: string; phone: string },
  ): Promise<string> => {
    const res = await aFetch('/api/admin/shipping', {
      method: 'POST', body: JSON.stringify({ action: 'address', orderId, address }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return d.error || 'Could not save that address.';
    setShipRates([]); setRatesLoaded(false); setRatesError(''); setBuyError('');
    await load();
    return '';
  };

  const fetchRates = async () => {
    if (!fulfillModal) return;
    setRatesLoading(true); setRatesError(''); setBuyError('');
    try {
      const res = await aFetch('/api/admin/shipping', { method: 'POST', body: JSON.stringify({ action: 'rates', orderId: fulfillModal }) });
      const d = await res.json();
      if (!res.ok) { setRatesError(d.error || "Couldn't get rates."); }
      else { setShipRates(d.rates || []); if (!d.rates?.length) setRatesError('No rates came back for this address yet.'); }
    } catch { setRatesError("Couldn't reach the shipping service."); }
    setRatesLoaded(true); setRatesLoading(false);
  };

  /**
   * Quote, find the service the customer paid for, and buy it — one click.
   *
   * The stored choice can't be bought directly: a carrier's rate token is
   * short-lived, so the price has to be re-quoted before a label exists to buy.
   * That is why the modal asked for "Get rates" first and then made you pick
   * your way back to the service that was already decided.
   *
   * It does its own fetch rather than calling fetchRates(): that sets state, and
   * state set in this tick isn't readable in it, so the match has to come from
   * the response. On any outcome other than a clean match it leaves the rate
   * list on screen — the existing "isn't being quoted right now" note and the
   * full list are then the way forward, rather than a dead end.
   */
  const buyChosen = async (chose: string, paid: number | null) => {
    if (!fulfillModal || buyingChosen) return;
    setBuyingChosen(true); setRatesError(''); setBuyError('');
    try {
      const res = await aFetch('/api/admin/shipping', {
        method: 'POST',
        body: JSON.stringify({ action: 'rates', orderId: fulfillModal }),
      });
      const d = await res.json();
      const rates = res.ok ? (d.rates || []) : [];
      setShipRates(rates);
      setRatesLoaded(true);

      if (!res.ok) { setRatesError(d.error || "Couldn't get rates."); setBuyingChosen(false); return; }
      if (!rates.length) { setRatesError('No rates came back for this address yet.'); setBuyingChosen(false); return; }

      const match = rates.find((r: { carrier: string; service: string }) => `${r.carrier} · ${r.service}` === chose);
      // No match: the list is now on screen and already explains that this
      // service isn't being quoted, so say nothing further and let them pick.
      if (!match) { setBuyingChosen(false); return; }

      // The carrier has re-priced since the customer paid. Buying silently would
      // move that difference onto the business with nothing on screen to show
      // it happened — and it's the one number this shortcut skips past.
      if (paid != null && Math.abs(match.amount - paid) >= 0.01) {
        const diff = match.amount - paid;
        const ok = confirm(
          `${chose} now quotes $${match.amount.toFixed(2)}, but the customer paid $${paid.toFixed(2)}.\n\n` +
          `${diff > 0 ? `You absorb the extra $${diff.toFixed(2)}` : `You keep the $${Math.abs(diff).toFixed(2)} difference`}. Buy it?`,
        );
        if (!ok) { setBuyingChosen(false); return; }
      }

      await buyRate(match);
    } catch { setRatesError("Couldn't reach the shipping service."); }
    setBuyingChosen(false);
  };

  /**
   * Fetch an order's label and open the print dialog on it.
   *
   * 🔴 The bytes are fetched with `aFetch`, so the `x-admin-key` header goes
   * with them, and only then handed to `printPdfBlob` as a Blob. An
   * `<iframe src="/api/admin/label?...">` cannot send that header, and the
   * shortcut of putting the session token in the query string would drop a live
   * admin credential into browser history, the Referer and every access log.
   *
   * ⚠️ Never throws and never blocks anything. The postage is already bought by
   * the time this runs; a printer problem must not look like a failed purchase.
   */
  const printLabel = async (orderId: string): Promise<void> => {
    setPrinting(orderId);
    try {
      const res = await aFetch(labelProxyUrl(orderId));
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setNotice(typeof d.error === 'string' ? d.error : `Could not load the label (HTTP ${res.status}).`);
      } else {
        const outcome = await printPdfBlob(await res.blob());
        // 🔴 'printed' and 'opened' are reported DIFFERENTLY. Saying the label
        // went to the printer when the browser only opened a tab is how a
        // parcel ships with no label on it.
        if (outcome === 'opened') setNotice('Your browser would not print from here — the label is open in a new tab.');
        else if (outcome === 'failed') setNotice('Could not open the label to print — allow pop-ups, or use the Label PDF link.');
      }
    } catch {
      setNotice('Could not load the label to print.');
    }
    setPrinting('');
    setTimeout(() => setNotice(''), 7000);
  };

  const buyRate = async (r: { provider: 'shippo' | 'clickship'; id: string; carrier: string }) => {
    if (!fulfillModal) return;
    const orderId = fulfillModal;
    setBuyingRate(r.id); setBuyError('');
    try {
      const res = await aFetch('/api/admin/shipping', { method: 'POST', body: JSON.stringify({ action: 'buy', orderId, provider: r.provider, rateId: r.id, carrier: r.carrier }) });
      const d = await res.json();
      if (!res.ok) { setBuyError(d.error || "Couldn't buy that label."); setBuyingRate(null); return; }
      // 🔴 The postage is bought but the order did not record it. Silent, and
      // the row looks exactly like a purchase that never happened — so the
      // obvious next move is to buy a second label. Say so and stay open.
      if (d.saved === false) {
        setBuyError(
          `The label WAS bought (tracking ${d.tracking || '—'}), but the order could not be updated. ` +
          'Do not buy again — enter that tracking number by hand instead.',
        );
        setBuyingRate(null);
        return;
      }
      await load();
      setFulfillModal(null);
      // 🔴 AFTER the modal closes and the table has reloaded, and deliberately
      // not awaited into the purchase. The label is bought and the order is
      // fulfilled at this point — a print dialog that never opens must not be
      // able to make any of that look like it failed.
      // ⚠️ Gated on `d.labelUrl`: a provider that returned no PDF has nothing to
      // print, and asking the proxy for it would report a 404 as a fault.
      if (autoPrint && d.labelUrl) void printLabel(orderId);
    } catch { setBuyError("Couldn't reach the shipping service."); }
    setBuyingRate(null);
  };

  const q = query.trim().toLowerCase();
  const visible = orders.filter(o => {
    if (filter === 'pending' && o.payment_status !== 'pending') return false;
    if (filter === 'paid' && o.payment_status !== 'paid') return false;
    if (filter === 'unfulfilled' && !(o.payment_status === 'paid' && o.fulfillment_status === 'unfulfilled')) return false;
    if (filter === 'fulfilled' && o.fulfillment_status !== 'fulfilled') return false;
    if (filter === 'delivered' && o.delivery_status !== 'delivered') return false;
    // The reason this chip exists: a returned or failed parcel needs a refund or
    // a re-ship, and it is invisible in a list of otherwise-fine shipped orders.
    if (filter === 'problem' && !(o.delivery_status === 'returned' || o.delivery_status === 'failure')) return false;
    if (q && ![o.order_number, o.name, o.email].filter(Boolean).some(v => v!.toLowerCase().includes(q))) return false;
    // Same predicate the export uses, so "export what's on screen" stays honest.
    if (!inDateRange(o.created_at, dateFrom, dateTo)) return false;
    return true;
  });
  // 'Delivery problem' is listed even when the count is zero, deliberately: a
  // chip that appears only when something is wrong is a chip nobody knows to
  // look for, and this is the one state that costs money to miss.
  const FILTERS: [typeof filter, string][] = [
    ['all', 'All'], ['pending', 'Pending payment'], ['paid', 'Paid'],
    ['unfulfilled', 'Needs fulfillment'], ['fulfilled', 'Fulfilled'],
    ['delivered', 'Delivered'], ['problem', 'Delivery problem'],
  ];

  // Sort once here rather than inline in the table, so the export and the table
  // are guaranteed to agree on order — otherwise "export what I'm looking at"
  // quietly stops being true the next time either is edited.
  const sorted = [...visible].sort((a, b) =>
    osort === 'high' ? b.total - a.total
    : osort === 'low' ? a.total - b.total
    : osort === 'old' ? +new Date(a.created_at) - +new Date(b.created_at)
    : +new Date(b.created_at) - +new Date(a.created_at));
  /**
   * Bulk selection, scoped to the rows on screen — the same rule as Subscribers
   * and Customers, and the reason it is safe.
   *
   * Select-all covers the FILTERED list. The hazard is specific: "select all"
   * meaning the whole table, on a screen a filter has narrowed to three orders,
   * turns "mark these three paid" into "mark the quarter paid" — and nothing
   * about the click tells you which one it did. Every action below reads
   * `selectedShown`, the intersection, so a row you cannot see is never acted on.
   */
  const shownIds = sorted.map(o => o.id);
  const selectedShown = shownIds.filter(id => selected.has(id));
  const allShownSelected = sorted.length > 0 && selectedShown.length === sorted.length;
  // Which of those may actually be deleted. Derived from `sorted` for the same
  // reason every other bulk action reads `selectedShown`: a row off screen is
  // never acted on — and here that matters more, because there is no undo.
  // ⚠️ `{ confirmShipping: true }`, so a selected row carrying a label is
  // COUNTED here. That keeps the button's own invariant — "Delete (12)" must
  // delete twelve — true now that those rows are deletable; filtering them out
  // would make the count understate by exactly the rows the dialog is about to
  // name. The dialog is what turns it into a decision, not this filter.
  const deletableSelected = sorted.filter(o => selected.has(o.id) && canDeleteOrder(o, { confirmShipping: true }));

  const toggleOne = (id: string) => setSelected(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  // Unticking clears ONLY the visible rows, so a selection built up under
  // another filter survives switching to a different one and back.
  const toggleAllShown = () => setSelected(prev => {
    const next = new Set(prev);
    for (const id of shownIds) { if (allShownSelected) next.delete(id); else next.add(id); }
    return next;
  });

  /**
   * Mark every selected order paid, or back to pending.
   *
   * Sequential, not parallel: each PATCH writes the loyalty ledger and may send
   * a customer email, and firing fifty at once would race the ledger's
   * idempotency indexes and Resend's rate limit at the same time.
   *
   * It calls the route directly rather than `patch()`, which reloads the whole
   * order list after every single write — fine for one button, fifty refetches
   * for a batch of fifty.
   *
   * ⚠️ `aFetch` does NOT throw on a 4xx, so each response is checked. Counting a
   * rejected write as done is how a bulk action reports success over orders it
   * never touched.
   */
  const bulkPay = async (paid: boolean) => {
    const ids = selectedShown;
    if (!ids.length || bulkBusy) return;
    const n = ids.length;
    const effect = paid
      ? 'Loyalty points are awarded on each one.'
      : 'Loyalty points earned on each one are reversed. Stock stays reserved \u2014 the orders go back to pending, they are not cancelled.';
    if (!confirm(`Mark ${n} order${n === 1 ? '' : 's'} as ${paid ? 'PAID' : 'NOT PAID'}?\n\n${effect}`)) return;

    const failed: string[] = [];
    for (let i = 0; i < ids.length; i++) {
      setBulkBusy(`${i + 1} / ${n}`);
      const res = await aFetch('/api/orders', {
        method: 'PATCH',
        body: JSON.stringify({ id: ids[i], payment_status: paid ? 'paid' : 'pending' }),
      });
      if (!res.ok) failed.push(ids[i]);
    }
    setBulkBusy('');
    // Only the rows that actually changed leave the selection, so a failed batch
    // stays selected and can be retried without picking them out again.
    setSelected(prev => {
      const next = new Set(prev);
      for (const id of ids) if (!failed.includes(id)) next.delete(id);
      return next;
    });
    await load();
    if (failed.length) {
      alert(`${n - failed.length} of ${n} updated. ${failed.length} failed and ${failed.length === 1 ? 'is' : 'are'} still selected — try again, or check Errors.`);
    }
  };

  /**
   * What the chosen scope + date range would actually export. Recomputed every
   * render so the dialog can show a live count: an export whose size you only
   * discover after opening the file is how you send the wrong batch.
   */
  // Totals for exactly the rows on screen, so the figures answer "what does this
   // filter and date range add up to" rather than "what does the table hold".
  const totals = orderTotals(sorted);
  // Revenue only counts money actually received; a pending order is a quote.
  const paidTotals = orderTotals(sorted.filter(o => o.payment_status === 'paid'));

  const exportSelection = { scope: exportScope, from: exportFrom, to: exportTo };
  const exportRows = selectOrdersForExport(sorted, orders, exportSelection);
  const scopeCount = (id: ExportScopeId) =>
    selectOrdersForExport(sorted, orders, { scope: id, from: exportFrom, to: exportTo }).length;

  /**
   * Default stays "what's on screen" — the filters are how you pick a batch to
   * work on, so that's the common case. The dialog exists because it was
   * previously the ONLY case: exporting anything else meant rearranging the
   * table first, and "all of it, for the accountant" was oddly hard to ask for.
   */
  const exportCsv = () => {
    if (exportRows.length === 0) return;
    const stamp = new Date().toISOString().slice(0, 10);
    // For the on-screen scope the filename records what the screen was showing,
    // so two exports taken minutes apart aren't indistinguishable on disk.
    const screenLabel = filter === 'all' && !q
      ? 'view'
      : [filter !== 'all' ? filter : null, q ? 'search' : null].filter(Boolean).join('-');
    const blob = new Blob([CSV_BOM + ordersToCsv(exportRows)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = exportFilename(exportSelection, stamp, screenLabel);
    a.click();
    URL.revokeObjectURL(url);
    setExportOpen(false);
  };

  /**
   * 🔴 MARKING AN ORDER SHIPPED BY HAND, WITH NO TRACKING, NOW ASKS FIRST.
   *
   * Reported 2026-09-13: *"tried to buy a label for quinton moulton's order and
   * nothing happened, it's marked as fulfilled but no tracking or label
   * download. This stuff isnt showing up in shippo either."*
   *
   * This function is the only path that produces all three of those at once.
   * Buying a label cannot: `shippoBuy` and `clickshipBuy` both THROW on every
   * failure, so a failed purchase returns a 500 and writes nothing — the order
   * stays unfulfilled. Pressing this button with the tracking box empty writes
   * `fulfilled` with no carrier, no tracking and no label, and nothing reaches
   * Shippo because no postage was ever bought.
   *
   * 🔑 **And the modal invites exactly that misclick.** The manual form is open
   * by default whenever no rates loaded (`manualOpen || !canBuyLabel`), which is
   * the correct behaviour — with no rates it is the only way to ship. But in
   * that state "Mark as shipped" is the ONLY red button on the screen, so
   * somebody who came to buy a label presses it. The rates half now says
   * outright when it has nothing to sell (see the modal), and this confirms.
   *
   * ⚠️ **A confirm, not a refusal.** Shipping without a tracking number is a
   * real workflow — a local drop-off, a hand delivery — so refusing would break
   * it. What was missing is that the consequence was invisible: the PATCH sends
   * the customer a "your order has shipped" email on the transition to
   * fulfilled, and with no tracking number that email says one is "coming
   * shortly" for a parcel that has no label at all.
   */
  const submitFulfill = async () => {
    if (!fulfillModal) return;
    const tn = trackingNum.trim();
    if (!tn && !confirm(
      'Mark this order shipped with NO tracking number?\n\n' +
      'This does not buy a label — nothing will appear in Shippo or ClickShip.\n' +
      'The customer is emailed that their order has shipped, and told a tracking ' +
      'number will follow.\n\n' +
      'To buy a label instead, close this and pick a rate above.'
    )) return;
    await patch(fulfillModal, {
      fulfillment_status: 'fulfilled',
      ...(tn ? { tracking_number: tn, carrier } : {}),
    });
    setFulfillModal(null);
  };

  /**
   * What the Ship modal is currently offering, as ONE computation.
   *
   * 🔴 The shortcut's visibility and the rate list's filter are the same two
   * facts read twice — "did the customer choose a service" and "is that service
   * being quoted" — and the Enter shortcut has to agree with what is on screen
   * exactly, or it fires on a button nobody can see. Three copies of that
   * arithmetic would eventually disagree, and the one that mattered would be
   * whichever the key handler read: the `trackingUrl()` failure, on a control
   * that spends money.
   */
  const shipModal = useMemo(() => {
    const o = fulfillModal ? orders.find(x => x.id === fulfillModal) : undefined;
    const chose = o?.shipping_method || '';
    const label = (r: { carrier: string; service: string }) => `${r.carrier} · ${r.service}`;
    const quoted = !!chose && shipRates.some(r => label(r) === chose);
    // Collapse to the customer's own service only when there IS one to collapse
    // to — otherwise the admin is left with no way to ship at all.
    const visible = (!chose || !quoted || showAllRates)
      ? shipRates
      : shipRates.filter(r => label(r) === chose);
    return {
      o, chose, quoted, visible,
      // The one-click shortcut. Hidden once the rate list is showing that same
      // service with a CUSTOMER'S CHOICE badge, or the same carrier, service
      // and price appear twice, one above the other.
      shortcut: !!chose && !(ratesLoaded && quoted),
    };
  }, [fulfillModal, orders, shipRates, showAllRates, ratesLoaded]);

  /**
   * Enter buys the label.
   *
   * Owner, 2026-10-30: *"when I hit the ship button and the window pops up, is
   * it possible to make it so that when I hit the enter button on my keyboard
   * it clicks the 'buy label' button?"*
   *
   * 🔴 Every decision about WHETHER it may fire lives in `shipModelEnter.ts`,
   * because it is the kind of rule that has to be read as one thing rather than
   * pieced together from a condition spread across a handler. The short version
   * — it fires only when there is exactly one buy on screen, never "Mark as
   * shipped", never "Get rates", and never while the address is being edited.
   *
   * ⚠️ On `window` rather than the card, so a click on the backdrop (which
   * leaves focus on `<body>`) still reaches it. It is gated on `fulfillModal`,
   * so nothing is listening when the modal is shut.
   *
   * 🔴 **It fires through a REF holding the latest render's functions, never a
   * closure captured in a dependency array.** `buyChosen` and `buyRate` read
   * values this effect does not list, and one of them is reachable today:
   * `autoPrint`'s tickbox is INSIDE this modal, so ticking it and then pressing
   * Enter would buy the label and then do the opposite of what the box says
   * about the print dialog. A dep array fixes that one value and has to be
   * re-audited every time either function grows another; a ref cannot go stale
   * at all. Same reasoning as the one-computation rule above — the guard is the
   * invariant, not a list of the values somebody remembered.
   */
  const fireShipEnter = useRef<(a: Exclude<ShipEnterAction, null>) => void>(() => {});
  // No dep array: it re-points after every render, which is what keeps it current.
  useEffect(() => {
    fireShipEnter.current = (action) => {
      if (action === 'buy-chosen') {
        const shipped = shipModal.o?.shipping;
        const paid = shipped != null ? Number(shipped) : null;
        void buyChosen(shipModal.chose, paid);
      } else {
        void buyRate(shipModal.visible[0]);
      }
    };
  });

  useEffect(() => {
    if (!fulfillModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (!isPlainEnter(e)) return;
      const el = document.activeElement as HTMLElement | null;
      if (focusConsumesEnter(el?.tagName, el?.isContentEditable)) return;
      const action = shipModalEnterAction({
        busy: buyingChosen || buyingRate !== null || ratesLoading || updating === fulfillModal,
        shortcut: shipModal.shortcut,
        visibleRates: shipModal.visible.length,
        addressEditing,
      });
      if (!action) return;
      e.preventDefault();
      fireShipEnter.current(action);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // No disable directive, and that is worth noticing: this effect needed one
    // while it closed over `buyChosen` / `buyRate`. Routing the call through
    // `fireShipEnter` left it reading only values it lists, so the lint rule is
    // satisfied on its own — independent confirmation the staleness is gone.
  }, [fulfillModal, shipModal, addressEditing, buyingChosen, buyingRate, ratesLoading, updating]);

  // Give the dialog focus when it opens. See `fulfillCardRef`.
  useEffect(() => {
    if (fulfillModal) fulfillCardRef.current?.focus();
  }, [fulfillModal]);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h2 style={{ fontSize: 20 }}>Orders</h2>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-ghost btn-sm" onClick={() => setExportOpen(true)} disabled={orders.length === 0}
            title={orders.length === 0 ? 'Nothing to export' : 'Choose which orders to download as CSV'}>
            Export CSV{sorted.length ? ` (${sorted.length})` : ''}
          </button>
          <button className="btn btn-ghost btn-sm" onClick={load}>Refresh</button>
        </div>
      </div>
      <div className="admin-stats" style={{ ...statVars('repeat(4, minmax(0, 1fr))', 16, STATS_MD_2), marginBottom: 28 }}>
        {[
          { label: 'Total orders',      value: totalOrders ?? orders.length },
          { label: 'Pending payment',   value: orders.filter(o => o.payment_status === 'pending').length },
          { label: 'Paid',              value: orders.filter(o => o.payment_status === 'paid').length },
          { label: 'Needs fulfillment', value: orders.filter(o => o.fulfillment_status === 'unfulfilled' && o.payment_status === 'paid').length },
        ].map((s, i) => (
          <div key={i} className="card" style={{ padding: '18px 22px' }}>
            <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 4 }}>{s.label}</div>
            <div className="display" style={{ fontSize: 28, fontWeight: 700, color: 'var(--forest)' }}>{s.value}</div>
          </div>
        ))}
      </div>
      {/* 🔴 A short read SAYS SO. The fault this whole change fixes is that
          1,000 rows looked exactly like every row, so the one thing that must
          never happen again is a capped list presenting itself as complete —
          the three cards above and the money line below are all computed from
          what was fetched, and they are understated whenever this shows. */}
      {truncated && totalOrders !== null && (
        <div className="card" style={{ padding: '12px 16px', marginBottom: 16, background: 'var(--amber-tint, #fef5e0)', border: '1px solid #f0d9a8' }}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-2)' }}>
            <strong>Showing the newest {orders.length.toLocaleString('en-CA')} of {totalOrders.toLocaleString('en-CA')} orders.</strong>{' '}
            The counts and totals on this page cover only those. Export the CSV in batches, or ask for older orders to be read directly.
          </p>
        </div>
      )}
      {orders.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search order #, name, email…"
            style={{ flex: '1 1 220px', maxWidth: 320, padding: '9px 12px', fontSize: 13.5, border: '1px solid var(--line)', borderRadius: 8, outline: 'none', background: 'var(--paper)', color: 'var(--ink)' }} />
          <select value={osort} onChange={e => setOsort(e.target.value as typeof osort)} style={FBAR_SELECT}><option value="new">Newest</option><option value="old">Oldest</option><option value="high">Highest total</option><option value="low">Lowest total</option></select>
          {/* Date range. Uses the viewer's local day, matching the table's own
              date column — comparing against UTC would move an evening order
              into the next day. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--ink-3)' }}>
            <input type="date" aria-label="Orders from date" value={dateFrom} max={dateTo || undefined}
              onChange={e => setDateFrom(e.target.value)}
              style={{ padding: '7px 9px', fontSize: 13, border: '1px solid var(--line)', borderRadius: 8, background: 'var(--paper)', color: 'var(--ink)' }} />
            <span aria-hidden>to</span>
            <input type="date" aria-label="Orders to date" value={dateTo} min={dateFrom || undefined}
              onChange={e => setDateTo(e.target.value)}
              style={{ padding: '7px 9px', fontSize: 13, border: '1px solid var(--line)', borderRadius: 8, background: 'var(--paper)', color: 'var(--ink)' }} />
            {(dateFrom || dateTo) && (
              <button onClick={() => { setDateFrom(''); setDateTo(''); }} title="Clear the date range"
                style={{ fontSize: 12, color: 'var(--ink-3)', border: '1px solid var(--line)', borderRadius: 999, padding: '4px 10px', cursor: 'pointer', background: 'var(--paper)' }}>
                Clear dates
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {FILTERS.map(([id, lbl]) => (
              <button key={id} onClick={() => setFilter(id)} style={{
                fontSize: 12.5, fontWeight: 600, padding: '6px 12px', borderRadius: 999, cursor: 'pointer',
                border: '1px solid ' + (filter === id ? 'var(--forest)' : 'var(--line)'),
                background: filter === id ? 'var(--forest)' : 'var(--paper)', color: filter === id ? '#fff' : 'var(--ink-2)',
              }}>{lbl}</button>
            ))}
          </div>
        </div>
      )}
      {sorted.length > 0 && (
        <div className="card" style={{ padding: '14px 20px', marginBottom: 14, display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'baseline' }}>
          <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>
            Showing <strong style={{ color: 'var(--ink)' }}>{totals.count}</strong> order{totals.count === 1 ? '' : 's'}
          </span>
          {[
            ['Products', totals.products],
            ['Shipping', totals.shipping],
            ['Tax', totals.tax],
            ...(totals.discounts > 0 ? [['Discounts', -totals.discounts] as [string, number]] : []),
            ['Total', totals.total],
          ].map(([label, val]) => (
            <span key={label as string} style={{ fontSize: 12, color: 'var(--ink-3)' }}>
              {label}{' '}
              <strong className="mono" style={{ fontSize: 13, color: label === 'Total' ? 'var(--forest)' : 'var(--ink)' }}>
                ${Number(val).toFixed(2)}
              </strong>
            </span>
          ))}
          {/* Pending orders are quotes, not income, so the received figure is
              called out separately rather than folded into the total above. */}
          <span style={{ fontSize: 12, color: 'var(--ink-3)', marginLeft: 'auto' }}>
            Received{' '}
            <strong className="mono" style={{ fontSize: 13, color: 'var(--forest)' }}>${paidTotals.total.toFixed(2)}</strong>
            <span style={{ color: 'var(--ink-4)' }}> · {paidTotals.count} paid</span>
          </span>
        </div>
      )}

      {loading && <p style={{ color: 'var(--ink-3)' }}>Loading…</p>}
      {error   && <p style={{ color: 'var(--warn)' }}>{error}</p>}
      {!loading && !error && orders.length === 0 && (
        <div className="card" style={{ padding: '48px', textAlign: 'center', color: 'var(--ink-3)' }}>No orders yet.</div>
      )}
      {orders.length > 0 && visible.length === 0 && (
        <div className="card" style={{ padding: '40px', textAlign: 'center', color: 'var(--ink-3)' }}>
          No orders match{dateFrom || dateTo ? ' this filter and date range.' : ' this filter.'}
        </div>
      )}
      {/* Only while something is selected, so it is never dead chrome — and it
          sits ABOVE the table rather than in the Actions column, because it acts
          on many rows and belongs nowhere near a single row's buttons. */}
      {selectedShown.length > 0 && (
        <div className="card" style={{ padding: '12px 18px', marginBottom: 12, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <strong style={{ fontSize: 13.5 }}>
            {selectedShown.length} order{selectedShown.length === 1 ? '' : 's'} selected
          </strong>
          {/* Named when it differs, because the count above is the count ON
              SCREEN — a filter change can leave rows selected that this bar is
              deliberately not acting on, and silently ignoring them is the bug
              this whole scoping rule exists to prevent. */}
          {selected.size > selectedShown.length && (
            <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>
              ({selected.size - selectedShown.length} more selected under another filter, not included)
            </span>
          )}
          <span style={{ flex: 1 }} />
          {bulkBusy ? (
            <span style={{ fontSize: 13, color: 'var(--ink-3)', fontFamily: 'var(--mono)' }}>Updating {bulkBusy}…</span>
          ) : deleting ? (
            <span style={{ fontSize: 13, color: '#c0392b', fontFamily: 'var(--mono)' }}>Deleting…</span>
          ) : (
            <>
              <button className="btn btn-sm btn-ghost" style={{ fontSize: 12.5 }} onClick={() => setSelected(new Set())}>Clear</button>
              {/* Counts only the rows this would actually delete, and is absent
                  when that is none — a "Delete (12)" that deletes 3 of them is
                  the same lie as a select-all that reaches past the filter. */}
              {deletableSelected.length > 0 && (
                <button
                  className="btn btn-sm btn-ghost"
                  style={{ fontSize: 12.5, color: '#c0392b', borderColor: '#fce8e8' }}
                  onClick={() => deleteOrders(deletableSelected)}
                  title="Delete the selected cancelled orders. Any that had a shipping label are named individually before anything happens."
                >
                  Delete ({deletableSelected.length})
                </button>
              )}
              <button className="btn btn-sm btn-ghost" style={{ fontSize: 12.5 }} onClick={() => bulkPay(false)}>Mark not paid</button>
              <button className="btn btn-sm btn-primary" style={{ fontSize: 12.5 }} onClick={() => bulkPay(true)}>Mark paid</button>
            </>
          )}
        </div>
      )}

      {visible.length > 0 && (
        <div className="card admin-table-wrap">
          <div className="admin-table" style={ORDER_TABLE_VARS}>
            <div className="admin-table-head" style={{ padding: '12px 20px', background: 'var(--paper-2)', fontSize: 11, fontFamily: 'var(--mono)', letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--ink-3)' }}>
              {/* Sits in the Order column because that is where the row toggles
                  are — the eye is already there. Replaces the heading rather than
                  joining it: the column measures ~104px at the table's 1280px
                  minimum, which fits one or the other, not both. Hidden when
                  nothing is open, so it is never dead chrome. */}
              {/* Select-all covers the FILTERED rows, never the whole table.
                  "Select all" meaning 400 orders while the screen shows 3 is how
                  "mark these three paid" becomes "mark the quarter paid". */}
              <span style={{ ...ORDER_TH, overflow: 'visible' }}>
                <input
                  type="checkbox"
                  checked={allShownSelected}
                  ref={el => { if (el) el.indeterminate = selectedShown.length > 0 && !allShownSelected; }}
                  onChange={toggleAllShown}
                  disabled={sorted.length === 0}
                  aria-label={allShownSelected ? 'Clear selection of these orders' : `Select all ${sorted.length} orders on screen`}
                  style={{ width: 15, height: 15, cursor: sorted.length ? 'pointer' : 'default', accentColor: 'var(--forest)' }}
                />
              </span>
              <span style={ORDER_TH}>
                {openOrders.size > 0 ? (
                  <button
                    onClick={() => setOpenOrders(new Set())}
                    title={`Close ${openOrders.size} open order${openOrders.size === 1 ? '' : 's'}`}
                    style={{
                      font: 'inherit', letterSpacing: 'inherit', textTransform: 'none',
                      color: 'var(--forest)', background: 'none', border: 0, padding: 0,
                      cursor: 'pointer', whiteSpace: 'nowrap',
                    }}
                  >
                    Collapse all
                  </button>
                ) : 'Order'}
              </span><span style={ORDER_TH}>Date</span><span style={ORDER_TH}>Customer</span><span style={ORDER_TH_NUM}>Amount</span><span style={ORDER_TH_NUM}>Shipping</span><span style={ORDER_TH_NUM}>Tax</span><span style={ORDER_TH_NUM}>Total</span><span style={ORDER_TH}>Method</span><span style={ORDER_TH}>Source</span><span style={ORDER_TH}>Payment</span><span style={ORDER_TH}>Fulfilment</span><span style={ORDER_TH}>Actions</span>
            </div>
            {sorted.map((o, i) => {
              const date = new Date(o.created_at).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' });
              const open = openOrders.has(o.id);
              return (
                <div key={o.id}>
                <div className="admin-table-row" style={{ padding: '14px 20px', borderTop: '1px solid var(--line-2)', alignItems: 'center', fontSize: 13, background: i % 2 ? 'rgba(0,0,0,.012)' : 'transparent' }}>
                  <span style={{ display: 'flex', alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      checked={selected.has(o.id)}
                      onChange={() => toggleOne(o.id)}
                      aria-label={`Select order ${o.order_number}`}
                      style={{ width: 15, height: 15, cursor: 'pointer', accentColor: 'var(--forest)' }}
                    />
                  </span>
                  {/* The order number doubles as the disclosure. Actions is already
                      three buttons wide at 148px, and a fourth there would push the
                      row past its column budget. */}
                  <button
                    className="mono"
                    onClick={() => toggleOrder(o.id)}
                    aria-expanded={open}
                    aria-controls={`order-detail-${o.id}`}
                    title={open ? 'Hide items and address' : 'Show items and address'}
                    style={{
                      fontWeight: 700, color: 'var(--forest-deep)', fontSize: 12,
                      background: 'none', border: 0, padding: 0, textAlign: 'left',
                      cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5,
                      minWidth: 0, overflow: 'hidden',
                    }}
                  >
                    <span aria-hidden="true" style={{ color: 'var(--ink-4)', fontSize: 9 }}>{open ? '▼' : '▶'}</span>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.order_number}</span>
                    {/* 🔴 Inside the existing disclosure, NOT a new column. That
                        grid is 1314px and already scrolls sideways, so a
                        thirteenth column pushes Actions further off screen —
                        the trap `adminTable.test.ts` exists for. A glyph in a
                        cell that already truncates costs nothing.
                        `role="img"` with a label rather than `aria-hidden`: it
                        is the only thing saying this order carries a note, and
                        a marker a screen reader cannot see is not a marker. */}
                    {staffNotes[o.id] && (
                      <span role="img" aria-label="has a staff note" title="Has a private staff note"
                        style={{ flexShrink: 0, color: 'var(--ink-4)', fontSize: 10 }}>✎</span>
                    )}
                  </button>
                  {/* 🔴 The time sits UNDER the date, in the column that
                      already answers "when" — not as a thirteenth column. That
                      grid is already 1314px wide and horizontally scrolled, so
                      a new column pushes Actions further off screen; a second
                      line costs height the row has spare.
                      ⚠️ `storeTimeOfDay` and not a bare `toLocaleTimeString`:
                      it is the STORE's clock, so it cannot disagree with the
                      Overview's "Orders today" for a reader in another zone —
                      and it prints PDT/PST, because a time whose zone is not
                      the viewer's own is ambiguous without one. */}
                  {/* ⚠️ `admin-td-block` rather than `display: 'block'` inline:
                      an inline display beats the phone rule and the cell would
                      keep its desktop layout inside the card. */}
                  <span data-l="Date" className="admin-td-block admin-td-stack" style={{ color: 'var(--ink-3)', fontSize: 12, lineHeight: 1.35 }}>
                    {date}
                    <span style={{ display: 'block', color: 'var(--ink-4)', fontSize: 11 }}>{storeTimeOfDay(o.created_at)}</span>
                  </span>
                  <div data-l="Customer" className="admin-td-stack" style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.name || '—'}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.email}</div>
                  </div>
                  {/* minWidth:0 is load-bearing. A grid item's default min-width is
                      min-content, so without it the nowrap sub-line refuses to shrink
                      and paints over the Method column instead of truncating — the
                      exact overflow trap CLAUDE.md records for these admin rows, and
                      invisible to a page-level overflow check because the card clips it. */}
                  {/* The money reads left to right as a sum: order amount + shipping
                      + tax = total. Tax gets its own column even though it wasn't
                      asked for, because without it the three columns visibly fail to
                      add up ($3.50 + $15.35 next to $21.30 looks like a bug), which
                      is the confusion this layout exists to remove. */}
                  <MoneyCell v={o.subtotal} detail />
                  <MoneyCell v={o.shipping} detail />
                  <MoneyCell v={o.tax} detail />
                  <span className="display" data-l="Total" style={{ fontWeight: 700, textAlign: 'right', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    title={orderSumLabel(o)}>
                    ${o.total.toFixed(2)}
                    {/* A discount breaks the visible sum, so it is flagged rather than
                        left looking like an arithmetic error. */}
                    {reduced(o) > 0 && <span style={{ color: 'var(--forest)', fontWeight: 700 }}>*</span>}
                  </span>
                  {/* 🔴 NOT `admin-td-detail` any more, i.e. no longer hidden
                      on a phone. That class's own rule says the breakdown is
                      safe to drop because "the row's own ▶ expander shows every
                      one of them in full" — true of subtotal, shipping and tax,
                      and NOT of the method, which the expanded panel has never
                      named. So on the surface the owner actually reads the
                      admin on, how an order is being paid was not merely quiet,
                      it was absent. It is also not money: it is a property of
                      the order like Payment and Fulfilment, both of which stay.
                      ⚠️ Wrapped rather than labelling the chip itself — the
                      chip is `display: inline-block`, which beats the phone
                      rule, so a `::before` on it would render the label INSIDE
                      the coloured pill. Same shape as the Payment cell below.
                      See `paymentMethod.ts` for why it is a chip and not a
                      `Badge`. */}
                  <span data-l="Method" style={{ minWidth: 0, overflow: 'hidden' }}>
                    <MethodChip m={o.payment_method} />
                  </span>
                  <span
                    className="admin-td-detail"
                    title={[o.source, o.medium, o.campaign && `campaign: ${o.campaign}`, o.referrer && `ref: ${o.referrer}`, o.landing && `landed: ${o.landing}`].filter(Boolean).join(' · ') || 'direct'}
                    style={{ fontSize: 11.5, color: 'var(--ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  >
                    <span style={{ fontWeight: 600, color: 'var(--ink-2)', textTransform: 'capitalize' }}>{o.source || 'direct'}</span>
                    {o.medium && o.medium !== '(none)' ? ` · ${o.medium}` : ''}
                  </span>
                  {/* Wrapped rather than labelling the Badge itself: the badge
                      is `display: inline-block`, which beats the phone rule, so
                      a `::before` on it would render the label INSIDE the
                      coloured pill. The wrapper is the grid item either way. */}
                  <span data-l="Payment"><Badge s={o.payment_status} type="payment" /></span>
                  {/* Tracking sits with the fulfilment STATE, not in Actions.
                      It was a fourth item in a 148px actions column alongside
                      two or three buttons, so on a shipped order the row ran
                      past the edge of the table and the buttons were clipped.
                      It is also simply the wrong column: a tracking number is
                      not something you can do, it is what happened. */}
                  <div data-l="Fulfilment" className="admin-td-fulfil" style={{ minWidth: 0 }}>
                    <Badge s={o.fulfillment_status} type="fulfillment" />
                    {o.fulfillment_status === 'fulfilled' && o.tracking_number && (
                      <a
                        href={trackingUrl(o.carrier, o.tracking_number)}
                        target="_blank"
                        rel="noreferrer noopener"
                        onClick={e => e.stopPropagation()}
                        title={`Track ${o.tracking_number}${o.carrier ? ` with ${o.carrier}` : ''}`}
                        style={{ fontSize: 10.5, fontFamily: 'var(--mono)', color: 'var(--forest)', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      >
                        {o.tracking_number}
                      </a>
                    )}
                    {/* Where the parcel actually is, on the ROW — the expanded
                        SHIPMENT block has the full detail, but a status you have
                        to open each order to read answers "is this one stuck?"
                        and not "which of these are stuck?", which is the
                        question anyone scanning this table is asking.
                        Only once it has been checked: 'Not checked yet' on every
                        row would be noise, and the daily cron fills it in. */}
                    {o.fulfillment_status === 'fulfilled' && o.delivery_status && (
                      <span
                        title={o.delivery_detail || undefined}
                        style={{
                          fontSize: 10.5,
                          fontWeight: TRACKING_LABELS[o.delivery_status as TrackingStatus]?.alert ? 700 : 600,
                          color: TRACKING_LABELS[o.delivery_status as TrackingStatus]?.alert
                            ? 'var(--warn)'
                            : o.delivery_status === 'delivered' ? '#1f9d55' : 'var(--ink-3)',
                        }}
                      >
                        {o.delivery_status === 'delivered' ? '✓ ' : ''}
                        {/* Falls back to the raw value: a status with no label
                            would otherwise render blank and read as unchecked. */}
                        {TRACKING_LABELS[o.delivery_status as TrackingStatus]?.label || o.delivery_status}
                      </span>
                    )}
                  </div>
                  {/* flexWrap, and no flexShrink:0 — the cell is a fixed width and
                      a paid+shipped order carries two buttons that would otherwise
                      push out of it rather than stacking. */}
                  <div className="admin-td-actions" style={{ gap: 6, minWidth: 0 }}>
                    {o.payment_status === 'pending' && (
                      <button className="btn btn-sm" style={{ background: 'var(--forest)', color: 'var(--paper)', fontSize: 11, padding: '6px 10px' }} onClick={() => patch(o.id, { payment_status: 'paid' })} disabled={updating === o.id}>
                        {updating === o.id ? '…' : 'Mark paid'}
                      </button>
                    )}
                    {o.payment_status === 'paid' && o.fulfillment_status === 'unfulfilled' && (
                      <button className="btn btn-ghost btn-sm" style={{ fontSize: 11, padding: '6px 10px' }} onClick={() => openFulfill(o.id)} disabled={updating === o.id}>
                        {updating === o.id ? '…' : 'Ship'}
                      </button>
                    )}
                    {/* The undo for a misclicked "Mark paid" — there wasn't one,
                        so one slip left an order paid forever, and Reports counts
                        paid orders as revenue. */}
                    {o.payment_status === 'paid' && o.fulfillment_status !== 'cancelled' && (
                      <button className="btn btn-ghost btn-sm" style={{ fontSize: 11, padding: '6px 10px' }} onClick={() => unmarkPaid(o)} disabled={updating === o.id} title="Mark this order unpaid again">
                        {updating === o.id ? '…' : 'Not paid'}
                      </button>
                    )}
                    {o.fulfillment_status !== 'cancelled' && (
                      <button className="btn btn-ghost btn-sm" style={{ fontSize: 11, padding: '6px 10px', color: 'var(--warn)' }} onClick={() => cancelOrder(o)} disabled={updating === o.id} title="Cancel this order, release its stock and refund any shipping label">
                        {updating === o.id ? '…' : 'Cancel'}
                      </button>
                    )}
                    {/* 🔴 On every cancelled row, INCLUDING the ones carrying a
                        shipping label (changed 2026-11-04 — those used to show
                        "Kept (has a shipping #)" and no button at all). The
                        label is now confirmed in the dialog rather than blocked
                        here, and the server re-applies the same rule against
                        the stored row: the panel passing `confirmShipping` is
                        a request, not the decision.

                        A cancelled row's Actions cell is otherwise EMPTY
                        (Cancel, Ship and Not paid are all hidden on one), so
                        this crowds nothing: the mobile-row trap is that cell
                        needing ~415px inside a ~320px card, and a cancelled row
                        spends none of it. */}
                    {canDeleteOrder(o, { confirmShipping: true }) && (
                      <button
                        className="btn btn-ghost btn-sm"
                        style={{ fontSize: 11, padding: '6px 10px', color: '#c0392b', borderColor: '#fce8e8' }}
                        onClick={() => deleteOrders([o])}
                        disabled={deleting}
                        title={
                          needsShippingConfirm(o)
                            // The tooltip carries the number, as the "Kept"
                            // label's did — it is the one place the admin can
                            // check WHICH shipment this is before committing.
                            ? `Delete this cancelled order for good. It cannot be undone. ${labelRefundNote(o)}`
                            : 'Delete this cancelled order for good. It cannot be undone.'
                        }
                      >
                        {deleting ? '…' : 'Delete'}
                      </button>
                    )}
                    {/* The row still SAYS it had a label, beside the button
                        rather than instead of it. Dropping the marker with the
                        block would make a shipped order look identical to one
                        that never shipped at the moment of deleting it, which
                        is precisely when the difference matters. */}
                    {needsShippingConfirm(o) && (
                      <span style={{ fontSize: 11, color: 'var(--ink-3)' }} title={`Shipping number ${shippingRef(o)} — postage was bought on this order.`}>
                        {/* Short enough for the 168px Actions cell on one line;
                            the tooltip carries the number. Two wrapped lines of
                            grey there read as a fault in the row. */}
                        Has a shipping #
                      </span>
                    )}
                  </div>
                </div>
                {open && (
                  <div id={`order-detail-${o.id}`}>
                    <OrderDetail o={o} names={names} catalogUnits={catalogUnits} onPrint={printLabel} printing={printing} notice={notice}
                      onSaveTracking={async (orderId, tn, c) => {
                        // The SAME body `submitFulfill` sends. `fulfillment_status`
                        // has to ride along: `shouldSendShipped` reads it off the
                        // request to decide whether the customer is owed this
                        // number, and a PATCH carrying only `tracking_number`
                        // would save it and email nobody.
                        await patch(orderId, { fulfillment_status: 'fulfilled', tracking_number: tn, carrier: c });
                      }}
                      staffNote={staffNotes[o.id]} notesMigration={notesMigration}
                      onSaveNote={note => saveNote(o.id, note)} />
                  </div>
                )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Export chooser */}
      {exportOpen && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 500, padding: 24 }}
          onClick={e => { if (e.target === e.currentTarget) setExportOpen(false); }}
          role="dialog" aria-modal="true" aria-label="Export orders"
        >
          <div style={{ background: 'var(--card)', borderRadius: 'var(--r-xl)', padding: 28, maxWidth: 440, width: '100%', maxHeight: '86vh', overflowY: 'auto', boxShadow: 'var(--sh-3)' }}>
            <h3 style={{ fontSize: 17, fontWeight: 700, marginBottom: 4 }}>Export orders</h3>
            <p style={{ fontSize: 13, color: 'var(--ink-3)', marginBottom: 18 }}>
              Pick which orders to include. Counts update as you choose.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 20 }}>
              {EXPORT_SCOPES.map(sc => {
                const n = scopeCount(sc.id);
                const on = exportScope === sc.id;
                return (
                  <label key={sc.id} style={{
                    display: 'flex', alignItems: 'center', gap: 11, padding: '10px 13px', cursor: 'pointer',
                    border: `1.5px solid ${on ? 'var(--forest)' : 'var(--line)'}`, borderRadius: 'var(--r-sm)',
                    background: on ? 'var(--sage-tint)' : 'var(--card)',
                  }}>
                    <input type="radio" name="exportScope" checked={on} onChange={() => setExportScope(sc.id)}
                      style={{ accentColor: 'var(--forest)', flexShrink: 0 }} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: 13.5, fontWeight: 600 }}>{sc.label}</span>
                      <span style={{ display: 'block', fontSize: 11.5, color: 'var(--ink-3)' }}>{sc.hint}</span>
                    </span>
                    <span style={{ fontSize: 13, fontWeight: 700, color: n ? 'var(--ink)' : 'var(--ink-4)', flexShrink: 0 }}>{n}</span>
                  </label>
                );
              })}
            </div>

            <div style={{ marginBottom: 20 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 8 }}>
                Date range <span style={{ fontWeight: 400, color: 'var(--ink-3)' }}>· optional</span>
              </div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <label style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                  From{' '}
                  <input type="date" value={exportFrom} max={exportTo || undefined} onChange={e => setExportFrom(e.target.value)}
                    style={{ padding: '7px 9px', fontSize: 13, border: '1px solid var(--line)', borderRadius: 8, background: 'var(--paper)', color: 'var(--ink)' }} />
                </label>
                <label style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                  To{' '}
                  <input type="date" value={exportTo} min={exportFrom || undefined} onChange={e => setExportTo(e.target.value)}
                    style={{ padding: '7px 9px', fontSize: 13, border: '1px solid var(--line)', borderRadius: 8, background: 'var(--paper)', color: 'var(--ink)' }} />
                </label>
                {(exportFrom || exportTo) && (
                  <button className="btn btn-ghost btn-sm" style={{ fontSize: 12 }} onClick={() => { setExportFrom(''); setExportTo(''); }}>Clear</button>
                )}
              </div>
              <p style={{ fontSize: 11.5, color: 'var(--ink-4)', margin: '8px 0 0' }}>
                Both days are included. Leave either blank for no limit.
              </p>
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button className="btn btn-primary" style={{ flex: 1 }} onClick={exportCsv} disabled={exportRows.length === 0}>
                {exportRows.length === 0 ? 'Nothing to export' : `Download ${exportRows.length} order${exportRows.length === 1 ? '' : 's'}`}
              </button>
              <button className="btn btn-ghost" onClick={() => setExportOpen(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Fulfill / Ship modal */}
      {/* 🔴 The overlay SCROLLS, and the card centres itself with `margin:
          auto` rather than `align-items: center`.
          With the address editor open this card is 1042px tall — measured —
          so on a 800px laptop a centred, non-scrolling overlay puts the
          header ~120px above the top of the screen and "Mark as shipped"
          ~90px below the bottom, with nothing anywhere able to reach either.
          ⚠️ `align-items: center` plus `overflow: auto` does NOT fix it: a
          centred flex item that overflows has its START clipped and cannot be
          scrolled back to. Auto margins take precedence over `align-items`
          and centre a short card without ever clipping a tall one. */}
      {fulfillModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', overflowY: 'auto', zIndex: 500, padding: 24 }}>
          {/* ⚠️ `tabIndex={-1}` and focused on open: a dialog should take focus
              anyway, and here it is also what lets the Enter shortcut work at
              all — clicking Ship leaves that BUTTON focused in Chrome and
              Firefox, and `focusConsumesEnter` would then suppress the key. The
              outline is suppressed because this is a programmatic focus nobody
              navigated to; every control inside keeps its own ring. */}
          <div
            ref={fulfillCardRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="Ship order"
            style={{ background: 'var(--card)', borderRadius: 'var(--r-xl)', padding: 32, maxWidth: 420, width: '100%', margin: 'auto', boxShadow: 'var(--sh-3)', outline: 'none' }}
          >
            <h3 style={{ fontSize: 17, fontWeight: 700, marginBottom: 6 }}>Ship order</h3>
            <p style={{ fontSize: 13.5, color: 'var(--ink-3)', marginBottom: 18 }}>
              Buy a shipping label, or enter tracking info by hand.
            </p>

            {/* 🔴 The address, FIRST — above the rates, because it is what they
                are quoted against and this is the last moment it can be fixed
                for free. Once the label is bought the parcel is routed and a
                correction costs a refund and a re-purchase.
                Saving clears the rate list (see `saveAddress`): a Shippo rate
                id is bound to the shipment Shippo already rated, so buying one
                quoted before the edit would print the OLD address. */}
            {(() => {
              const o = orders.find(x => x.id === fulfillModal);
              if (!o) return null;
              return (
                <AddressEditor
                  // ⚠️ Keyed, so it REMOUNTS per order. The editor seeds its
                  // draft from the address once; without a key React reuses the
                  // instance when the modal is opened on a different order and
                  // an open form would still hold the previous customer's
                  // address — ready to be saved onto this one.
                  key={o.id}
                  address={o.address || {}}
                  onSave={a => saveAddress(o.id, a)}
                  onOpenChange={setAddressEditing}
                />
              );
            })()}

            {/* What the customer actually chose and paid for. Without this the
                modal asked from scratch and nothing stopped a cheaper carrier
                being bought against a pricier sale — with the shipped email then
                naming a carrier the customer never picked. Rates still have to be
                re-quoted here, because a carrier's rate token goes stale, so the
                choice is shown rather than reused. */}
            {(() => {
              // 🔴 `shipModal.shortcut`, never a second copy of the condition:
              // the Enter shortcut fires `buyChosen` on exactly this button, so
              // a rule computed twice is a key that buys against a button
              // nobody can see. Hidden once the rate list shows that same
              // service with a CUSTOMER'S CHOICE badge, or the same carrier,
              // service and price appear twice, one above the other.
              const o = shipModal.o;
              if (!o || !shipModal.shortcut) return null;
              const paid = o.shipping != null ? Number(o.shipping) : null;
              return (
                <div style={{ background: 'var(--sage-tint)', borderRadius: 'var(--r-sm)', padding: '10px 14px', marginBottom: 18, fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'nowrap' }}>
                  {/* minWidth:0 + a flexible basis so the service name can wrap
                      to two lines rather than shoving the button onto its own
                      row — the modal is 420px and "Canada Post · Expedited
                      Parcel · $18.98" alone is most of that. */}
                  <div style={{ minWidth: 0, flex: '1 1 auto' }}>
                    <div style={{ color: 'var(--ink-3)', fontSize: 11.5, marginBottom: 2 }}>Customer chose and paid for</div>
                    <div style={{ fontWeight: 700, lineHeight: 1.35 }}>
                      {o.shipping_method}{paid != null ? ` · $${paid.toFixed(2)}` : ''}
                    </div>
                  </div>
                  {/* Buys THIS service in one click. It still has to quote first
                      — a rate token is short-lived, so there is no stored token
                      to buy against — but that is the shortcut's job, not the
                      operator's. Before this, shipping the thing that was already
                      decided meant Get rates, then finding it in the list, then
                      Buy: three steps to confirm a choice nobody was making. */}
                  <button
                    className="btn btn-primary btn-sm"
                    style={{ flexShrink: 0 }}
                    onClick={() => buyChosen(o.shipping_method!, paid)}
                    disabled={buyingChosen || ratesLoading || buyingRate !== null}
                  >
                    {buyingChosen ? 'Buying…' : 'Buy label'}
                  </button>
                </div>
              );
            })()}

            <div style={{ marginBottom: 22, paddingBottom: 20, borderBottom: '1px solid var(--line)' }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ink-2)', marginBottom: 10 }}>Buy a shipping label</div>
              {!ratesLoaded && !ratesLoading && (
                <button className="btn btn-ghost btn-sm" onClick={fetchRates} style={{ width: '100%' }}>Get rates</button>
              )}
              {ratesLoading && <p style={{ fontSize: 13, color: 'var(--ink-3)' }}>Getting rates…</p>}
              {ratesError && <p style={{ fontSize: 13, color: 'var(--warn)', marginBottom: 8 }}>{ratesError}</p>}
              {ratesLoaded && !ratesLoading && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {(() => {
                    // The customer already chose and paid for a service. Showing four
                    // equal Buy buttons turns a settled decision back into a choice,
                    // and the wrong click ships something other than what was sold —
                    // at a different price and a different delivery estimate.
                    // So: their service alone, with the rest behind a disclosure.
                    const chose = shipModal.chose;
                    if (!chose || showAllRates) return null;
                    if (!shipModal.quoted) {
                      return (
                        <p style={{ fontSize: 12.5, color: 'var(--warn)', margin: 0 }}>
                          <strong>{chose}</strong> isn&apos;t being quoted right now, so it can&apos;t be
                          bought. Pick the closest alternative below, or mark it shipped by hand.
                        </p>
                      );
                    }
                    return null;
                  })()}
                  {/* 🔴 `shipModal.visible`, the SAME list the Enter shortcut
                      counts. Filtering here as well would be two copies of
                      "collapse to what the customer paid for" that can
                      disagree — and the one that mattered would be the one the
                      key handler read. */}
                  {shipModal.visible.map(r => {
                    const chose = shipModal.chose;
                    const isChoice = !!chose && `${r.carrier} · ${r.service}` === chose;
                    return (
                    <div key={r.provider + r.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '9px 12px', border: `1px solid ${isChoice ? 'var(--forest)' : 'var(--line)'}`, borderRadius: 'var(--r-sm)', background: isChoice ? 'var(--sage-tint)' : undefined }}>
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                          {r.carrier} · {r.service}
                          {isChoice && <span style={{ marginLeft: 6, fontSize: 10.5, fontWeight: 700, color: 'var(--forest)' }}>CUSTOMER&apos;S CHOICE</span>}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--ink-4)' }}>
                          via {r.provider === 'shippo' ? 'Shippo' : 'ClickShip'}{r.days ? ` · ~${r.days} day${r.days === 1 ? '' : 's'}` : ''}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ fontSize: 14, fontWeight: 700 }}>${r.amount.toFixed(2)}</span>
                        <button className="btn btn-primary btn-sm" onClick={() => buyRate(r)} disabled={buyingRate === r.id}>
                          {buyingRate === r.id ? 'Buying…' : 'Buy'}
                        </button>
                      </div>
                    </div>
                    );
                  })}
                  {(() => {
                    const others = shipRates.length - 1;
                    if (!shipModal.chose || !shipModal.quoted || others < 1) return null;
                    return (
                      <button className="btn btn-ghost btn-sm" onClick={() => setShowAllRates(v => !v)} style={{ fontSize: 12 }}>
                        {showAllRates ? 'Show only what the customer paid for' : `Ship a different service (${others} other${others === 1 ? '' : 's'})`}
                      </button>
                    );
                  })()}
                  {showAllRates && (
                    <p style={{ fontSize: 11.5, color: 'var(--ink-3)', margin: 0 }}>
                      Buying a different service still charges the customer what they already
                      paid; any difference is yours.
                    </p>
                  )}
                  {/* 🔴 NO RATES IS A STATE THAT HAS TO SAY SO. It used to
                      render an empty column: no rows, no message, just the
                      manual form below it carrying the only red button on the
                      screen. Someone who came to buy a label presses that and
                      fulfils the order with no parcel behind it — which is the
                      2026-09-13 report, and why `submitFulfill` now confirms.
                      An empty list and a list nobody asked for look identical
                      until one of them is named. */}
                  {shipRates.length === 0 && !ratesError && (
                    <p style={{ fontSize: 13, color: 'var(--warn)', margin: 0 }}>
                      <strong>No carrier rates came back, so there is no label to buy here.</strong>{' '}
                      Try Refresh rates. If it stays empty, the reason is in the
                      error log — the usual causes are an address the carrier
                      will not price and a carrier allow-list that excluded
                      every quote. The form below marks the order shipped
                      <em> without</em> buying anything.
                    </p>
                  )}
                  {buyError && <p style={{ fontSize: 13, color: 'var(--warn)' }}>{buyError}</p>}
                  {/* A quiet link: refreshing is a recovery action, and as a
                      full-width button it read as a step in the flow. */}
                  <button onClick={fetchRates} style={{ alignSelf: 'flex-start', fontSize: 12, color: 'var(--ink-3)', textDecoration: 'underline', background: 'none', border: 'none', padding: '2px 0', cursor: 'pointer' }}>
                    Refresh rates
                  </button>
                </div>
              )}
            </div>

            {(() => {
              // Buying a label fills the carrier and tracking number in for you,
              // so this form is the fallback, not a second half of the job. While
              // a label CAN be bought it stays folded away — two full-width red
              // buttons on one screen is the whole reason this modal read as
              // confusing. With no rates (Shippo not connected, or none quoted)
              // it is the only way to ship, so it opens by default.
              const canBuyLabel = ratesLoaded && !ratesLoading && shipRates.length > 0;
              const open = manualOpen || !canBuyLabel;
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {/* 🔴 The auto-print preference sits WITH the buy buttons,
                      because that is the action it changes. It is on by default
                      (the client asked for it) and it is a tickbox rather than
                      a silent behaviour: a print dialog appearing on its own is
                      startling the first time, and whoever does not want it
                      needs somewhere obvious to say so.
                      ⚠️ The label says "print dialog", not "print". Nothing in a
                      browser can send a document to a printer unattended, and
                      promising it here would be the screen lying about what the
                      next click does. */}
                  {canBuyLabel && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--ink-3)', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={autoPrint}
                        onChange={e => { setAutoPrintState(e.target.checked); setAutoPrint(e.target.checked); }}
                        style={{ accentColor: 'var(--forest)', cursor: 'pointer' }}
                      />
                      Open the print dialog as soon as the label is bought
                    </label>
                  )}
                  {canBuyLabel && !manualOpen && (
                    <button
                      onClick={() => setManualOpen(true)}
                      style={{ alignSelf: 'flex-start', fontSize: 12.5, color: 'var(--ink-3)', textDecoration: 'underline', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                    >
                      Already shipped it yourself? Enter tracking by hand
                    </button>
                  )}

                  {open && (
                    <>
                      <label>
                        <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Carrier</span>
                        <select value={carrier} onChange={e => setCarrier(e.target.value)}
                          style={{ width: '100%', padding: '10px 14px', fontFamily: 'var(--sans)', fontSize: 14, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)' }}>
                          {CARRIERS.map(c => <option key={c}>{c}</option>)}
                        </select>
                      </label>
                      <label>
                        <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Tracking number</span>
                        {/* ⚠️ NOT "Optional". It is optional to the form and it
                            is the difference between a shipped order and a
                            fulfilled order with no parcel behind it — see the
                            note on `submitFulfill`. */}
                        <input value={trackingNum} onChange={e => setTrackingNum(e.target.value)} placeholder="Paste it from the carrier"
                          style={{ width: '100%', padding: '10px 14px', fontFamily: 'var(--mono)', fontSize: 14, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' }} />
                      </label>
                    </>
                  )}

                  <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                    {open && (
                      <button className="btn btn-primary" style={{ flex: 1 }} onClick={submitFulfill} disabled={updating === fulfillModal}>
                        {updating === fulfillModal ? 'Saving…' : 'Mark as shipped'}
                      </button>
                    )}
                    <button className="btn btn-ghost" style={{ flex: open ? undefined : 1 }} onClick={() => setFulfillModal(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Products Section ───────────────────────────────────────────────────────

const EMPTY_PRODUCT: Partial<DbProduct> = {
  id: '', name: '', sub: '', cat: 'tab7oh', strength: 's15', tone: 't1',
  price: 0, compare_at: undefined, count: '', mg: '', purity: 'Lab-tested',
  form: 'Pressed tablet', rating: 4.8, reviews: 0, badge: '', blurb: '',
  use_note: 'Analytical & research use only', serving: 'Not for human consumption',
  // `null`, not absent: a new product is explicitly sold by the item, so the
  // "Sold by" control has a value to render rather than inferring one, and the
  // POST carries the column either way.
  img: '', active: true, sort_order: 0, unit: null,
};

const FBAR_INPUT = { flex: '1 1 200px', maxWidth: 300, padding: '8px 12px', fontSize: 13.5, border: '1px solid var(--line)', borderRadius: 8, outline: 'none', background: 'var(--paper)', color: 'var(--ink)' } as const;
const FBAR_SELECT = { padding: '8px 10px', fontSize: 13, border: '1px solid var(--line)', borderRadius: 8, background: 'var(--paper)', color: 'var(--ink)', cursor: 'pointer' } as const;
function fbarChip(on: boolean) {
  return { fontSize: 12.5, fontWeight: 600, padding: '6px 12px', borderRadius: 999, cursor: 'pointer', border: '1px solid ' + (on ? 'var(--forest)' : 'var(--line)'), background: on ? 'var(--forest)' : 'var(--paper)', color: on ? '#fff' : 'var(--ink-2)' };
}

function ProductsSection() {
  const [products, setProducts] = useState<DbProduct[]>([]);
  const [psearch, setPsearch] = useState('');
  const [pactive, setPactive] = useState<'all' | 'active' | 'inactive'>('all');
  const [pcat, setPcat] = useState('all');
  const [pstr, setPstr] = useState('all');
  const [psort, setPsort] = useState<'default' | 'phigh' | 'plow' | 'name'>('default');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Partial<DbProduct> | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [moving, setMoving] = useState(false);
  const [notice, setNotice] = useState('');
  /**
   * Drag-and-drop state (desktop; asked for 2026-09-10, "in desktop can we do
   * drag and drop for the position of products?").
   *
   * `armed` is the row the grip was pressed on, and it is what makes that row
   * `draggable` — the row is NOT draggable at rest. It holds Edit, Delete and
   * an end-sale button, and a permanently draggable row turns a slightly-moved
   * click on any of them into a reorder. Arming on the grip's mousedown keeps
   * the drag image the whole row (which is what the owner is moving) while
   * still requiring the grip to start it.
   *
   * `dropGap` is a position BETWEEN rows, 0..n, not a row index: "insert here".
   * A row index cannot say whether the drop lands above or below the row under
   * the cursor, which is the only thing the indicator is telling you.
   */
  const [armed, setArmed] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropGap, setDropGap] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await aFetch('/api/admin/products');
      const d = await res.json();
      setProducts(d.products || []);
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const startNew = () => { setEditing({ ...EMPTY_PRODUCT }); setIsNew(true); };
  const startEdit = (p: DbProduct) => { setEditing({ ...p }); setIsNew(false); };
  const cancel = () => { setEditing(null); setIsNew(false); };

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      // sale_percent is coerced through the same reader the storefront uses, so
      // it is always a number in range — 0 rather than null, because "no sale"
      // is a real value here and the column is NOT NULL. It cannot hit the
      // undefined-key trap the fields above document: JSON.stringify keeps 0.
      const payload = { ...editing, price: Number(editing.price), cost: editing.cost !== undefined && editing.cost !== null && String(editing.cost) !== '' ? Number(editing.cost) : 0, compare_at: editing.compare_at ? Number(editing.compare_at) : null, sale_percent: salePercentFor({ salePercent: Number(editing.sale_percent) }), sort_order: Number(editing.sort_order) || 0 };
      const res = await aFetch('/api/admin/products', { method: isNew ? 'POST' : 'PATCH', body: JSON.stringify(payload) });
      const d = await res.json();
      if (d.error) { setNotice('Error: ' + d.error); } else { setNotice('Saved!'); setEditing(null); setIsNew(false); await load(); }
    } catch { setNotice('Save failed.'); }
    setSaving(false);
    setTimeout(() => setNotice(''), 3000);
  };

  const toggleActive = async (p: DbProduct) => {
    await aFetch('/api/admin/products', { method: 'PATCH', body: JSON.stringify({ id: p.id, active: !p.active }) });
    await load();
  };

  // Take a product off sale from the list. Confirmed because it changes what
  // customers are charged, and named in the prompt because the list can be long
  // and filtered — "End the sale?" with no product in it is how the wrong row
  // gets clicked.
  const endSale = async (p: DbProduct) => {
    const pct = salePercentFor({ salePercent: p.sale_percent });
    if (!confirm(`End the ${pct}% sale on ${p.name}? Prices go back to normal straight away.`)) return;
    const res = await aFetch('/api/admin/products', { method: 'PATCH', body: JSON.stringify({ id: p.id, sale_percent: 0 }) });
    // 🔴 aFetch does not throw on a 4xx, so a rejected write would otherwise
    // reload the table, show the sale still running, and read as the button not
    // working — the same shape as the campaign sender counting refused sends.
    if (!res.ok) { setNotice('Could not end the sale. Try again.'); setTimeout(() => setNotice(''), 3000); return; }
    await load();
  };

  const del = async (id: string) => {
    if (!confirm('Delete this product? This cannot be undone.')) return;
    await aFetch('/api/admin/products', { method: 'DELETE', body: JSON.stringify({ id }) });
    await load();
  };

  /**
   * Move a product one place up or down the shop.
   *
   * Asked for directly (client, 2026-09-10: "how can I move products up and
   * down on the shop page? For example I want to move the pineapple 15mg tab I
   * just made into the 15mg tab area"). `sort_order` is what /shop orders by
   * and always was — there was simply no control for it anywhere, and every
   * product added through this panel starts on 0, so the catalogue came back in
   * whatever order Postgres felt like.
   *
   * The whole new order goes in ONE request. The first move renumbers every
   * product, because they all currently tie on 0, and a PATCH per row would be
   * 25 round trips for one click of an arrow.
   */
  // `shownIds` is passed in rather than read from the filtered list, which is
  // declared further down the component and is in the temporal dead zone at the
  // point this closure is built. It works today only because a click happens
  // after render; naming the dependency removes the need to know that.
  const move = async (p: DbProduct, dir: -1 | 1, shownIds: string[]) =>
    commitOrder(reorderedIds(products, shownIds, p.id, dir));

  /**
   * Drop a dragged row at a position in the visible list.
   *
   * The arrows and the drag are the SAME operation — an arrow is a one-step
   * drag — so both go through `reorderVisible` and both land here. Two code
   * paths would eventually disagree about where a filtered move puts a product,
   * and only one of them would be right.
   */
  const dropAt = async (id: string, toIndex: number, shownIds: string[]) =>
    commitOrder(reorderVisible(products, shownIds, id, toIndex));

  const endDrag = () => { setArmed(null); setDragId(null); setDropGap(null); };

  /**
   * The gap a drop would land in, given the row being hovered and where in it
   * the pointer is. Null when the drop would change nothing.
   *
   * 🔴 A gap is not an index. Removing the dragged row shifts everything below
   * it up one, so a gap BELOW the row's own position is one lower once the
   * splice has happened — `gapToIndex` is that conversion, and getting it wrong
   * is an off-by-one that only shows when dragging downwards.
   *
   * Suppressing the no-op cases (`gap === from` and `gap === from + 1`, the two
   * gaps either side of the row's own position) is what keeps the indicator
   * honest: a line drawn where nothing would move reads as a drop target and
   * then does nothing when released.
   */
  const gapToIndex = (gap: number, from: number) => (gap > from ? gap - 1 : gap);

  const dragOverRow = (e: DragEvent<HTMLDivElement>, rowIndex: number, shownIds: string[]) => {
    if (!dragId) return;
    const from = shownIds.indexOf(dragId);
    const r = e.currentTarget.getBoundingClientRect();
    const gap = rowIndex + (e.clientY > r.top + r.height / 2 ? 1 : 0);
    // preventDefault is what makes an element a drop target at all — without
    // it the browser refuses the drop and the drag snaps back, which reads as
    // the feature not working rather than as a missing call.
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDropGap(gap === from || gap === from + 1 ? null : gap);
  };

  const commitOrder = async (next: string[] | null) => {
    // Reordering is meaningless while the list is sorted by price or name: a
    // move would land a row that then jumps somewhere else entirely. The
    // controls are hidden in those modes; this is the guard behind them.
    if (psort !== 'default' || moving || !next) return;

    setMoving(true);
    // Optimistic, because the alternative is a click, a pause, and a jump. The
    // reload below is still what settles it.
    const byId = new Map(products.map(x => [x.id, x]));
    setProducts(next.map((id, i) => ({ ...(byId.get(id) as DbProduct), sort_order: i })));

    const res = await aFetch('/api/admin/products', {
      method: 'PATCH', body: JSON.stringify({ reorder: next }),
    });
    // aFetch does not throw on a 4xx. Without this the row would sit in its new
    // place looking saved, and go back on the next reload with no explanation —
    // the same shape as the sale button and the campaign sender.
    const d = await res.json().catch(() => ({}));
    setMoving(false);
    if (!res.ok || d.error) {
      setNotice('Error: ' + (d.error || `Could not save the new order (HTTP ${res.status}).`));
      setTimeout(() => setNotice(''), 5000);
    }
    await load();
  };

  const set = (k: keyof DbProduct, v: unknown) => setEditing(e => e ? { ...e, [k]: v } : e);

  if (editing) {
    // Resolved ONCE, so every field below reads the same unit. `cleanUnit` is
    // what the storefront runs over the stored value, so the editor and the
    // shop agree on whether this product is sold by weight at all.
    const editUnit = cleanUnit(editing.unit) ?? null;
    const baseUnit = baseUnitLabel(editUnit);
    // 🔴 The three MONEY fields are labelled by the smallest size this product
    // actually sells; `stock` keeps `baseUnit` because it is the only one of
    // the four really counted in tenths (`unitsFor()` reserves against it), so
    // relabelling it would be wrong by five in the direction that oversells.
    // Nothing stored moves — see `priceUnitLabel`.
    const editPackQtys = Object.keys(editing.pack_prices || {}).map(Number);
    const priceUnit = priceUnitLabel(editUnit, editPackQtys);
    const perGramPrice = perWholeUnit(editing.price, editUnit, editPackQtys);
    const perGramCost = perWholeUnit(editing.cost, editUnit, editPackQtys);
    const stockInUnit = stockLabel(editing.stock, editUnit);
    return (
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
          <button className="btn btn-ghost btn-sm" onClick={cancel}>← Back</button>
          <h2 style={{ fontSize: 20 }}>{isNew ? 'New product' : 'Edit product'}</h2>
        </div>
        <div className="card" style={{ padding: 28, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="grid-2col-cart">
            {/* 🔴 The ID is set once, at creation, and is READ-ONLY afterwards
                (client, 2026-09-10: "it also won't let me save after I change
                the product ID, I changed this one from the previous grape 15mg
                tab"). It was an ordinary editable field, and editing it could
                never work: the PATCH route uses `id` as its WHERE key and never
                writes it, so a renamed product matched no row and the save
                failed with a raw PostgREST string.

                Making the rename WORK would have been the wrong fix. This id is
                the product's web address and the key that reviews,
                saved-products lists, past orders, the redirect map and its
                uploaded image filenames are all filed under — none of which
                follow a rename. `grape-15` in particular is the single largest
                entry in the Search Console export (2402 impressions, 73
                clicks); renaming it would 404 that URL and orphan its reviews.
                The failing save was accidentally protecting the catalogue, so
                the fix is to say so plainly and point at the real answer. */}
            <label style={{ display: 'block' }}>
              <span style={{ fontSize: 12, color: 'var(--ink-3)', display: 'block', marginBottom: 4 }}>
                Product ID (slug, no spaces){!isNew && ' — fixed'}
              </span>
              {isNew ? (
                <input
                  value={editing.id || ''} onChange={e => set('id', e.target.value)}
                  placeholder="e.g. blue-razz-30"
                  style={{ width: '100%', padding: '10px 14px', fontFamily: 'var(--sans)', fontSize: 14, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' }}
                />
              ) : (
                <>
                  <input
                    value={editing.id || ''} readOnly
                    aria-describedby="product-id-fixed"
                    style={{ width: '100%', padding: '10px 14px', fontFamily: 'var(--mono)', fontSize: 13.5, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--line-2)', color: 'var(--ink-2)', outline: 'none', cursor: 'not-allowed' }}
                  />
                  <span id="product-id-fixed" style={{ display: 'block', fontSize: 11.5, color: 'var(--ink-3)', marginTop: 5, lineHeight: 1.45 }}>
                    This is the product&apos;s web address, and its reviews, saved lists and past
                    orders are filed under it. Changing it would break all of them, so it stays
                    as it is. To sell something different, add a new product.
                  </span>
                </>
              )}
            </label>
            <Field label="Name" value={editing.name || ''} onChange={v => set('name', v)} placeholder="30 mg 7OH Tablet - Blue Raspberry" />
          </div>
          <Field label="Subtitle" value={editing.sub || ''} onChange={v => set('sub', v)} placeholder="Mid strength" />
          {/* 🔴 ALL FOUR of these are counted in the product's BASE UNIT, which
              for a powder is a tenth of a gram — and nothing said so. `price`
              is the shop tile and the JSON-LD offer price Google holds, and
              `stock` is what `unitsFor()` reserves against, so a per-gram
              figure typed here is wrong by ten in the one place nobody checks.
              The unit is named in the label and the figure is restated below
              the box; `baseUnitLabel` returns null for a tablet, so those are
              unchanged. */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 }}>
            <Field
              label={`Price (CAD)${priceUnit ? ` — per ${priceUnit}` : ''}`}
              value={String(editing.price || '')} onChange={v => set('price', v)}
              placeholder={baseUnit ? '13.00' : '6.00'}
              hint={perGramPrice !== null ? `= $${perGramPrice.toFixed(2)} per ${editUnit!.label}` : undefined}
            />
            <Field
              label={`Cost — your cost (for profit)${priceUnit ? ` — per ${priceUnit}` : ''}`}
              value={editing.cost !== undefined && editing.cost !== null ? String(editing.cost) : ''}
              onChange={v => set('cost', numericFieldValue(v, editing.cost))} placeholder="2.50"
              inputMode="decimal"
              hint={perGramCost !== null ? `= $${perGramCost.toFixed(2)} per ${editUnit!.label}` : undefined}
            />
            <Field
              label={`Compare-at price (blank = hide)${priceUnit ? ` — per ${priceUnit}` : ''}`}
              value={String(editing.compare_at || '')} onChange={v => set('compare_at', v || null)} placeholder="7.00"
            />
            <Field
              label={`Stock qty (blank = unlimited)${baseUnit ? ` — in ${baseUnit} units` : ''}`}
              value={editing.stock !== undefined && editing.stock !== null ? String(editing.stock) : ''}
              onChange={v => set('stock', numericFieldValue(v, editing.stock))}
              inputMode="decimal"
              placeholder={baseUnit ? 'e.g. 1000' : 'e.g. 50'}
              hint={stockInUnit !== null ? `= ${stockInUnit} in stock` : undefined}
            />
          </div>
          <div className="grid-2col-cart">
            {/* `|| null`, never `|| undefined`. JSON.stringify omits undefined
                keys, so a PATCH built from `{ badge: undefined }` sends no badge
                at all and the row keeps its old value — clearing the field
                appeared to save and changed nothing. The same slip was on
                cost, compare_at and stock above: a sale price could never be
                removed, and a product with a stock count could never go back to
                untracked. `gallery` already had it right. */}
            <Field label="Badge text (leave blank to hide)" value={editing.badge || ''} onChange={v => set('badge', v || null)} placeholder="On sale" />
            <ImageField value={editing.img || ''} productId={editing.id} onChange={v => set('img', v)} />
          </div>
          <GalleryField
            value={editing.gallery || []}
            productId={editing.id}
            onChange={v => set('gallery', v.length ? v : null)}
          />
          {/* Above the ladder on purpose: it decides what the rows below MEAN,
              so reading downwards is the order the decision happens in. */}
          <SoldByField
            unit={cleanUnit(editing.unit) ?? null}
            hasLadder={Object.keys(editing.pack_prices || {}).length > 0}
            // `|| null`, never undefined — JSON.stringify drops undefined keys,
            // so switching a powder back to tablets would send no `unit` at all
            // and the row would keep the old one. The clearable-field rule.
            onChange={u => set('unit', u || null)}
          />
          <PackPriceField
            prices={editing.pack_prices}
            compareAt={editing.pack_compare_at}
            soldOut={editing.sold_out_packs}
            unit={cleanUnit(editing.unit) ?? null}
            // An ARRAY, always — never `|| null` and never undefined. The
            // clearable-field rule above is about JSON.stringify dropping
            // undefined keys, and `[]` is the "nothing is off sale" value here:
            // sending nothing would leave the old list in place, so unticking
            // the last box would appear to save and change nothing.
            onSoldOutChange={v => set('sold_out_packs', v)}
            singlePrice={Number(editing.price) || 0}
            onChange={(p, c) => { set('pack_prices', p); set('pack_compare_at', c); }}
          />
          {/* Below the ladder on purpose: it is a percentage OF those numbers,
              and its preview restates them, so reading downwards is the order
              the arithmetic happens in. */}
          <SaleField
            value={editing.sale_percent}
            price={Number(editing.price) || 0}
            packPrices={editing.pack_prices}
            unit={cleanUnit(editing.unit) ?? null}
            onChange={pct => set('sale_percent', pct)}
          />
          <div className="grid-2col-cart">
            <label style={{ display: 'block' }}>
              <span style={{ fontSize: 12, color: 'var(--ink-3)', display: 'block', marginBottom: 4 }}>Category</span>
              {/* 🔴 DERIVED from CATEGORIES, never a list beside it. Written
                  out, this one had gone stale in the way that matters: `mgm`
                  and `sr17018` were missing, so the two compounds the shop is
                  careful NOT to file under 7OH could not be chosen at all —
                  and a product added for either was left as a 7OH tablet,
                  which is the confusion 2026_09_product_categories.sql exists
                  to undo. A fixture standing next to the code it describes is
                  the `okService()` failure; adding a category now enrols it
                  here on the same line.
                  ⚠️ `all` is a filter chip, not a category. Stored on a
                  product it matches the All chip and no other, so the product
                  is unreachable from every real filter. */}
              <select value={editing.cat || 'tab7oh'} onChange={e => set('cat', e.target.value)} style={{ width: '100%', padding: '10px 14px', fontFamily: 'var(--sans)', fontSize: 14, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)' }}>
                {CATEGORIES.filter(c => c.id !== 'all').map(c => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </label>
            <label style={{ display: 'block' }}>
              <span style={{ fontSize: 12, color: 'var(--ink-3)', display: 'block', marginBottom: 4 }}>Strength</span>
              {/* 🔴 DERIVED from STRENGTHS, and the hand-written list it
                  replaces was actively misleading rather than merely short.
                  It labelled `pure` "Powder" — but `pure` is the 100 mg
                  Mitragynine TABLET, relabelled by dose in 2026-09 precisely
                  because the same word in two filter rows produced an empty
                  grid. Meanwhile the real `powder` strength ("sold by weight")
                  and `s80` were absent. So picking the option that said
                  "Powder" set a tablet strength, which is most of why a powder
                  could not be added here. */}
              <select value={editing.strength || 's15'} onChange={e => set('strength', e.target.value)} style={{ width: '100%', padding: '10px 14px', fontFamily: 'var(--sans)', fontSize: 14, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)' }}>
                {Object.entries(STRENGTHS).map(([id, s]) => (
                  <option key={id} value={id}>{s.label}{s.note ? ` — ${s.note}` : ''}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid-2col-cart">
            <Field label="mg label (e.g. 15 mg)" value={editing.mg || ''} onChange={v => set('mg', v)} />
            <Field label="Count label (e.g. Single tablet · 15 mg 7OH)" value={editing.count || ''} onChange={v => set('count', v)} />
          </div>
          <Field label="Description" value={editing.blurb || ''} onChange={v => set('blurb', v)} textarea placeholder="Short product description…" />
          <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <input type="checkbox" checked={editing.active ?? true} onChange={e => set('active', e.target.checked)} style={{ width: 16, height: 16, accentColor: 'var(--forest)' }} />
            <span style={{ fontSize: 14 }}>Show on website (active)</span>
          </label>
          {/* Top Picks. A checkbox on the product rather than a list somewhere
              else, so it is set where the product is edited and cannot name a
              product that no longer exists — which is how the old hardcoded list
              came to feature a switched-off product.
              The hint states the two things that are not visible from here: the
              row is capped, and an inactive product will not appear however this
              is set. */}
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <input
              type="checkbox"
              checked={editing.featured ?? false}
              onChange={e => set('featured', e.target.checked)}
              style={{ width: 16, height: 16, accentColor: 'var(--forest)', marginTop: 2 }}
            />
            <span style={{ fontSize: 14 }}>
              Feature in <strong>Top Picks</strong> on the home page
              <span style={{ display: 'block', fontSize: 12, color: 'var(--ink-3)', marginTop: 2 }}>
                Shows the first {FEATURED_LIMIT} featured products, in the order they appear here.
                {editing.active === false && ' This product is inactive, so it will not appear until you switch it on.'}
              </span>
            </span>
          </label>
          {notice && <p style={{ color: notice.startsWith('Error') ? 'var(--warn)' : 'var(--forest)', fontSize: 13 }}>{notice}</p>}
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save product'}</button>
            <button className="btn btn-ghost" onClick={cancel}>Cancel</button>
          </div>
        </div>
      </div>
    );
  }

  const pq = psearch.trim().toLowerCase();
  const vProducts = products.filter(p => {
    if (pactive === 'active' && !p.active) return false;
    if (pactive === 'inactive' && p.active) return false;
    if (pcat !== 'all' && p.cat !== pcat) return false;
    if (pstr !== 'all' && p.strength !== pstr) return false;
    if (pq && !`${p.name} ${p.id}`.toLowerCase().includes(pq)) return false;
    return true;
  });

  // Sorted once and reused, rather than re-sorted inside the map: the arrows
  // and the rows have to agree on what "the row above" is, and two independent
  // sorts of the same data is how they would come to disagree.
  //
  // `inStoredOrder` for the default mode, not a bare `a.sort_order - b.sort_order`
  // — every product currently ties on 0, and only a tie-break by position keeps
  // the list from reshuffling between renders while the owner is clicking it.
  const rows = psort === 'default'
    ? inStoredOrder(vProducts)
    : [...vProducts].sort((a, b) => psort === 'phigh' ? b.price - a.price : psort === 'plow' ? a.price - b.price : a.name.localeCompare(b.name));
  const shownIds = rows.map(p => p.id);
  // Only in the default mode. Under "Price: high→low" an arrow would move a row
  // that immediately springs back to where the price sort puts it, which reads
  // as the button being broken rather than as the sort overriding it.
  const reorderable = psort === 'default';

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h2 style={{ fontSize: 20 }}>Products <span style={{ fontSize: 14, color: 'var(--ink-3)', fontWeight: 400 }}>({products.length})</span></h2>
        <button className="btn btn-primary btn-sm" onClick={startNew}>+ Add product</button>
      </div>
      {/* Tone-aware, like the editor's copy of this line. It was hardcoded to
          --forest, so a failed reorder — or a rejected sale change, which could
          already happen — rendered in the success colour. */}
      {notice && <p style={{ color: notice.startsWith('Error') ? 'var(--warn)' : 'var(--forest)', marginBottom: 12, fontSize: 13 }}>{notice}</p>}
      <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <input value={psearch} onChange={e => setPsearch(e.target.value)} placeholder="Search name or ID…" style={FBAR_INPUT} />
        <select value={psort} onChange={e => setPsort(e.target.value as typeof psort)} style={FBAR_SELECT}><option value="default">Default order</option><option value="phigh">Price: high→low</option><option value="plow">Price: low→high</option><option value="name">Name A–Z</option></select>
        {(['all', 'active', 'inactive'] as const).map(f => (
          <button key={f} onClick={() => setPactive(f)} style={fbarChip(pactive === f)}>{f === 'all' ? 'All' : f === 'active' ? 'Active' : 'Inactive'}</button>
        ))}
        {/* 🔴 The SECOND hand-written copy of these two lists, and the staler
            of the pair: it called `mit` "Mit blend", omitted `mgm` and
            `sr17018` entirely, and offered `pure` as "Powder/pure". So a
            product in either of the two categories this shop is careful not to
            file under 7OH could not be filtered to here at all — on the screen
            somebody goes to when they cannot find a product. Derived from the
            same source as the editor's, so the two cannot disagree again. */}
        <select value={pcat} onChange={e => setPcat(e.target.value)} style={FBAR_SELECT}>
          <option value="all">All categories</option>
          {CATEGORIES.filter(c => c.id !== 'all').map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        <select value={pstr} onChange={e => setPstr(e.target.value)} style={FBAR_SELECT}>
          <option value="all">All strengths</option>
          {Object.entries(STRENGTHS).map(([id, s]) => <option key={id} value={id}>{s.label}</option>)}
        </select>
      </div>
      {/* Says what the arrows do and where the result shows up. Without it the
          column is two unlabelled glyphs, and the one thing a reader cannot
          guess is that this order IS the shop's order rather than a view of it. */}
      <p style={{ fontSize: 12.5, color: 'var(--ink-3)', marginBottom: 12, lineHeight: 1.5 }}>
        {reorderable
          /* Names the handle as the computer-only half rather than plainly, so
             the line stays true on a phone — where the handle is hidden,
             because HTML5 drag-and-drop does not fire for touch. Telling a
             phone user to drag a handle that is not on screen reads as the
             page being broken. */
          ? <>The arrows set the order products appear on the <strong>Shop</strong> page — or, on a computer, drag a row by its handle. Filter to a category or strength first to move a product within it.</>
          : <>Switch back to <strong>Default order</strong> to move products up and down the shop page.</>}
      </p>
      {loading ? <p style={{ color: 'var(--ink-3)' }}>Loading…</p> : (
        <div className="card" style={{ overflow: 'hidden' }}>
          {vProducts.length === 0 && <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>No products match.</div>}
          {rows.map((p, i) => (
            <div
              key={p.id}
              className={'admin-prod-row'
                + (dragId === p.id ? ' is-dragging' : '')
                + (dropGap === i ? ' drop-before' : '')
                + (dropGap === i + 1 && i === rows.length - 1 ? ' drop-after' : '')}
              style={{ borderTop: i ? '1px solid var(--line-2)' : 'none' }}
              /* Armed by the grip's mousedown, so a drag can only start there.
                 The row itself stays undraggable at rest — it carries Edit,
                 Delete and an end-sale button, and a row that is always
                 draggable turns a click that slid two pixels into a reorder. */
              draggable={armed === p.id && !moving}
              onDragStart={e => {
                setDragId(p.id);
                e.dataTransfer.effectAllowed = 'move';
                // Firefox starts no drag at all unless some data is set.
                e.dataTransfer.setData('text/plain', p.id);
              }}
              onDragOver={reorderable ? e => dragOverRow(e, i, shownIds) : undefined}
              onDrop={reorderable ? e => {
                e.preventDefault();
                const id = dragId;
                const gap = dropGap;
                endDrag();
                if (id && gap !== null) dropAt(id, gapToIndex(gap, shownIds.indexOf(id)), shownIds);
              } : undefined}
              /* Fires however the drag ends — dropped, cancelled with Escape, or
                 released outside the list. Without it a cancelled drag leaves
                 the row greyed and the indicator drawn, with nothing in flight. */
              onDragEnd={endDrag}
            >
              {/* The shop order, moved from where it did not exist. `sort_order`
                  is what /shop sorts by, but nothing anywhere could set it.
                  Its own narrow column ahead of the thumbnail rather than more
                  buttons in `.admin-prod-actions`: that row already needed
                  ~415px inside a ~320px card once, and two more controls there
                  is how it gets clipped on a phone again. */}
              {reorderable && (
                <div className="admin-prod-move">
                  {/* Desktop only, and hidden below 640px rather than shrunk:
                      HTML5 drag-and-drop does not fire for touch at all, so on a
                      phone this would be a control that visibly does nothing.
                      The arrows are the path that works everywhere, and they are
                      also the keyboard and screen-reader one — hence aria-hidden
                      here rather than a second labelled control saying the same. */}
                  <span
                    className="admin-prod-grip"
                    onMouseDown={() => !moving && setArmed(p.id)}
                    onMouseUp={() => setArmed(null)}
                    title="Drag to reorder"
                    aria-hidden
                  >⠿</span>
                  {([-1, 1] as const).map(dir => (
                    <button
                      key={dir}
                      onClick={() => move(p, dir, shownIds)}
                      disabled={moving || !canMove(products, shownIds, p.id, dir)}
                      aria-label={`Move ${p.name} ${dir === -1 ? 'up' : 'down'} the shop page`}
                      title={`Move ${dir === -1 ? 'up' : 'down'} the shop page`}
                    >
                      <span aria-hidden>{dir === -1 ? '▲' : '▼'}</span>
                    </button>
                  ))}
                </div>
              )}
              <div className="admin-prod-thumb">
                {p.img && <img src={p.img} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />}
              </div>
              <div className="admin-prod-main">
                <div className="admin-prod-name">
                  {p.name}
                  {/* Visible from the list so the four chosen can be seen at a
                      glance rather than by opening every product in turn.
                      Greyed when the product is inactive, because it is then
                      ticked and not appearing — the one state that would
                      otherwise look like a bug on the home page. */}
                  {p.featured && (
                    <span style={{
                      marginLeft: 8, fontSize: 10.5, fontFamily: 'var(--mono)',
                      letterSpacing: '.05em', textTransform: 'uppercase',
                      padding: '2px 6px', borderRadius: 4, whiteSpace: 'nowrap',
                      background: p.active ? 'var(--sage-tint)' : 'var(--line-2)',
                      color: p.active ? 'var(--forest)' : 'var(--ink-4)',
                    }}>
                      {p.active ? 'Top pick' : 'Top pick · hidden'}
                    </span>
                  )}
                </div>
                {/* Truncated like the name above it. Without this it overflows the
                    zero-width flex parent and paints over the price. */}
                <div className="admin-prod-sub">{p.sub}</div>
              </div>
              {/* The price a customer sees, so a sale is reflected here rather
                  than being visible only inside the editor. The regular price
                  is struck through beside it — otherwise the list is the one
                  screen that disagrees with the storefront. */}
              <span className="display admin-prod-price">
                {salePercentFor({ salePercent: p.sale_percent }) > 0 && (
                  <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--ink-4)', textDecoration: 'line-through', marginRight: 5 }}>
                    ${p.price.toFixed(2)}
                  </span>
                )}
                ${applySale(p.price, salePercentFor({ salePercent: p.sale_percent })).toFixed(2)}
              </span>
              <div className="admin-prod-actions">
                {/* Its own chip, not folded into the badge: ending a sale is the
                    time-critical action on this screen (a sale left running is
                    money going out the door), and it should not need opening the
                    editor, scrolling to a field and saving. One click, with a
                    confirm because it changes prices. */}
                {salePercentFor({ salePercent: p.sale_percent }) > 0 && (
                  <button
                    onClick={() => endSale(p)}
                    title={`End the ${salePercentFor({ salePercent: p.sale_percent })}% sale on ${p.name}`}
                    style={{ fontSize: 11, padding: '3px 8px', background: 'var(--forest)', color: '#fff', borderRadius: 4, fontFamily: 'var(--mono)', whiteSpace: 'nowrap', cursor: 'pointer', border: 'none' }}
                  >
                    {salePercentFor({ salePercent: p.sale_percent })}% off · end
                  </button>
                )}
                {p.badge && <span style={{ fontSize: 11, padding: '3px 8px', background: 'var(--warn-bg)', color: 'var(--warn)', borderRadius: 4, fontFamily: 'var(--mono)', whiteSpace: 'nowrap' }}>{p.badge}</span>}
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input type="checkbox" checked={p.active} onChange={() => toggleActive(p)} style={{ width: 15, height: 15, accentColor: 'var(--forest)' }} />
                  <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>Visible</span>
                </label>
                <button className="btn btn-ghost btn-sm" onClick={() => startEdit(p)}>Edit</button>
                <button onClick={() => del(p.id)} aria-label={`Delete ${p.name}`} style={{ padding: '6px', color: 'var(--ink-4)' }}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Blog Section ───────────────────────────────────────────────────────────

const EMPTY_POST: Partial<DbPost> = {
  id: '', title: '', cat: 'General', read_time: '5 min', date_label: '',
  tone: 't1', excerpt: '', body: '', img: '', featured: false, published: false, sort_order: 0,
};

function BlogSection() {
  const [posts, setPosts] = useState<DbPost[]>([]);
  const [bsearch, setBsearch] = useState('');
  const [bfilter, setBfilter] = useState<'all' | 'published' | 'draft'>('all');
  const [bsort, setBsort] = useState<'default' | 'title'>('default');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Partial<DbPost> | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await aFetch('/api/admin/blog');
      const d = await res.json();
      setPosts(d.posts || []);
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const startNew = () => { setEditing({ ...EMPTY_POST, date_label: new Date().toLocaleDateString('en-CA', { month: 'short', year: 'numeric' }) }); setIsNew(true); };
  const startEdit = (p: DbPost) => { setEditing({ ...p }); setIsNew(false); };
  const cancel = () => { setEditing(null); setIsNew(false); };

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      const res = await aFetch('/api/admin/blog', { method: isNew ? 'POST' : 'PATCH', body: JSON.stringify(editing) });
      const d = await res.json();
      if (d.error) { setNotice('Error: ' + d.error); } else { setNotice('Saved!'); setEditing(null); setIsNew(false); await load(); }
    } catch { setNotice('Save failed.'); }
    setSaving(false);
    setTimeout(() => setNotice(''), 3000);
  };

  const publish = async (p: DbPost) => {
    await aFetch('/api/admin/blog', { method: 'PATCH', body: JSON.stringify({ id: p.id, published: !p.published }) });
    await load();
  };

  const del = async (id: string) => {
    if (!confirm('Delete this post? This cannot be undone.')) return;
    await aFetch('/api/admin/blog', { method: 'DELETE', body: JSON.stringify({ id }) });
    await load();
  };

  // ⏹ There was a "Copy cover photos onto our storage" button here, and the
  // route behind it, until 2026-09-28. It repaired the BACKLOG — articles
  // stored before the ingest started copying hero images — and the owner ran
  // it and reported the backlog cleared ("I already copied the images can we
  // now remove the button"). It is gone rather than left in place because a
  // control that does nothing on every press is a control whose next failure
  // nobody believes. The two paths that replaced it are both automatic or
  // per-article: the ingest copies every new cover itself, and `ImageField`
  // warns on a picture we cannot serve and offers to copy that one. Recover it
  // from `8b94557` if a bulk run is ever needed again.

  const set = (k: keyof DbPost, v: unknown) => setEditing(e => e ? { ...e, [k]: v } : e);

  if (editing) {
    return (
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
          <button className="btn btn-ghost btn-sm" onClick={cancel}>← Back</button>
          <h2 style={{ fontSize: 20 }}>{isNew ? 'New article' : 'Edit article'}</h2>
        </div>
        <div className="card" style={{ padding: 28, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {isNew && <Field label="URL slug (no spaces, e.g. my-article-title)" value={editing.id || ''} onChange={v => set('id', v)} placeholder="my-article-title" />}
          <Field label="Title" value={editing.title || ''} onChange={v => set('title', v)} placeholder="Article title" />
          <Field label="Excerpt (short summary, shown on blog list)" value={editing.excerpt || ''} onChange={v => set('excerpt', v)} textarea />
          {/* Article image. Same uploader as products, scoped to the `blog`
              permission so a blog-only admin can use it and a products-only one
              can't. Left empty, the post falls back to the id-keyed map in
              src/lib/blogImages.ts and then to a default photo, so an article
              is never a grey box. */}
          <ImageField
            label="Article image (shown on the blog list and at the top of the article)"
            scope="blog"
            placeholder="/photos/car-red-pouch.webp"
            value={editing.img || ''}
            productId={editing.id}
            onChange={v => set('img', v)}
          />
          <Field label="Article body (HTML — use &lt;p&gt;, &lt;h2&gt;, &lt;ul&gt;, &lt;blockquote&gt; tags)" value={editing.body || ''} onChange={v => set('body', v)} textarea placeholder="<p>Write your article here…</p>" />
          <div className="grid-3col-cart">
            <Field label="Category" value={editing.cat || ''} onChange={v => set('cat', v)} placeholder="Science" />
            <Field label="Read time" value={editing.read_time || ''} onChange={v => set('read_time', v)} placeholder="5 min" />
            <Field label="Date (display)" value={editing.date_label || ''} onChange={v => set('date_label', v)} placeholder="Jun 2026" />
          </div>
          <div style={{ display: 'flex', gap: 24 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={editing.published ?? false} onChange={e => set('published', e.target.checked)} style={{ width: 15, height: 15, accentColor: 'var(--forest)' }} />
              <span style={{ fontSize: 14 }}>Published (visible on site)</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={editing.featured ?? false} onChange={e => set('featured', e.target.checked)} style={{ width: 15, height: 15, accentColor: 'var(--forest)' }} />
              <span style={{ fontSize: 14 }}>Featured (shown large at top)</span>
            </label>
          </div>
          {notice && <p style={{ color: notice.startsWith('Error') ? 'var(--warn)' : 'var(--forest)', fontSize: 13 }}>{notice}</p>}
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save article'}</button>
            <button className="btn btn-ghost" onClick={cancel}>Cancel</button>
          </div>
        </div>
        <div className="card" style={{ padding: 16, marginTop: 16, background: 'var(--sage-tint)', border: 'none' }}>
          <p style={{ fontSize: 13, color: 'var(--ink-3)', lineHeight: 1.5 }}>
            <strong style={{ color: 'var(--ink-2)' }}>HTML tips:</strong> Use <code style={{ background: 'var(--paper-2)', padding: '1px 5px', borderRadius: 3 }}>&lt;p&gt;paragraph&lt;/p&gt;</code> for paragraphs, <code style={{ background: 'var(--paper-2)', padding: '1px 5px', borderRadius: 3 }}>&lt;h2&gt;heading&lt;/h2&gt;</code> for sections, <code style={{ background: 'var(--paper-2)', padding: '1px 5px', borderRadius: 3 }}>&lt;strong&gt;bold&lt;/strong&gt;</code> for bold text.
          </p>
        </div>
      </div>
    );
  }

  const bq = bsearch.trim().toLowerCase();
  const vPosts = posts.filter(p => {
    if (bfilter === 'published' && !p.published) return false;
    if (bfilter === 'draft' && p.published) return false;
    if (bq && !`${p.title} ${p.id}`.toLowerCase().includes(bq)) return false;
    return true;
  });
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h2 style={{ fontSize: 20 }}>Blog posts <span style={{ fontSize: 14, color: 'var(--ink-3)', fontWeight: 400 }}>({posts.length})</span></h2>
        <button className="btn btn-primary btn-sm" onClick={startNew}>+ New article</button>
      </div>
      {notice && <p style={{ color: 'var(--forest)', marginBottom: 12, fontSize: 13 }}>{notice}</p>}
      <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <input value={bsearch} onChange={e => setBsearch(e.target.value)} placeholder="Search title…" style={FBAR_INPUT} />
        <select value={bsort} onChange={e => setBsort(e.target.value as typeof bsort)} style={FBAR_SELECT}><option value="default">Default order</option><option value="title">Title A–Z</option></select>
        {(['all', 'published', 'draft'] as const).map(f => (
          <button key={f} onClick={() => setBfilter(f)} style={fbarChip(bfilter === f)}>{f === 'all' ? 'All' : f === 'published' ? 'Published' : 'Draft'}</button>
        ))}
      </div>
      {loading ? <p style={{ color: 'var(--ink-3)' }}>Loading…</p> : (
        <div className="card" style={{ overflow: 'hidden' }}>
          {vPosts.length === 0 && <div style={{ padding: '48px', textAlign: 'center', color: 'var(--ink-3)' }}>No posts match.</div>}
          {[...vPosts].sort((a, b) => bsort === 'title' ? a.title.localeCompare(b.title) : (a.sort_order - b.sort_order)).map((p, i) => (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 20px', borderTop: i ? '1px solid var(--line-2)' : 'none' }}>
              {/* The picture the post will actually publish with, resolved the
                  same way the site resolves it — so a row never shows a blank
                  square for one of the six posts whose image comes from the
                  id-keyed map rather than the database.
                  Plain <img> for the same reason as ImageField's preview: the
                  path can be pasted, and next/image throws for a host missing
                  from remotePatterns, which would blank the whole panel. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={blogImage(p.id, p.img)} alt="" style={{ width: 48, height: 32, flexShrink: 0, objectFit: 'cover', borderRadius: 'var(--r-sm)', background: 'var(--sage-tint)' }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.title}</div>
                <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>{p.cat} · {p.date_label}</div>
              </div>
              <span style={{ fontSize: 11, padding: '3px 8px', borderRadius: 4, fontFamily: 'var(--mono)', flexShrink: 0, background: p.published ? 'var(--sage-tint)' : 'var(--paper-2)', color: p.published ? 'var(--forest-deep)' : 'var(--ink-4)' }}>
                {p.published ? 'Published' : 'Draft'}
              </span>
              {p.featured && <span style={{ fontSize: 11, padding: '3px 8px', borderRadius: 4, fontFamily: 'var(--mono)', flexShrink: 0, background: 'var(--warn-bg)', color: 'var(--warn)' }}>Featured</span>}
              <button className="btn btn-ghost btn-sm" onClick={() => publish(p)} style={{ flexShrink: 0, fontSize: 12 }}>
                {p.published ? 'Unpublish' : 'Publish'}
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => startEdit(p)} style={{ flexShrink: 0 }}>Edit</button>
              <button onClick={() => del(p.id)} style={{ padding: '6px', color: 'var(--ink-4)', flexShrink: 0 }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Shown in place of a section that threw, instead of the blank page the whole
 * panel used to become. Names the tab because the person reading it is usually
 * the owner rather than a developer, and "Reports isn't loading" is a far more
 * useful thing to be able to report than "the admin is broken".
 */
function SectionError({ tab }: { tab: string }) {
  return (
    <div className="card" style={{ padding: 40, textAlign: 'center', border: '1px solid var(--line)' }}>
      <h2 style={{ fontSize: 18, marginBottom: 8 }}>This section couldn&apos;t load</h2>
      <p style={{ fontSize: 14, color: 'var(--ink-3)', lineHeight: 1.55, maxWidth: 420, margin: '0 auto 18px' }}>
        Something went wrong rendering <strong>{tab}</strong>. The rest of the admin
        panel still works — pick another tab in the sidebar. If it keeps happening,
        check <code>error_log</code> in Supabase and mention the tab name.
      </p>
      <button className="btn btn-ghost btn-sm" onClick={() => location.reload()}>Reload</button>
    </div>
  );
}

/**
 * Shown when a tab is reached that this account is not allowed to see.
 *
 * Reachable only by typing or following a hash — the sidebar already hides what
 * you can't open. It exists so that lands on an explanation rather than a blank
 * panel, and so the *reason* is stated: Shipping and Errors are deliberately not
 * part of the owner's admin, which otherwise reads as something being broken.
 */
function SectionDenied({ tab, hasAny }: { tab: string; hasAny: boolean }) {
  // ⚠️ Deliberately says nothing about WHY, and nothing about a developer role.
  // The owner reaches this by typing /admin#shipping, and an explanation naming
  // a second login is exactly the thing that must not appear on a screen they
  // can open. A section they cannot use should read as one that isn't there.
  //
  // 🔴 `hasAny` exists because "Pick one from the sidebar" was an instruction
  // the screen gave no way to follow. An account created with NO sections — the
  // obvious path through Add user until 2026-09-24 — signs in, lands here, and
  // the sidebar it is pointing at is empty. That is the Square note-field
  // failure in the admin: copy telling somebody to do something the page does
  // not let them do reads as the panel being broken.
  //
  // ⚠️ The branch is on whether THIS account has any section at all, which is a
  // fact about their own access and reveals nothing. The owner holds fourteen,
  // so they never see this wording and the concealment above is untouched.
  return (
    <div className="card" style={{ padding: 40, textAlign: 'center', border: '1px solid var(--line)' }}>
      <h2 style={{ fontSize: 18, marginBottom: 8 }}>Nothing here</h2>
      <p style={{ fontSize: 14, color: 'var(--ink-3)', lineHeight: 1.55, maxWidth: 460, margin: '0 auto' }}>
        {hasAny
          ? <>This account has no <strong>{tab}</strong> section. Pick one from the sidebar.</>
          : <>This account has no sections yet, so there is nothing to open. Ask whoever set it up to give it access.</>}
      </p>
    </div>
  );
}

// ── Content Section ────────────────────────────────────────────────────────


// ── Shipping Section ───────────────────────────────────────────────────────
//
// Turning Shippo on has several independent failure points that all look the same
// to a customer — flat $12 shipping — so working out which one is wrong by trial
// and error means editing env vars, redeploying and filling out a checkout each
// time. This runs the same rate request the storefront sends and reports what
// came back.

/** Shippo returns 201 for a shipment POST, so "success" is any 2xx, not just 200. */

// Header and body MUST share this. Two copies of a grid template is how a table
// silently ends up with its headings over the wrong columns.
// The money columns use minmax() so an fr split can never squeeze them below
// their own content; the text ones are free to flex.
// EVERY track needs an explicit minimum, and none may be `auto`.
//
// A bare `1fr` resolves its minimum to `auto`, which is min-content — pure
// content width. The header and each body row are SEPARATE grid containers, so
// with content-dependent tracks each sizes its own columns and they land on
// different widths. That produced a drift growing along the row: ~25px by
// Amount, ~45px by Fulfilment. `auto` on Actions was the worst of it, measuring
// two buttons in the body against one word in the header.
//
// With minmax() throughout, track sizes depend only on this template and the
// container width, so the two grids cannot disagree.
/**
 * Did the order ship by something other than what the customer bought?
 *
 * `shipping_method` is "Carrier · Service" as sold; `carrier` is the carrier
 * name the label was actually bought from. Compared on the carrier alone,
 * because that is the part a substitution changes and the part the customer's
 * shipped email names — a different service from the same carrier is a normal
 * outcome of re-quoting and not worth flagging.
 */
/**
 * Delivery status for one order, with a manual re-check.
 *
 * The daily cron keeps this current on its own; the button is for the moment
 * someone is actually looking at an order and wants an answer now rather than
 * tomorrow. It writes the result to the order, so a click and the cron leave the
 * row in the same state.
 */
/**
 * What the store emailed this customer about this order, and a way to send it
 * again.
 *
 * 🔴 Built 2026-09-18 after Kyle: *"still getting too many people not getting
 * their confirmation/tracking emails, can we look at using a different company
 * for sending out these emails"*. Nothing recorded which email reached which
 * customer, so "too many people" could not be turned into a list of who — and
 * without that list the two possible causes are indistinguishable: a provider
 * REFUSING the mail (which changing provider fixes) or a provider ACCEPTING it
 * and the message being filtered (which changing provider makes worse, because
 * a fresh sending domain starts with no reputation).
 *
 * 🔑 The `provider_id` is printed because it is the handle that looks the
 * message up in Resend, where delivered / bounced / complained is decided. A
 * row reading "sent" only means Resend took it; the id is where the trail
 * continues.
 *
 * ⚠️ It replaced a button that could re-send the SHIPPED email only. The other
 * two had no recovery at all: a customer who never got their receipt was told
 * to place the order again.
 */
function OrderEmails({ order }: { order: { order_number?: string | null; email?: string | null; fulfillment_status?: string | null; payment_status?: string | null } }) {
  const [rows, setRows] = useState<EmailLogRow[] | null>(null);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const orderNumber = order.order_number || '';

  const load = useCallback(async () => {
    if (!orderNumber) return;
    const res = await aFetch(`/api/admin/order-email?orderNumber=${encodeURIComponent(orderNumber)}`);
    const d = await res.json().catch(() => ({}));
    // ⚠️ A missing table and an empty trail must not read the same. Shown as
    // "no emails were sent" — the exact conclusion this panel exists to test —
    // an unapplied migration would have somebody re-sending mail the customer
    // already has.
    setNeedsMigration(!!d.needsMigration);
    setRows(Array.isArray(d.emails) ? d.emails : []);
  }, [orderNumber]);

  useEffect(() => { void load(); }, [load]);

  const resend = async (kind: OrderEmailKind) => {
    if (busy) return;
    setBusy(kind); setNotice('');
    const res = await aFetch('/api/admin/order-email', {
      method: 'POST',
      body: JSON.stringify({ orderNumber, kind }),
    });
    // aFetch does not throw on a 4xx, and reporting a send the provider refused
    // as done is the whole failure this panel exists to undo.
    const d = await res.json().catch(() => ({}));
    setBusy('');
    setNotice(res.ok ? `Sent ${EMAIL_KIND_LABELS[kind].toLowerCase()} to ${d.to || order.email}` : (d.error || 'Could not send it.'));
    if (res.ok) void load();
  };

  const when = (t: string) => new Date(t).toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

  return (
    <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
      <div style={{ fontSize: 11, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--ink-4)', marginBottom: 8 }}>Emails</div>

      {needsMigration && (
        <div style={{ fontSize: 11.5, color: 'var(--warn)', marginBottom: 8 }}>
          The email log table isn&rsquo;t there yet — run <code>2026_09_email_log.sql</code>. Re-sending still works.
        </div>
      )}

      {rows === null ? (
        <div style={{ fontSize: 12, color: 'var(--ink-4)' }}>Loading…</div>
      ) : rows.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--ink-4)' }}>
          {needsMigration ? 'Not recorded yet.' : 'Nothing recorded for this order.'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 10 }}>
          {rows.map(r => (
            <div key={r.id} style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap', fontSize: 12 }}>
              <span style={{ color: r.status === 'sent' ? 'var(--ok)' : 'var(--forest)', fontWeight: 700 }}>
                {r.status === 'sent' ? '✓' : '✕'}
              </span>
              <span style={{ fontWeight: 600, color: 'var(--ink)' }}>{emailKindLabel(r.kind)}</span>
              <span style={{ color: 'var(--ink-3)' }}>{r.to_email}</span>
              <span style={{ color: 'var(--ink-4)' }}>{when(r.created_at)}</span>
              {/* The Resend handle. Printed rather than linked: Resend's
                  dashboard URL is not part of any contract we control, and a
                  link that 404s reads worse than an id somebody can paste. */}
              {r.provider_id && <span style={{ fontFamily: 'monospace', fontSize: 10.5, color: 'var(--ink-4)' }}>{r.provider_id}</span>}
              {r.error && <span style={{ color: 'var(--forest)', fontSize: 11.5 }}>{r.error}</span>}
            </div>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        {ORDER_EMAIL_KINDS.map(kind => (
          <button
            key={kind}
            className="btn btn-ghost btn-sm"
            style={{ fontSize: 11.5, padding: '4px 10px' }}
            disabled={!!busy}
            onClick={() => resend(kind)}
            title={`Send the ${EMAIL_KIND_LABELS[kind].toLowerCase()} email to ${order.email || 'the customer'} again`}
          >
            {busy === kind ? 'Sending…' : `✉ ${EMAIL_KIND_LABELS[kind]}`}
          </button>
        ))}
      </div>
      {notice && (
        <div style={{ marginTop: 6, fontSize: 11.5, color: notice.startsWith('Sent') ? 'var(--ok)' : 'var(--warn)' }}>{notice}</div>
      )}
    </div>
  );
}

function DeliveryStatus({ order }: { order: { id: string; delivery_status?: string | null; delivery_detail?: string | null; delivery_checked_at?: string | null } }) {
  const [status, setStatus] = useState(order.delivery_status || '');
  const [detail, setDetail] = useState(order.delivery_detail || '');
  const [checkedAt, setCheckedAt] = useState(order.delivery_checked_at || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const check = async () => {
    setBusy(true); setErr('');
    try {
      const res = await aFetch('/api/admin/shipping', {
        method: 'POST', body: JSON.stringify({ action: 'track', orderId: order.id }),
      });
      const b = await res.json().catch(() => ({}));
      // aFetch does not throw on 4xx/5xx, so res.ok has to be checked or a
      // rejected request renders as a successful "unknown".
      if (!res.ok) { setErr(b.error || 'Could not check.'); return; }
      if (b.error) setErr(b.error);
      if (b.status) {
        setStatus(b.status);
        setDetail(b.detail || '');
        setCheckedAt(new Date().toISOString());
      }
    } catch {
      setErr('Could not reach the server.');
    } finally {
      setBusy(false);
    }
  };

  const meta = status ? TRACKING_LABELS[status as TrackingStatus] : undefined;

  return (
    <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--line-2)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 11, fontFamily: 'var(--mono)', letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--ink-3)' }}>
          Delivery
        </span>
        <span style={{ fontSize: 12.5, fontWeight: meta?.alert ? 700 : 600, color: meta?.alert ? 'var(--warn)' : 'var(--ink)' }}>
          {/* A status we do not have a label for still renders as itself rather
              than as blank — a missing key here would otherwise print nothing
              and read as "not checked". */}
          {meta ? meta.label : status || 'Not checked yet'}
        </span>
        <button className="btn btn-ghost btn-sm" style={{ fontSize: 11.5, padding: '3px 10px' }} onClick={check} disabled={busy}>
          {busy ? 'Checking…' : 'Check delivery'}
        </button>
      </div>
      {detail && status !== 'delivered' && (
        <div style={{ fontSize: 11.5, color: 'var(--ink-4)', marginTop: 3 }}>{detail}</div>
      )}
      {checkedAt && (
        <div style={{ fontSize: 11, color: 'var(--ink-4)', marginTop: 2 }}>
          Checked {new Date(checkedAt).toLocaleString('en-CA')}
        </div>
      )}
      {err && <div style={{ fontSize: 11.5, color: 'var(--warn)', marginTop: 3 }}>{err}</div>}
    </div>
  );
}

function shippedDiffers(o: { carrier?: string; shipping_method?: string | null }): boolean {
  if (!o.carrier || !o.shipping_method) return false;
  const sold = o.shipping_method.split('·')[0].trim().toLowerCase();
  return sold !== o.carrier.trim().toLowerCase();
}

const ORDER_COLS =
  // Leading 22px track for the bulk-selection checkbox. Fixed, not fr: it holds
  // one control of a known size, and giving it a share of the free space would
  // steal width from the Customer column, which is the one that truncates first.
  '22px minmax(0, 1.05fr) minmax(0, 0.85fr) minmax(0, 1.6fr)'
  + ' minmax(88px, 0.7fr) minmax(88px, 0.7fr) minmax(64px, 0.5fr) minmax(92px, 0.7fr)'
  + ' minmax(84px, 0.7fr) minmax(0, 0.95fr) minmax(92px, 0.9fr) minmax(124px, 1.05fr) 168px';

const ORDER_TABLE_VARS = tableVars(ORDER_COLS, 1314);
const PROMO_TABLE_VARS = tableVars('1.2fr 0.8fr 0.8fr 0.8fr 1fr 1fr 0.9fr auto', 700);
const CUSTOMER_TABLE_VARS = tableVars('auto 2fr 1fr 1fr 1fr 0.8fr 0.8fr 1fr', 800);
const SUBSCRIBER_TABLE_VARS = tableVars('auto 1fr auto', 420);

// Headings were the one part of the row with no overflow handling, so a long one
// ("ORDER AMOUNT") spilled out of its column and read as misalignment.
const ORDER_TH: React.CSSProperties = {
  minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
};
const ORDER_TH_NUM: React.CSSProperties = { ...ORDER_TH, textAlign: 'right' };

/**
 * One right-aligned money cell, contained so it can't bleed into its neighbour.
 *
 * `detail` marks it as part of the breakdown, which the phone card drops — the
 * expander shows all of it, and five extra labelled lines is what stops a card
 * being scannable. See `.admin-td-detail`.
 */
function MoneyCell({ v, detail }: { v?: number | null; detail?: boolean }) {
  const n = Number(v);
  const has = Number.isFinite(n) && n !== 0;
  return (
    <span className={detail ? 'admin-td-detail' : undefined} style={{
      textAlign: 'right', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis',
      whiteSpace: 'nowrap', fontSize: 12.5, color: has ? 'var(--ink-2)' : 'var(--ink-4)',
    }}>
      {has ? `$${n.toFixed(2)}` : '—'}
    </span>
  );
}

/** Coupon + loyalty taken off this order, as a positive number. */
function reduced(o: { discount_amount?: number; points_discount?: number | null }) {
  return (Number(o.discount_amount) || 0) + (Number(o.points_discount) || 0);
}

/** The row's arithmetic in words, for the Total tooltip. */
function orderSumLabel(o: {
  subtotal?: number; shipping?: number; tax?: number; total: number;
  discount_amount?: number; points_discount?: number | null;
}) {
  const m = (v?: number | null) => `$${(Number(v) || 0).toFixed(2)}`;
  const less = reduced(o) > 0 ? ` − discounts ${m(reduced(o))}` : '';
  return `Order amount ${m(o.subtotal)} + shipping ${m(o.shipping)} + tax ${m(o.tax)}${less} = ${m(o.total)}`;
}

function whenPromo(iso: string | null, blank: string): string {
  if (!iso) return blank;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return blank;
  return d.toLocaleString('en-CA', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/**
 * Five states need five treatments. A plain active/inactive Badge was fine for
 * two, but it reported a scheduled code and a used-up one both as live — the
 * status column agreed with the switch rather than with the checkout.
 */
const PROMO_STATE_STYLE: Record<PromoState, { background: string; color: string }> = {
  active:      { background: 'var(--sage-tint)', color: 'var(--forest-deep)' },
  scheduled:   { background: 'var(--warn-bg)',   color: 'var(--warn)' },
  expired:     { background: 'var(--paper-2)',   color: 'var(--ink-3)' },
  'used-up':   { background: 'var(--paper-2)',   color: 'var(--ink-3)' },
  disabled:    { background: '#fce8e8',          color: '#c0392b' },
};

interface DiscountCode {
  id: string; code: string; type: 'percent' | 'fixed'; value: number;
  active: boolean; max_uses: number | null; uses_count: number; created_at: string;
  // Both ends of the live window. NULL starts_at = live now, NULL expires_at =
  // never ends, so every code that predates the schedule column is unaffected.
  starts_at: string | null; expires_at: string | null;
  login_required?: boolean; per_account_limit?: number | null;
  /** Products this code may discount. NULL/empty = the whole order. */
  product_ids?: string[] | null;
  /** Smallest order subtotal the code works on. NULL = no minimum. */
  min_order?: number | null;
  /** Hard ceiling in dollars on the saving. NULL = no ceiling. */
  max_discount?: number | null;
  /** Refuse to stack on a product that is already on sale. */
  exclude_sale?: boolean;
}

const BLANK_CODE: Partial<DiscountCode> = { code: '', type: 'percent', value: 10, active: true, max_uses: null, starts_at: null, expires_at: null, login_required: true, per_account_limit: 1, product_ids: [], min_order: null, max_discount: null, exclude_sale: false };

/**
 * The Black Friday banner's on/off switch (2026-11-28). The banner sits under
 * the red notice on every page; switching it off here hides it within about a
 * minute, no deploy. `null` = the setting could not be read, so no toggle is
 * offered (a guessed state saved back would flip it over a blip).
 */
function SaleBannerCard() {
  const [on, setOn] = useState<boolean | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    aFetch('/api/admin/sale-banner').then(r => (r.ok ? r.json() : { enabled: null }))
      .then(d => setOn(typeof d.enabled === 'boolean' ? d.enabled : null))
      .catch(() => setOn(null));
  }, []);
  if (on === undefined) return null;
  const toggle = async () => {
    if (typeof on !== 'boolean') return;
    const next = !on;
    if (!next && !confirm('Hide the Black Friday banner from the whole site?')) return;
    setBusy(true); setMsg('');
    try {
      // aFetch does not throw on a 4xx: a switch showing "Off" while the server
      // refused the write is a banner still on every page.
      const r = await aFetch('/api/admin/sale-banner', { method: 'PATCH', body: JSON.stringify({ enabled: next }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.ok) { setOn(next); setMsg(next ? 'Switched on' : 'Switched off — gone from the site within a minute'); }
      else setMsg(d.error || `Could not save (HTTP ${r.status})`);
    } catch { setMsg('Could not reach the server'); }
    setBusy(false);
  };
  return (
    <div className="card" style={{
      padding: '12px 16px', marginBottom: 20, display: 'flex', alignItems: 'center',
      justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
      background: on === false ? 'var(--paper-2)' : undefined,
    }}>
      <div style={{ fontSize: 13.5, color: 'var(--ink-2)' }}>
        <strong>Black Friday banner</strong>{' — '}
        {on === null ? "couldn't read the setting — reload to try again."
          : on ? 'On: showing under the red notice on every page.'
          : 'Off: hidden from the site.'}
        {msg && <span style={{ marginLeft: 8, color: 'var(--ink-3)' }}>{msg}</span>}
      </div>
      {on !== null && (
        <button className={'btn btn-sm ' + (on ? 'btn-ghost' : 'btn-primary')} disabled={busy} onClick={toggle}>
          {busy ? 'Saving…' : on ? 'Turn off' : 'Turn on'}
        </button>
      )}
    </div>
  );
}

function PromotionsSection() {
  const [codes, setCodes] = useState<DiscountCode[]>([]);
  // For the product picker. Read from /api/products so a product added through
  // this panel is pickable without a deploy — the FEATURED_IDS mistake.
  const [catalog, setCatalog] = useState<{ id: string; name: string }[]>([]);
  const [csearch, setCsearch] = useState('');
  const [cfilter, setCfilter] = useState<'all' | 'active' | 'scheduled' | 'expired'>('all');
  const [csort, setCsort] = useState<'new' | 'used'>('new');
  // The popup mints one single-use WELCOME- code per signup, so these grow by
  // one a subscriber and would bury the codes the owner actually manages. Hidden
  // by default behind one chip that also says how many were redeemed — the
  // only figure about them worth reading at a glance.
  const [showWelcome, setShowWelcome] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<Partial<DiscountCode>>(BLANK_CODE);
  /**
   * The code being edited, or null when creating one.
   *
   * 🔴 Added 2026-09-17. Until now the only way to change a live code was to
   * delete it and make a new one — which loses `uses_count` and, because
   * `coupon_redemptions` references a code by its TEXT rather than by id, also
   * loses every "one per account" record against it. So the customers who had
   * already used it could use it again. Editing MOJITO15 to scope it to its own
   * products had no safe route at all.
   */
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await aFetch('/api/admin/discount-codes');
      const d = await res.json();
      setCodes(d.codes || []);
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    // Failure is not fatal: the picker falls back to "every product", which is
    // the behaviour every code had before this existed.
    fetch('/api/products')
      .then(r => r.json())
      .then(d => setCatalog((d.products || []).map((p: { id: string; name: string }) => ({ id: p.id, name: p.name }))))
      .catch(() => {});
  }, []);

  const setF = (k: keyof DiscountCode, v: unknown) => setForm(f => ({ ...f, [k]: v }));

  const startNewCode = () => { setEditingId(null); setForm(BLANK_CODE); setShowForm(true); setNotice(''); };
  const startEditCode = (c: DiscountCode) => {
    // Copied, not referenced — editing the row in place would rewrite the table
    // under the reader while they typed, and Cancel would have nothing to
    // restore from.
    setEditingId(c.id);
    setForm({ ...c, product_ids: c.product_ids ?? [] });
    setShowForm(true);
    setNotice('');
  };
  const closeForm = () => { setShowForm(false); setEditingId(null); setForm(BLANK_CODE); };

  const scoped = form.product_ids ?? [];
  const toggleProduct = (id: string) => setF(
    'product_ids',
    scoped.includes(id) ? scoped.filter(x => x !== id) : [...scoped, id],
  );

  const save = async () => {
    if (!form.code?.trim()) { setNotice('Code is required.'); return; }
    // Caught here rather than left to the server: a window that ends before it
    // starts is rejected as expired for its whole life while the list shows it
    // as Scheduled, so nothing ever tells you the code is dead.
    const windowError = promoWindowError(form.starts_at ?? null, form.expires_at ?? null);
    if (windowError) { setNotice('Error: ' + windowError); return; }
    // 🔴 Strict, and NOT parseFloat — the same reason validateLoyaltySettings
    // and validateSalePercent refuse it. `parseFloat('100%')` is 100 and
    // `Number('1e3')` is 1000: both are finite, both pass a lazy check, and
    // neither is a number anybody typed. A wrong minimum here silently locks a
    // live code out of every order, or opens it on all of them.
    const minRaw = String(form.min_order ?? '').trim();
    if (minRaw && !/^\d*\.?\d+$/.test(minRaw)) {
      setNotice('Error: minimum order must be a plain number, like 100 or 99.99.');
      return;
    }
    if (minRaw && Number(minRaw) <= 0) {
      setNotice('Error: leave the minimum blank rather than setting it to zero.');
      return;
    }
    // Same strictness, same reason: a ceiling that silently reads as something
    // else is money either given away or withheld on every order.
    const capRaw = String(form.max_discount ?? '').trim();
    if (capRaw && !/^\d*\.?\d+$/.test(capRaw)) {
      setNotice('Error: maximum discount must be a plain number, like 20 or 19.99.');
      return;
    }
    if (capRaw && Number(capRaw) <= 0) {
      setNotice('Error: leave the maximum blank rather than setting it to zero — zero would discount nothing.');
      return;
    }
    setSaving(true);
    const payload = {
      code: form.code.toUpperCase().trim(),
      type: form.type,
      value: Number(form.value),
      active: form.active ?? true,
      max_uses: form.max_uses ? Number(form.max_uses) : null,
      starts_at: form.starts_at || null,
      expires_at: form.expires_at || null,
      login_required: form.login_required !== false,
      per_account_limit: form.login_required !== false ? 1 : null,
      // 🔴 Always an ARRAY, never undefined. JSON.stringify drops undefined
      // keys, so clearing the last product would appear to save and change
      // nothing — the clearableFields.test.ts rule.
      product_ids: form.product_ids?.length ? form.product_ids : [],
      // NULL, never undefined — JSON.stringify drops undefined keys, so
      // clearing the minimum would appear to save and change nothing
      // (clearableFields.test.ts). Null is what "no minimum" means in the DB.
      min_order: minRaw ? Number(minRaw) : null,
      max_discount: capRaw ? Number(capRaw) : null,
      exclude_sale: form.exclude_sale === true,
    };
    // 🔴 On an edit the CODE ITSELF is never sent. `coupon_redemptions` records a
    // redemption against the code's TEXT, not its id, so renaming a live code
    // orphans every one of those rows — the per-account limit silently stops
    // applying and customers who already used it can use it again. Same reason
    // a product's id is read-only after creation. The field is disabled in the
    // form; this is the rule behind it.
    const body = editingId
      ? { id: editingId, ...payload, code: undefined }
      : payload;
    const res = await aFetch('/api/admin/discount-codes', {
      method: editingId ? 'PATCH' : 'POST',
      body: JSON.stringify(body),
    });
    const d = await res.json();
    // aFetch does not throw on a 4xx, so the response is read before claiming
    // anything — a rejected save that reported success would send the owner off
    // believing a code was scoped when it still applied to everything.
    if (!res.ok || d.error) {
      setNotice('Error: ' + (d.error || 'that did not save'));
    } else {
      setNotice(editingId ? 'Code updated!' : 'Code created!');
      closeForm();
      await load();
    }
    setSaving(false);
    setTimeout(() => setNotice(''), 3000);
  };

  const toggle = async (c: DiscountCode) => {
    await aFetch('/api/admin/discount-codes', { method: 'PATCH', body: JSON.stringify({ id: c.id, active: !c.active }) });
    await load();
  };

  const del = async (id: string) => {
    if (!confirm('Delete this discount code?')) return;
    await aFetch('/api/admin/discount-codes', { method: 'DELETE', body: JSON.stringify({ id }) });
    await load();
  };

  const cq = csearch.trim().toLowerCase();
  // One rule, shared with the status badge and with validateDiscount. The
  // expiry test used to be recomputed inline here, so the chip and the checkout
  // could disagree — and with a start date there are four states, not two.
  const welcomeCodes = codes.filter(c => isWelcomeCode(c.code));
  const welcomeUsed = welcomeCodes.filter(c => c.uses_count > 0).length;
  const vCodes = codes.filter(c => {
    if (isWelcomeCode(c.code) !== showWelcome) return false;
    const state = promoState(c);
    if (cfilter === 'active' && state !== 'active') return false;
    if (cfilter === 'scheduled' && state !== 'scheduled') return false;
    if (cfilter === 'expired' && state !== 'expired') return false;
    if (cq && !c.code.toLowerCase().includes(cq)) return false;
    return true;
  });
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h2 style={{ fontSize: 20 }}>Promotions</h2>
        <div style={{ display: 'flex', gap: 10 }}>
          {notice && <span style={{ fontSize: 13, color: notice.startsWith('Error') ? 'var(--warn)' : 'var(--forest)', padding: '8px 0' }}>{notice}</span>}
          <button className="btn btn-ghost btn-sm" onClick={load}>Refresh</button>
          {!showForm && <button className="btn btn-primary btn-sm" onClick={startNewCode}>+ New code</button>}
        </div>
      </div>

      <SaleBannerCard />

      {showForm && (
        <div className="card" style={{ padding: 24, marginBottom: 24 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 18 }}>
            {editingId ? `Edit ${form.code}` : 'New discount code'}
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 14 }}>
            {/* 🔴 Read-only once the code exists. `coupon_redemptions` files a
                redemption under the code's TEXT, with no foreign key, so
                renaming a live code orphans every record of who has used it —
                the per-account limit stops applying and anyone who already
                redeemed it can redeem it again. Same rule, and the same reason,
                as a product's id being fixed after creation. */}
            {editingId ? (
              <label style={{ display: 'block' }}>
                <span style={{ fontSize: 12, color: 'var(--ink-3)', display: 'block', marginBottom: 4 }}>Code</span>
                <input
                  value={form.code || ''}
                  readOnly
                  style={{ width: '100%', padding: '10px 14px', fontFamily: 'var(--mono)', fontSize: 14, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper-2)', color: 'var(--ink-3)' }}
                />
                <span style={{ fontSize: 11.5, color: 'var(--ink-3)', display: 'block', marginTop: 4 }}>
                  A code cannot be renamed — it would lose the record of who has already used it. To use a different word, create a new code.
                </span>
              </label>
            ) : (
              <Field label="Code (auto-uppercased)" value={form.code || ''} onChange={v => setF('code', v)} placeholder="SAVE10" />
            )}
            <label style={{ display: 'block' }}>
              <span style={{ fontSize: 12, color: 'var(--ink-3)', display: 'block', marginBottom: 4 }}>Type</span>
              <select value={form.type || 'percent'} onChange={e => setF('type', e.target.value)} style={{ width: '100%', padding: '10px 14px', fontFamily: 'var(--sans)', fontSize: 14, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)' }}>
                <option value="percent">Percent off (%)</option>
                <option value="fixed">Fixed amount ($)</option>
              </select>
            </label>
            <Field label={form.type === 'fixed' ? 'Discount amount ($)' : 'Discount (%)'} value={String(form.value || '')} onChange={v => setF('value', v)} placeholder={form.type === 'fixed' ? '5.00' : '10'} />
            <Field label="Max uses (blank = unlimited)" value={form.max_uses ? String(form.max_uses) : ''} onChange={v => setF('max_uses', v || null)} placeholder="e.g. 100" />
            {/* Spend-this-much-to-use-it. The column and the checkout check have
                existed since 2026-08-26 — `validateDiscount` refuses the code
                below this figure — but there was no way to SET it, so the rule
                could only ever be applied by writing SQL by hand. */}
            <Field
              label="Minimum order (blank = none)"
              value={form.min_order === null || form.min_order === undefined ? '' : String(form.min_order)}
              onChange={v => setF('min_order', v === '' ? null : v)}
              placeholder="e.g. 100"
            />
            {/* 🔴 The worst case of a percentage, made explicit. 15% is $4.50 on
                a three-pack and $420 on a $2,800 order of Spearmint — the same
                tick, two orders of magnitude apart. */}
            <Field
              label="Max discount $ (blank = no cap)"
              value={form.max_discount === null || form.max_discount === undefined ? '' : String(form.max_discount)}
              onChange={v => setF('max_discount', v === '' ? null : v)}
              placeholder="e.g. 20"
            />
            {/* Both ends of the window, as datetime-local rather than date.
                The old field was a bare `type="date"`, whose YYYY-MM-DD value
                went into a timestamptz as midnight UTC — so a code set to expire
                on 31 August actually stopped working at 5pm on the 30th here.
                A time you can see and set is the fix; toLocalInput /
                fromLocalInput keep the round trip in the operator's own clock. */}
            <label style={{ display: 'block' }}>
              <span style={{ fontSize: 12, color: 'var(--ink-3)', display: 'block', marginBottom: 4 }}>Starts (blank = right away)</span>
              <input type="datetime-local" value={toLocalInput(form.starts_at)} onChange={e => setF('starts_at', fromLocalInput(e.target.value))}
                style={{ width: '100%', padding: '10px 14px', fontFamily: 'var(--sans)', fontSize: 14, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)' }} />
            </label>
            <label style={{ display: 'block' }}>
              <span style={{ fontSize: 12, color: 'var(--ink-3)', display: 'block', marginBottom: 4 }}>Ends (blank = never)</span>
              <input type="datetime-local" value={toLocalInput(form.expires_at)} onChange={e => setF('expires_at', fromLocalInput(e.target.value))}
                style={{ width: '100%', padding: '10px 14px', fontFamily: 'var(--sans)', fontSize: 14, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)' }} />
            </label>
          </div>
          <p style={{ fontSize: 12, color: 'var(--ink-3)', margin: '10px 0 0' }}>
            Times are your own local time, to the minute. A code with a start date can be created now and
            will not work until then, so the sale can be set up in advance.
            {promoWindowError(form.starts_at ?? null, form.expires_at ?? null) && (
              <strong style={{ color: 'var(--warn)', display: 'block', marginTop: 4 }}>
                {promoWindowError(form.starts_at ?? null, form.expires_at ?? null)}
              </strong>
            )}
          </p>
          {/* 🔴 Which products the code may discount. Added 2026-09-17: MOJITO15
              was named after one product and took its percentage off the whole
              order, because there was no way to say otherwise. Nothing ticked
              means the whole order, which is what every existing code does — so
              this is opt-in and cannot change a code that works today. */}
          <div style={{ marginTop: 18 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 4 }}>Applies to</div>
            <p style={{ fontSize: 12, color: 'var(--ink-3)', margin: '0 0 8px' }}>
              {scoped.length === 0
                ? 'Every product — the discount comes off the whole order.'
                : `Only the ${scoped.length} product${scoped.length === 1 ? '' : 's'} ticked below. The discount is worked out on those lines only, not on the rest of the order.`}
            </p>
            {catalog.length === 0 ? (
              <p style={{ fontSize: 12, color: 'var(--ink-3)', margin: 0 }}>Loading products…</p>
            ) : (
              <>
                {scoped.length > 0 && (
                  <button className="btn btn-ghost btn-sm" style={{ fontSize: 12, marginBottom: 8 }} onClick={() => setF('product_ids', [])}>
                    Clear — apply to everything
                  </button>
                )}
                {/* Capped and scrollable: 25 products would otherwise push the
                    Create button off the screen, and this form is already tall. */}
                <div style={{ maxHeight: 190, overflowY: 'auto', border: '1px solid var(--line-2)', borderRadius: 8, padding: '8px 12px' }}>
                  {catalog.map(p => (
                    <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '4px 0', cursor: 'pointer', fontSize: 13 }}>
                      <input type="checkbox" checked={scoped.includes(p.id)} onChange={() => toggleProduct(p.id)} />
                      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                    </label>
                  ))}
                </div>
              </>
            )}
          </div>
          {/* ⚠️ Says WHAT the minimum is measured against, because with a product
              scope there are now two plausible readings and they differ by a
              lot. It is the ORDER subtotal — everything in the cart, before any
              discount, shipping or tax — not the scoped part. "Spend $100, get
              15% off mojito" is the natural reading of a minimum and is what
              `validateDiscount` does. */}
          {form.min_order ? (
            <p style={{ fontSize: 12, color: 'var(--ink-3)', margin: '10px 0 0' }}>
              The customer needs <strong>${Number(form.min_order || 0).toFixed(2)}</strong> of products in the cart
              before this code works — counted across the whole order, before discounts, shipping and tax
              {scoped.length > 0 ? ', even though the discount itself only comes off the products ticked above' : ''}.
            </p>
          ) : null}
          {/* 🔴 Codes STACK on a product sale by default: packPrice applies
              sale_percent first and the code then takes its cut of the reduced
              figure, so a 15% code on a 20% sale is 32% off and nothing adds
              those together on any screen. Off by default because stacking is
              what every existing code does and some promotions want it. */}
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginTop: 16, cursor: 'pointer', fontSize: 13.5 }}>
            <input type="checkbox" checked={form.exclude_sale === true} onChange={e => setF('exclude_sale', e.target.checked)} style={{ marginTop: 3 }} />
            <span><strong>Don&rsquo;t combine with sale items</strong> — products already reduced by a sale are skipped, so the two discounts can&rsquo;t compound.</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginTop: 16, cursor: 'pointer', fontSize: 13.5 }}>
            <input type="checkbox" checked={form.login_required !== false} onChange={e => setF('login_required', e.target.checked)} style={{ marginTop: 3 }} />
            <span><strong>One-time use per account</strong> — customer must be signed in; blocks reuse even if they change their name or tweak their email.</span>
          </label>
          <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
            <button className="btn btn-primary btn-sm" onClick={save} disabled={saving}>
              {saving ? 'Saving…' : editingId ? 'Save changes' : 'Create code'}
            </button>
            <button className="btn btn-ghost btn-sm" onClick={closeForm}>Cancel</button>
          </div>
        </div>
      )}

      {loading && <p style={{ color: 'var(--ink-3)' }}>Loading…</p>}
      {!loading && codes.length === 0 && !showForm && (
        <div className="card" style={{ padding: 48, textAlign: 'center', color: 'var(--ink-3)' }}>No promo codes yet. Create one above.</div>
      )}

      {codes.length > 0 && (
        <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
          <input value={csearch} onChange={e => setCsearch(e.target.value)} placeholder="Search code…" style={FBAR_INPUT} />
          <select value={csort} onChange={e => setCsort(e.target.value as typeof csort)} style={FBAR_SELECT}><option value="new">Newest</option><option value="used">Most used</option></select>
          {(['all', 'active', 'scheduled', 'expired'] as const).map(f => {
            // Scheduled only appears once something is scheduled — a chip that
            // can only ever filter to nothing is noise.
            if (f === 'scheduled' && !codes.some(c => promoState(c) === 'scheduled')) return null;
            return (
              <button key={f} onClick={() => setCfilter(f)} style={fbarChip(cfilter === f)}>
                {f === 'all' ? 'All' : f === 'active' ? 'Active' : f === 'scheduled' ? 'Scheduled' : 'Expired'}
              </button>
            );
          })}
          {welcomeCodes.length > 0 && (
            <button onClick={() => setShowWelcome(v => !v)} style={fbarChip(showWelcome)} aria-pressed={showWelcome}
              title="One single-use code per popup signup">
              {showWelcome ? '← Your codes' : `First-order codes (${welcomeCodes.length} · ${welcomeUsed} used)`}
            </button>
          )}
        </div>
      )}
      {vCodes.length > 0 && (
        <div className="card admin-table-wrap">
          <div className="admin-table" style={PROMO_TABLE_VARS}>
            <div className="admin-table-head" style={{ padding: '12px 20px', background: 'var(--paper-2)', fontSize: 11, fontFamily: 'var(--mono)', letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--ink-3)' }}>
              <span>Code</span><span>Type</span><span>Value</span><span>Uses</span><span>Starts</span><span>Ends</span><span>Status</span><span>Actions</span>
            </div>
            {[...vCodes].sort((a, b) => csort === 'used' ? b.uses_count - a.uses_count : +new Date(b.created_at) - +new Date(a.created_at)).map((c, i) => (
              <div key={c.id} className="admin-table-row" style={{ padding: '13px 20px', borderTop: '1px solid var(--line-2)', alignItems: 'center', fontSize: 13, background: i % 2 ? 'rgba(0,0,0,.012)' : 'transparent' }}>
                <span className="mono" style={{ fontWeight: 700, fontSize: 13, color: 'var(--forest-deep)', minWidth: 0 }}>
                  {c.code}
                  {/* Visible in the LIST, not only in the editor. A code whose
                      scope you have to open a form to discover is one nobody
                      checks — which is how MOJITO15 ran against every order. */}
                  {/* One sub-line, not two: the row is already eight columns on
                      a 700px minimum, and a second stacked line makes every row
                      taller for a value most codes do not set. */}
                  <span style={{ display: 'block', fontFamily: 'var(--sans)', fontWeight: c.product_ids?.length ? 600 : 400, fontSize: 10.5, color: c.product_ids?.length ? '#a05208' : 'var(--ink-4)', letterSpacing: 0, textTransform: 'none' }}
                    title={c.product_ids?.length ? `Only applies to: ${c.product_ids.join(', ')}` : undefined}
                  >
                    {c.product_ids?.length
                      ? `${c.product_ids.length} product${c.product_ids.length === 1 ? '' : 's'} only`
                      : 'whole order'}
                    {c.min_order ? ` · min $${Number(c.min_order).toFixed(2)}` : ''}
                    {c.max_discount ? ` · max $${Number(c.max_discount).toFixed(2)}` : ''}
                    {c.exclude_sale ? ' · not with sales' : ''}
                  </span>
                </span>
                <span data-l="Type" style={{ fontSize: 12, color: 'var(--ink-3)', textTransform: 'capitalize' }}>{c.type}</span>
                <span data-l="Value" style={{ fontWeight: 600 }}>{c.type === 'percent' ? `${c.value}%` : `$${Number(c.value).toFixed(2)}`}</span>
                <span data-l="Uses" style={{ color: 'var(--ink-3)', fontSize: 12 }}>{c.uses_count}{c.max_uses ? `/${c.max_uses}` : ''}</span>
                {/* Date AND time, because the window is enforced to the
                    minute — showing a bare date is what hid the old midnight-UTC
                    bug, where "expires Aug 31" died at 5pm on the 30th. */}
                <span data-l="Starts" style={{ color: 'var(--ink-3)', fontSize: 12 }}>{whenPromo(c.starts_at, 'Right away')}</span>
                <span data-l="Ends" style={{ color: 'var(--ink-3)', fontSize: 12 }}>{whenPromo(c.expires_at, 'Never')}</span>
                <span style={{
                  fontSize: 11, fontWeight: 700, fontFamily: 'var(--mono)',
                  letterSpacing: '.03em', textTransform: 'uppercase',
                  padding: '3px 8px', borderRadius: 4, justifySelf: 'start',
                  ...PROMO_STATE_STYLE[promoState(c)],
                }}>{PROMO_STATE_LABEL[promoState(c)]}</span>
                <div className="admin-td-actions" style={{ gap: 6 }}>
                  <button className="btn btn-ghost btn-sm" style={{ fontSize: 11, padding: '5px 9px' }} onClick={() => startEditCode(c)}>Edit</button>
                  <button className="btn btn-ghost btn-sm" style={{ fontSize: 11, padding: '5px 9px' }} onClick={() => toggle(c)}>
                    {c.active ? 'Disable' : 'Enable'}
                  </button>
                  <button className="btn btn-ghost btn-sm" style={{ fontSize: 11, padding: '5px 9px', color: 'var(--warn)' }} onClick={() => del(c.id)}>Del</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Customers Section ──────────────────────────────────────────────────────

interface Customer {
  email: string; name: string; joinedAt: string; lastSignIn: string | null;
  orderCount: number; totalSpent: number; firstOrder: string | null; lastOrder: string | null;
  hasAccount: boolean; loyaltyPoints: number;
  orders: Array<{ id: string; order_number: string; total: number; payment_status: string; fulfillment_status: string; created_at: string }>;
}

interface LoyaltySummary { enabled: boolean; redeemRate: number; outstandingPoints: number; liability: number }


/**
 * Migrate the old Wix site's members (owner's request, 2026-09-14).
 *
 * 🔴 **The most irreversible button in this panel.** Each address gets a real
 * Supabase Auth account, and an Auth user cannot be cleanly un-created — worse,
 * a pre-created account **blocks the ordinary "Create account" route** until its
 * password is set. So an address created and then not mailed is left worse off
 * than one never touched: told it is taken, holding no link, with no reason to
 * suspect why. The confirm says so in those words.
 *
 * ⚠️ **Why this exists as a screen rather than only as a script.**
 * `scripts/send-wix-invites.mjs` does the same three steps, but it needs node
 * and the **service-role key** — a full-access credential — on the machine
 * running it. The person who actually has to run this works from a phone. Here
 * the key never leaves the server.
 */
function MigrateMembersPanel({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [paste, setPaste] = useState('');
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState<{ created: number; existed: number; failed: { email: string; why?: string }[] } | null>(null);
  const [notice, setNotice] = useState('');

  const parsed = useMemo(() => parseEmailList(paste), [paste]);

  const run = async () => {
    const emails = parsed.valid;
    if (!emails.length || busy) return;
    if (!confirm(
      `Create ${emails.length} account${emails.length === 1 ? '' : 's'} and email each a link to set a password?\n\n` +
      'This CANNOT be undone. An account that is created but not emailed leaves that person ' +
      'unable to register — the site will tell them their address is taken.\n\n' +
      'Send a test to yourself first if you have not already.'
    )) return;

    // Chunked for the same reason the subscriber import is: one request cannot
    // finish 344 of these inside a serverless time budget, and a run that dies
    // halfway must still be able to say how far it got.
    const batches: string[][] = [];
    for (let i = 0; i < emails.length; i += MIGRATE_CHUNK) batches.push(emails.slice(i, i + MIGRATE_CHUNK));

    setDone(null); setNotice('');
    let created = 0, existed = 0;
    const failed: { email: string; why?: string }[] = [];
    for (let i = 0; i < batches.length; i++) {
      setBusy(`Sending ${i * MIGRATE_CHUNK + 1}–${i * MIGRATE_CHUNK + batches[i].length} of ${emails.length}…`);
      try {
        const res = await aFetch('/api/admin/migrate-members', { method: 'POST', body: JSON.stringify({ emails: batches[i] }) });
        const d = await res.json().catch(() => ({}));
        // ⚠️ `aFetch` does not throw on a 4xx — an unchecked response would
        // count a refused batch as sent.
        if (!res.ok) {
          setNotice(`${typeof d.error === 'string' ? d.error : `HTTP ${res.status}`} — stopped after ${created + existed} of ${emails.length}. Re-running is safe; anyone already done simply gets a second link.`);
          break;
        }
        created += d.created || 0; existed += d.existed || 0;
        if (Array.isArray(d.failed)) failed.push(...d.failed);
      } catch {
        setNotice(`Lost the connection after ${created + existed} of ${emails.length}. Re-running is safe.`);
        break;
      }
    }
    setBusy('');
    setDone({ created, existed, failed });
    onDone();
  };

  return (
    <div style={{ marginBottom: 16 }}>
      <button onClick={() => setOpen(o => !o)} className="btn btn-ghost" style={{ fontSize: 13 }}>
        {open ? 'Close' : '↗ Migrate old site members'}
      </button>

      {open && (
        <div className="card" style={{ padding: 20, marginTop: 12 }}>
          <h3 style={{ fontSize: 15, marginBottom: 4 }}>Migrate old site members</h3>
          <p style={{ fontSize: 13, color: 'var(--ink-3)', lineHeight: 1.6, marginBottom: 12 }}>
            Creates an account for each address and emails them a link to set a password.
            Passwords could not be exported from the old site, so this is how an old
            member gets back in.
          </p>

          <p style={{ fontSize: 12.5, color: 'var(--warn)', lineHeight: 1.6, marginBottom: 12 }}>
            ⚠️ This cannot be undone. Someone whose account is created but whose email
            fails will be told their address is already taken when they try to register —
            so send yourself one first and check it arrives.
          </p>

          <textarea
            value={paste} onChange={e => setPaste(e.target.value)} rows={7}
            placeholder={'Paste email addresses — one per line, or separated by commas.\n\nname@example.com\nanother@example.com'}
            style={{ width: '100%', padding: '11px 13px', fontFamily: 'var(--mono)', fontSize: 12.5, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none', resize: 'vertical' }}
          />

          {paste.trim() !== '' && (
            <p style={{ fontSize: 12.5, color: 'var(--ink-3)', margin: '8px 0 0' }}>
              <strong style={{ color: 'var(--ink)' }}>{parsed.valid.length}</strong> address{parsed.valid.length === 1 ? '' : 'es'} ready
              {parsed.duplicates > 0 && <> · {parsed.duplicates} duplicate{parsed.duplicates === 1 ? '' : 's'} collapsed</>}
              {parsed.invalid.length > 0 && <> · <span style={{ color: 'var(--warn)' }}>{parsed.invalid.length} could not be read</span></>}
            </p>
          )}
          {parsed.invalid.length > 0 && (
            <p style={{ fontSize: 12, color: 'var(--warn)', margin: '4px 0 0', wordBreak: 'break-all' }}>
              {parsed.invalid.slice(0, 5).join(' · ')}{parsed.invalid.length > 5 ? ` · and ${parsed.invalid.length - 5} more` : ''}
            </p>
          )}

          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 14, flexWrap: 'wrap' }}>
            <button onClick={run} disabled={!parsed.valid.length || !!busy} className="btn btn-primary" style={{ fontSize: 13.5 }}>
              {busy || `Create ${parsed.valid.length || ''} account${parsed.valid.length === 1 ? '' : 's'} & send links`}
            </button>
            {busy && <span style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>Leave this page open.</span>}
          </div>

          {notice && <p style={{ fontSize: 12.5, color: 'var(--warn)', marginTop: 10, lineHeight: 1.6 }}>{notice}</p>}

          {done && (
            <div style={{ marginTop: 12, fontSize: 13, lineHeight: 1.7 }}>
              <div><strong style={{ color: 'var(--forest)' }}>{done.created}</strong> account{done.created === 1 ? '' : 's'} created and emailed</div>
              {done.existed > 0 && <div style={{ color: 'var(--ink-3)' }}>{done.existed} already had an account — emailed a link anyway</div>}
              {done.failed.length > 0 && (
                <>
                  <div style={{ color: 'var(--warn)', marginTop: 6 }}>
                    {done.failed.length} failed. Paste these back in to retry just them:
                  </div>
                  {/* 🔴 The addresses, not just a count. Nobody can pick three
                      failures out of 344 from a number. */}
                  <textarea readOnly rows={3} value={done.failed.map(f => f.email).join('\n')}
                    style={{ width: '100%', marginTop: 6, padding: '8px 10px', fontFamily: 'var(--mono)', fontSize: 12, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)' }} />
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function CustomersSection() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loyaltySummary, setLoyaltySummary] = useState<LoyaltySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [cufilter, setCufilter] = useState<'all' | 'orders' | 'repeat' | 'registered'>('all');
  const [cusort, setCusort] = useState<'new' | 'spent' | 'orders' | 'name'>('new');
  // Keyed by email — the API returns no id for a customer, because a "customer"
  // here is an auth user OR just an address that has ordered.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState('');
  const [resending, setResending] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const res = await aFetch('/api/admin/customers');
      const d = await res.json();
      if (d.customers) setCustomers(d.customers); else setError('Could not load customers.');
      if (d.loyaltySummary) setLoyaltySummary(d.loyaltySummary);
    } catch { setError('Network error.'); }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = customers.filter(c => {
    if (cufilter === 'orders' && c.orderCount < 1) return false;
    if (cufilter === 'repeat' && c.orderCount < 2) return false;
    if (cufilter === 'registered' && !c.hasAccount) return false;
    if (search && !(c.email.toLowerCase().includes(search.toLowerCase()) || c.name.toLowerCase().includes(search.toLowerCase()))) return false;
    return true;
  });

  // Sorted ONCE, here, and used by the table, select-all and the export alike.
  // It used to be sorted inline inside the table's .map(), which is the trap the
  // Orders export note warns about: a second copy of the ordering lets "act on
  // what I'm looking at" quietly stop being true.
  const sorted = [...filtered].sort((a, b) =>
    cusort === 'spent' ? b.totalSpent - a.totalSpent
      : cusort === 'orders' ? b.orderCount - a.orderCount
      : cusort === 'name' ? a.name.localeCompare(b.name)
      : +new Date(b.joinedAt) - +new Date(a.joinedAt));

  // Selection covers the rows on screen only — see the same rule in Subscribers.
  const shownEmails = sorted.map(c => c.email);
  const selectedShown = shownEmails.filter(e => selected.has(e));
  const allShownSelected = sorted.length > 0 && selectedShown.length === sorted.length;

  const toggleOne = (email: string) => setSelected(prev => {
    const next = new Set(prev);
    if (next.has(email)) next.delete(email); else next.add(email);
    return next;
  });

  const toggleAllShown = () => setSelected(prev => {
    const next = new Set(prev);
    if (allShownSelected) shownEmails.forEach(e => next.delete(e));
    else shownEmails.forEach(e => next.add(e));
    return next;
  });

  const chosen = () => (selectedShown.length ? sorted.filter(c => selected.has(c.email)) : sorted);

  // Deliberately no bulk delete here. A "customer" on this screen is derived —
  // an auth user, or just an email that appears on orders — so there is nothing
  // single to delete: removing the account would orphan its orders, and removing
  // the orders would rewrite revenue. The API is read-only for the same reason.
  // What the selection is for is getting a list of people back OUT.
  const copyEmails = async () => {
    const list = chosen().map(c => c.email).join(', ');
    if (!list) return;
    try {
      await navigator.clipboard.writeText(list);
      setNotice(`Copied ${chosen().length} email${chosen().length === 1 ? '' : 's'}.`);
    } catch {
      // Clipboard access is refused outside a secure context and in some
      // embedded browsers. Say so rather than appearing to have worked.
      setNotice('Could not copy — your browser blocked clipboard access. Use Export CSV instead.');
    }
    setTimeout(() => setNotice(''), 4000);
  };

  /**
   * Re-send the set-password link to the selected customers.
   *
   * The case it exists for: someone says the migration email never arrived, or
   * they deleted it, or their link expired days ago. Before this the only
   * answer was to re-run the bulk migration over one address, which meant
   * finding it in a list of 344.
   *
   * ⚠️ It goes through the SAME route as the migration, so for anyone with no
   * account yet it CREATES one. That is the right behaviour — a guest who only
   * ever checked out has nothing to sign in to, and this gives them it — but it
   * is why the confirm says so rather than calling this a resend and leaving
   * the rest implied.
   *
   * 🔴 Chunked and `res.ok`-checked for the same reasons as the migration.
   * `aFetch` does not throw on a 4xx, and a refused batch counted as sent is
   * how somebody is told their link is on its way when it is not.
   */
  const resendLinks = async () => {
    const emails = selectedShown;
    if (!emails.length || resending) return;
    const noAccount = chosen().filter(c => !c.hasAccount).length;
    if (!confirm(
      `Email a set-password link to ${emails.length} customer${emails.length === 1 ? '' : 's'}?\n\n` +
      (noAccount
        ? `${noAccount} of them have no account yet — one will be created, which cannot be undone.\n\n`
        : '') +
      'Anyone who already had a link gets a fresh one; their old link stops working.'
    )) return;

    setResending('…'); setNotice('');
    let created = 0, existed = 0;
    const failed: string[] = [];
    for (let i = 0; i < emails.length; i += MIGRATE_CHUNK) {
      const batch = emails.slice(i, i + MIGRATE_CHUNK);
      setResending(emails.length > MIGRATE_CHUNK ? `Sending ${i + 1}–${i + batch.length} of ${emails.length}…` : 'Sending…');
      try {
        const res = await aFetch('/api/admin/migrate-members', { method: 'POST', body: JSON.stringify({ emails: batch }) });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) { setNotice(typeof d.error === 'string' ? d.error : `HTTP ${res.status}`); break; }
        created += d.created || 0; existed += d.existed || 0;
        if (Array.isArray(d.failed)) failed.push(...d.failed.map((f: { email: string }) => f.email));
      } catch { setNotice('Lost the connection — some may not have been sent.'); break; }
    }
    setResending('');
    const sent = created + existed;
    setNotice(
      failed.length
        ? `Sent ${sent}. ${failed.length} failed: ${failed.slice(0, 3).join(', ')}${failed.length > 3 ? '…' : ''}`
        : `Set-password link sent to ${sent} customer${sent === 1 ? '' : 's'}.`
    );
    setTimeout(() => setNotice(''), 9000);
    await load();
  };

  const exportCsv = () => {
    const rows = chosen();
    if (!rows.length) return;
    const csv = CSV_BOM + toCsv(
      ['Name', 'Email', 'Account', 'Joined', 'Last sign-in', 'Orders', 'Spent', 'Points'],
      rows.map(c => [
        c.name || '',
        c.email,
        c.hasAccount ? 'registered' : 'guest',
        c.joinedAt,
        c.lastSignIn || '',
        c.orderCount,
        // Bare number, not a string, so the column still sums in a spreadsheet.
        csvMoney(c.totalSpent),
        c.hasAccount ? c.loyaltyPoints || 0 : '',
      ]),
    );
    const scope = selectedShown.length ? 'selected' : (search.trim() || cufilter !== 'all' ? 'filtered' : 'all');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `7ohyea-customers-${scope}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalRevenue = customers.reduce((s, c) => s + c.totalSpent, 0);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h2 style={{ fontSize: 20 }}>Customers</h2>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {notice && <span style={{ fontSize: 13, color: 'var(--forest)' }}>{notice}</span>}
          <button className="btn btn-ghost btn-sm" onClick={exportCsv} disabled={!sorted.length}>
            ↓ Export CSV ({selectedShown.length || sorted.length})
          </button>
          <button className="btn btn-ghost btn-sm" onClick={load}>Refresh</button>
        </div>
      </div>

      <div className="admin-stats" style={{ ...statVars('repeat(4, minmax(0, 1fr))', 16, STATS_MD_2), marginBottom: 28 }}>
        {[
          { label: 'Registered accounts', value: customers.filter(c => c.hasAccount).length },
          { label: 'Total revenue',        value: `$${totalRevenue.toFixed(2)}` },
          { label: 'Avg order value',      value: (() => { const total = customers.reduce((s, c) => s + c.orderCount, 0); return total ? `$${(totalRevenue / total).toFixed(2)}` : '—'; })() },
          { label: 'Repeat buyers',        value: customers.filter(c => c.orderCount > 1).length },
          ...(loyaltySummary?.enabled ? [{
            label: 'Points liability',
            value: `$${loyaltySummary.liability.toFixed(2)}`,
          }] : []),
        ].map((s, i) => (
          <div key={i} className="card" style={{ padding: '18px 22px' }}>
            <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 4 }}>{s.label}</div>
            <div className="display" style={{ fontSize: 26, fontWeight: 700, color: 'var(--forest)' }}>{s.value}</div>
          </div>
        ))}
      </div>

      <MigrateMembersPanel onDone={load} />

      <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name or email…"
          style={{ flex: '1 1 240px', maxWidth: 360, padding: '10px 14px', fontFamily: 'var(--sans)', fontSize: 14, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' }} />
        <select value={cusort} onChange={e => setCusort(e.target.value as typeof cusort)} style={FBAR_SELECT}><option value="new">Newest</option><option value="spent">Most spent</option><option value="orders">Most orders</option><option value="name">Name A–Z</option></select>
        {(['all', 'orders', 'repeat', 'registered'] as const).map(f => (
          <button key={f} onClick={() => setCufilter(f)} style={fbarChip(cufilter === f)}>{f === 'all' ? 'All' : f === 'orders' ? 'Has orders' : f === 'repeat' ? 'Repeat buyers' : 'Registered'}</button>
        ))}
      </div>

      {loading && <p style={{ color: 'var(--ink-3)' }}>Loading…</p>}
      {error   && <p style={{ color: 'var(--warn)' }}>{error}</p>}
      {!loading && !error && filtered.length === 0 && (
        <div className="card" style={{ padding: 48, textAlign: 'center', color: 'var(--ink-3)' }}>
          {search ? 'No customers match your search.' : 'No customers yet.'}
        </div>
      )}

      {/* Selection bar. No destructive action here, so it offers the two things
          a selected list of people is actually for: pasting into an email, or
          taking away as a file. */}
      {selectedShown.length > 0 && (
        <div className="card" style={{ padding: '10px 16px', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', background: 'var(--sage-tint)' }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>
            {selectedShown.length} selected
            {(search.trim() || cufilter !== 'all') && (
              <span style={{ fontWeight: 400, color: 'var(--ink-3)' }}> of {sorted.length} shown</span>
            )}
          </span>
          <div style={{ display: 'flex', gap: 8, marginLeft: 'auto', flexWrap: 'wrap' }}>
            <button className="btn btn-ghost btn-sm" style={{ fontSize: 12.5 }} onClick={() => setSelected(new Set())}>Clear selection</button>
            <button className="btn btn-ghost btn-sm" style={{ fontSize: 12.5 }} onClick={copyEmails}>Copy emails ({selectedShown.length})</button>
            <button className="btn btn-ghost btn-sm" style={{ fontSize: 12.5 }} onClick={exportCsv}>Export selected ({selectedShown.length})</button>
            {/* The same email the migration sends, to whoever is ticked — for
                the customer who says it never arrived or whose link expired. */}
            <button className="btn btn-sm" style={{ fontSize: 12.5 }} disabled={!!resending} onClick={resendLinks}>
              {resending || `✉ Send set-password link (${selectedShown.length})`}
            </button>
          </div>
        </div>
      )}

      {filtered.length > 0 && (
        <div className="card admin-table-wrap">
          <div className="admin-table" style={CUSTOMER_TABLE_VARS}>
            {/* Header */}
            <div className="admin-table-head" style={{ padding: '12px 20px', background: 'var(--paper-2)', fontSize: 11, fontFamily: 'var(--mono)', letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--ink-3)', alignItems: 'center' }}>
              <input
                type="checkbox"
                checked={allShownSelected}
                onChange={toggleAllShown}
                aria-label={allShownSelected
                  ? `Clear selection of all ${sorted.length} listed customers`
                  : `Select all ${sorted.length} listed customers`}
                style={{ accentColor: 'var(--forest)', cursor: 'pointer' }}
              />
              <span>Customer</span><span>Joined</span><span>Last sign-in</span><span>Orders</span><span>Spent</span><span>Points</span><span></span>
            </div>
            {sorted.map((c, i) => (
              <div key={c.email}>
                <div
                  onClick={() => setExpanded(expanded === c.email ? null : c.email)}
                  className="admin-table-row"
                  style={{ padding: '14px 20px', borderTop: '1px solid var(--line-2)', alignItems: 'center', fontSize: 13, background: selected.has(c.email) ? 'var(--sage-tint)' : (i % 2 ? 'rgba(0,0,0,.012)' : 'transparent'), cursor: 'pointer' }}
                >
                  {/* stopPropagation, because the whole row is the expand/collapse
                      control — without it every tick would also open the order
                      history underneath. */}
                  <input
                    type="checkbox"
                    checked={selected.has(c.email)}
                    onClick={e => e.stopPropagation()}
                    onChange={() => toggleOne(c.email)}
                    aria-label={`Select ${c.name || c.email}`}
                    style={{ accentColor: 'var(--forest)', cursor: 'pointer' }}
                  />
                  <div className="admin-td-stack" data-l="Customer" style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 2 }}>
                      <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name || '—'}</span>
                      {!c.hasAccount && (
                        <span style={{ fontSize: 10, fontFamily: 'var(--mono)', background: 'var(--warn-bg)', color: 'var(--warn)', borderRadius: 4, padding: '1px 5px', flexShrink: 0 }}>guest</span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.email}</div>
                  </div>
                  <span data-l="Joined" style={{ color: 'var(--ink-3)', fontSize: 12 }}>
                    {new Date(c.joinedAt).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })}
                  </span>
                  <span data-l="Last seen" style={{ color: 'var(--ink-3)', fontSize: 12 }}>
                    {c.lastSignIn ? new Date(c.lastSignIn).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}
                  </span>
                  <span data-l="Orders" style={{ fontFamily: 'var(--mono)', fontWeight: 600 }}>{c.orderCount || '—'}</span>
                  <span className="display" data-l="Spent" style={{ fontWeight: 700 }}>{c.totalSpent > 0 ? `$${c.totalSpent.toFixed(2)}` : '—'}</span>
                  <span data-l="Points" style={{ fontFamily: 'var(--mono)', fontWeight: 600, color: c.loyaltyPoints > 0 ? 'var(--forest)' : 'var(--ink-4)' }}>{c.hasAccount ? (c.loyaltyPoints || 0) : '—'}</span>
                  <span style={{ color: 'var(--ink-3)', fontSize: 12, textAlign: 'right' }}>
                    {expanded === c.email ? '▲ Hide' : c.orderCount ? '▼ Orders' : '—'}
                  </span>
                </div>

                {/* Expanded order history */}
                {expanded === c.email && (
                  <div style={{ borderTop: '1px solid var(--line-2)', background: 'var(--paper-2)', padding: '12px 20px 16px' }}>
                    {c.orders.length > 0 ? (
                      <>
                        <p style={{ fontSize: 11, fontFamily: 'var(--mono)', textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-3)', marginBottom: 10 }}>Order history</p>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {c.orders.map(o => (
                            <div key={o.id} style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 12.5, padding: '8px 12px', background: 'var(--card)', borderRadius: 'var(--r-sm)', border: '1px solid var(--line-2)' }}>
                              <span style={{ fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--forest-deep)', minWidth: 130 }}>{o.order_number}</span>
                              <span style={{ color: 'var(--ink-3)', minWidth: 100 }}>
                                {new Date(o.created_at).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })}
                              </span>
                              <Badge s={o.payment_status} type="payment" />
                              <Badge s={o.fulfillment_status} type="fulfillment" />
                              <span style={{ fontWeight: 700, marginLeft: 'auto' }}>${o.total.toFixed(2)}</span>
                            </div>
                          ))}
                        </div>
                      </>
                    ) : (
                      <p style={{ fontSize: 13, color: 'var(--ink-3)', margin: 0 }}>No orders placed yet.</p>
                    )}
                    <div style={{ marginTop: 12, fontSize: 12.5, color: 'var(--ink-3)' }}>
                      {c.firstOrder && <>Member since {new Date(c.firstOrder).toLocaleDateString('en-CA', { month: 'long', year: 'numeric' })} · </>}
                      <a href={`mailto:${c.email}`} style={{ color: 'var(--forest)' }}>Email customer</a>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Loyalty Section ────────────────────────────────────────────────────────

interface LoyaltyLedgerRow {
  id: string; at: string; type: string; points: number;
  note: string | null; by: string | null; ref: string | null;
  orderNumber: string | null; email: string; name: string;
}
interface LoyaltyData {
  settings: LoyaltySettings;
  missing: string[];
  /** 2026_08_loyalty_manual_adjustments.sql hasn't been applied to the live DB. */
  needsMigration?: boolean;
  stats: {
    members: number; issued: number; spent: number; outstanding: number;
    liability: number; byType: Record<string, { points: number; rows: number }>;
    truncated: boolean;
  };
  top: { userId: string; email: string; name: string; balance: number }[];
  recent: LoyaltyLedgerRow[];
}

/** One setting. Number input, unit, and the sentence explaining what it does. */
function LoyaltyField({ spec, value, onChange, unset }: {
  spec: LoyaltyFieldSpec; value: string; onChange: (v: string) => void; unset: boolean;
}) {
  const id = useId();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <label htmlFor={id} style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-2)' }}>
        {spec.label}
        {unset && <span style={{ fontWeight: 400, color: 'var(--ink-4)', fontSize: 12 }}> · never set, showing the default</span>}
      </label>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {spec.unit === '$' && <span style={{ color: 'var(--ink-3)', fontSize: 14 }}>$</span>}
        <input
          id={id}
          type="number"
          inputMode="decimal"
          step={spec.step}
          min={spec.min}
          max={spec.max}
          value={value}
          onChange={e => onChange(e.target.value)}
          style={{ width: 130, padding: '9px 12px', fontFamily: 'var(--mono)', fontSize: 14, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' }}
        />
        {spec.unit !== '$' && <span style={{ color: 'var(--ink-3)', fontSize: 13 }}>{spec.unit}</span>}
      </div>
      <p style={{ fontSize: 12.5, color: 'var(--ink-3)', margin: 0, lineHeight: 1.45, maxWidth: 460 }}>{spec.help}</p>
    </div>
  );
}

/**
 * /admin → Loyalty.
 *
 * Two jobs, in the order they're wanted: see what the programme has cost, then
 * change the rules. Before this the twelve settings were only reachable through
 * Page content — a list of raw keys and raw strings — and the balances weren't
 * visible anywhere at all beyond a single number on the Customers tab.
 */
function LoyaltySection() {
  const [data, setData] = useState<LoyaltyData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // Form values are strings, because that's what an <input> holds. Parsing early
  // would turn a half-typed "0." into 0 and fight the person typing it.
  const [form, setForm] = useState<Record<string, string>>({});
  const [enabled, setEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [saveError, setSaveError] = useState('');

  const [grant, setGrant] = useState({ email: '', points: '', note: '' });
  const [granting, setGranting] = useState(false);
  const [grantNotice, setGrantNotice] = useState('');
  const [grantError, setGrantError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const res = await aFetch('/api/admin/loyalty');
      const d = await res.json();
      if (!res.ok || !d.settings) { setError(d.error || 'Could not load the loyalty settings.'); setLoading(false); return; }
      setData(d);
      const next: Record<string, string> = {};
      for (const f of LOYALTY_FIELDS) next[f.id] = String(d.settings[f.id]);
      setForm(next);
      setEnabled(!!d.settings.enabled);
    } catch { setError('Network error.'); }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    setSaving(true); setSaveError(''); setNotice('');
    try {
      const res = await aFetch('/api/admin/loyalty', { method: 'PUT', body: JSON.stringify({ enabled, ...form }) });
      const d = await res.json();
      if (!res.ok || d.error) { setSaveError(d.error || 'Could not save.'); setSaving(false); return; }
      setNotice('Saved. This takes effect immediately — no deploy needed.');
      setTimeout(() => setNotice(''), 6000);
      load();
    } catch { setSaveError('Network error.'); }
    setSaving(false);
  };

  const give = async () => {
    setGranting(true); setGrantError(''); setGrantNotice('');
    try {
      const res = await aFetch('/api/admin/loyalty', {
        method: 'POST',
        body: JSON.stringify({ email: grant.email, points: Number(grant.points), note: grant.note }),
      });
      const d = await res.json();
      if (!res.ok || d.error) { setGrantError(d.error || 'Could not apply that.'); setGranting(false); return; }
      setGrantNotice(`Done — ${grant.email} now has ${d.balance} point${d.balance === 1 ? '' : 's'}.`);
      setGrant({ email: '', points: '', note: '' });
      load();
    } catch { setGrantError('Network error.'); }
    setGranting(false);
  };

  if (loading) return <p style={{ color: 'var(--ink-3)' }}>Loading…</p>;
  if (error || !data) return <p style={{ color: 'var(--warn)' }}>{error || 'No data.'}</p>;

  const { stats } = data;
  // The live preview reads the form, not the saved settings, so the sentence
  // updates as the rates are typed — the point of it is to answer "what does
  // 0.02 actually mean" before the change is committed, not after.
  const earnRate = Number(form.earnRate);
  const redeemRate = Number(form.redeemRate);
  const ratesUsable = Number.isFinite(earnRate) && earnRate > 0 && Number.isFinite(redeemRate) && redeemRate > 0;
  const preview: LoyaltySettings = { ...data.settings, ...(ratesUsable ? { earnRate, redeemRate } : {}), enabled };
  const dirty = enabled !== data.settings.enabled
    || LOYALTY_FIELDS.some(f => Number(form[f.id]) !== data.settings[f.id]);

  const grantPoints = Number(grant.points);
  const grantValid = !!grant.email.trim() && Number.isInteger(grantPoints) && grantPoints !== 0 && !!grant.note.trim();

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 12, flexWrap: 'wrap' }}>
        <h2 style={{ fontSize: 20 }}>Loyalty points</h2>
        <button className="btn btn-ghost btn-sm" onClick={load}>Refresh</button>
      </div>
      <p style={{ fontSize: 14, color: 'var(--ink-3)', marginBottom: 20, maxWidth: 720 }}>{describeScheme(data.settings)}</p>

      {data.needsMigration && (
        <div className="card" style={{ padding: '14px 18px', marginBottom: 20, borderLeft: '3px solid var(--warn)', fontSize: 13.5, color: 'var(--ink-2)' }}>
          Everything below works except giving points by hand — that needs one database change first
          (<code style={{ fontFamily: 'var(--mono)', fontSize: 12.5 }}>2026_08_loyalty_manual_adjustments.sql</code>), which adds somewhere to record the reason.
        </div>
      )}

      {!data.settings.enabled && (
        <div className="card" style={{ padding: '14px 18px', marginBottom: 20, borderLeft: '3px solid var(--warn)', fontSize: 13.5, color: 'var(--ink-2)' }}>
          The programme is switched off. Existing balances are untouched and still show below — customers just can’t earn or spend while it’s off.
        </div>
      )}

      {/* ── What it has cost ─────────────────────────────────────────────── */}
      {/* Five cards, not four, so a fixed four-up would strand the last one
          alone on a second row — hence auto-fit here rather than a count. */}
      <div className="admin-stats" style={{ ...statVars('repeat(auto-fit, minmax(180px, 1fr))', 16), marginBottom: 12 }}>
        {[
          { label: 'Points outstanding', value: stats.outstanding.toLocaleString(), sub: 'held by customers, not yet spent' },
          { label: 'What that’s worth', value: `$${stats.liability.toFixed(2)}`, sub: `at ${money(data.settings.redeemRate)} a point` },
          { label: 'Customers with points', value: String(stats.members), sub: 'accounts with a non-zero balance' },
          { label: 'Given out', value: stats.issued.toLocaleString(), sub: 'all time, before anything spent' },
          { label: 'Spent by customers', value: stats.spent.toLocaleString(), sub: 'redeemed, reversed or expired' },
        ].map((s, i) => (
          <div key={i} className="card" style={{ padding: '18px 22px' }}>
            <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 4 }}>{s.label}</div>
            <div className="display" style={{ fontSize: 26, fontWeight: 700, color: 'var(--forest)' }}>{s.value}</div>
            <div style={{ fontSize: 11.5, color: 'var(--ink-4)', marginTop: 3, minHeight: 15 }}>{s.sub}</div>
          </div>
        ))}
      </div>
      <p style={{ fontSize: 12.5, color: 'var(--ink-4)', marginBottom: 28, maxWidth: 720 }}>
        “What that’s worth” is a real liability: those points are a discount customers can apply to a future order.
        {stats.truncated && <strong style={{ color: 'var(--warn)' }}> These totals cover the most recent 20,000 ledger entries only, so the real figure is higher.</strong>}
      </p>

      {/* ── Give points to someone ───────────────────────────────────────── */}
      <div className="card" style={{ padding: '20px 24px', marginBottom: 28 }}>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>Give points to a customer</div>
        <p style={{ fontSize: 13, color: 'var(--ink-3)', margin: '0 0 14px', maxWidth: 620 }}>
          For a goodwill gesture, a prize, or fixing something that went wrong. Use a negative number to take points back.
          They must have an account — guests have nowhere to keep points.
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div style={{ flex: '1 1 220px', minWidth: 180 }}>
            <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Customer email</span>
            <input value={grant.email} onChange={e => { setGrant(g => ({ ...g, email: e.target.value })); setGrantError(''); }}
              type="email" placeholder="them@example.com"
              style={{ width: '100%', padding: '10px 13px', fontFamily: 'var(--sans)', fontSize: 14, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' }} />
          </div>
          <div style={{ width: 120 }}>
            <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Points</span>
            <input value={grant.points} onChange={e => { setGrant(g => ({ ...g, points: e.target.value })); setGrantError(''); }}
              type="number" step={1} placeholder="50"
              style={{ width: '100%', padding: '10px 13px', fontFamily: 'var(--mono)', fontSize: 14, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' }} />
          </div>
          <div style={{ flex: '2 1 260px', minWidth: 200 }}>
            <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Reason (shows in the ledger)</span>
            <input value={grant.note} onChange={e => { setGrant(g => ({ ...g, note: e.target.value })); setGrantError(''); }}
              placeholder="Late delivery, ORD-1042" maxLength={300}
              style={{ width: '100%', padding: '10px 13px', fontFamily: 'var(--sans)', fontSize: 14, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' }} />
          </div>
          <button className="btn btn-primary btn-sm" onClick={give} disabled={granting || !grantValid} style={{ height: 40 }}>
            {granting ? 'Applying…' : grantPoints < 0 ? 'Take back' : 'Give points'}
          </button>
        </div>
        {Number.isFinite(grantPoints) && grantPoints !== 0 && (
          <p style={{ fontSize: 12.5, color: 'var(--ink-4)', margin: '10px 0 0' }}>
            {grantPoints > 0 ? 'Worth' : 'Takes back'} {money(Math.abs(grantPoints) * data.settings.redeemRate)} of discount at the current rate.
          </p>
        )}
        {grantError && <p style={{ fontSize: 13, color: 'var(--warn)', margin: '10px 0 0' }}>{grantError}</p>}
        {grantNotice && <p style={{ fontSize: 13, color: 'var(--forest)', margin: '10px 0 0' }}>{grantNotice}</p>}
      </div>

      {/* ── The rules ────────────────────────────────────────────────────── */}
      <div className="card" style={{ padding: '20px 24px', marginBottom: 28 }}>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>How points are given out</div>
        <p style={{ fontSize: 13, color: 'var(--ink-3)', margin: '0 0 18px', maxWidth: 620 }}>
          Changes here are saved to the database and apply straight away, to every order placed after the save. Points already
          in the ledger keep the value they were awarded at.
        </p>

        <label style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 22, cursor: 'pointer' }}>
          <input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} style={{ width: 17, height: 17, accentColor: 'var(--forest)' }} />
          <span style={{ fontSize: 14, fontWeight: 600 }}>Loyalty programme is running</span>
        </label>

        {LOYALTY_GROUPS.map(group => {
          const fields = LOYALTY_FIELDS.filter(f => f.group === group.id);
          return (
            <div key={group.id} style={{ marginBottom: 24, paddingTop: 18, borderTop: '1px solid var(--line-2)' }}>
              <div style={{ fontSize: 11, fontFamily: 'var(--mono)', letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--ink-3)' }}>{group.title}</div>
              <p style={{ fontSize: 12.5, color: 'var(--ink-4)', margin: '3px 0 16px' }}>{group.blurb}</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 22 }}>
                {fields.map(f => (
                  <LoyaltyField key={f.id} spec={f} value={form[f.id] ?? ''} unset={data.missing.includes(LOYALTY_KEYS[f.id])}
                    onChange={v => { setForm(s => ({ ...s, [f.id]: v })); setSaveError(''); }} />
                ))}
              </div>

              {/* The two rates only mean something together, so their consequence
                  is spelled out under them rather than left as arithmetic. */}
              {group.id === 'rates' && (
                <div style={{ marginTop: 16, padding: '12px 16px', background: 'var(--paper-2)', borderRadius: 'var(--r-sm)', fontSize: 13, lineHeight: 1.6, color: 'var(--ink-2)' }}>
                  {ratesUsable ? (
                    <>
                      Customers earn <strong>1 point per {money(spendPerPoint(preview))}</strong> of product spend, and each point
                      takes <strong>{money(preview.redeemRate)}</strong> off — a return of <strong>{returnPct(preview).toFixed(2).replace(/\.?0+$/, '')}%</strong>.
                      <br />
                      <span style={{ color: 'var(--ink-3)' }}>
                        Points are rounded down, so an order under {money(minSpendToEarn(preview))} of product spend earns nothing at all.
                      </span>
                    </>
                  ) : (
                    <span style={{ color: 'var(--warn)' }}>Both rates must be above zero.</span>
                  )}
                </div>
              )}
            </div>
          );
        })}

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', paddingTop: 4 }}>
          <button className="btn btn-primary btn-sm" onClick={save} disabled={saving || !dirty}>
            {saving ? 'Saving…' : dirty ? 'Save changes' : 'Saved'}
          </button>
          {dirty && !saving && <span style={{ fontSize: 12.5, color: 'var(--ink-4)' }}>Unsaved changes</span>}
          {saveError && <span style={{ fontSize: 13, color: 'var(--warn)' }}>{saveError}</span>}
          {notice && <span style={{ fontSize: 13, color: 'var(--forest)' }}>{notice}</span>}
        </div>
      </div>

      {/* ── Who holds points ─────────────────────────────────────────────── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Biggest balances</div>
          {data.top.length === 0 ? (
            <div className="card" style={{ padding: 28, textAlign: 'center', color: 'var(--ink-3)', fontSize: 13.5 }}>Nobody has points yet.</div>
          ) : (
            <div className="card" style={{ overflow: 'hidden' }}>
              {data.top.map((m, i) => (
                <div key={m.userId} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 18px', borderTop: i ? '1px solid var(--line-2)' : 'none', fontSize: 13 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name || m.email}</div>
                    {m.name && <div style={{ fontSize: 12, color: 'var(--ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.email}</div>}
                  </div>
                  <span style={{ fontFamily: 'var(--mono)', fontWeight: 700, color: m.balance < 0 ? 'var(--warn)' : 'var(--forest)', flexShrink: 0 }}>{m.balance}</span>
                  <span style={{ fontSize: 12, color: 'var(--ink-4)', width: 62, textAlign: 'right', flexShrink: 0 }}>{money(m.balance * data.settings.redeemRate)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Recent activity</div>
          {data.recent.length === 0 ? (
            <div className="card" style={{ padding: 28, textAlign: 'center', color: 'var(--ink-3)', fontSize: 13.5 }}>No points have moved yet.</div>
          ) : (
            <div className="card" style={{ overflow: 'hidden' }}>
              {data.recent.map((r, i) => (
                <div key={r.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '11px 18px', borderTop: i ? '1px solid var(--line-2)' : 'none', fontSize: 13 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ledgerTypeLabel(r.type)}</div>
                    <div style={{ fontSize: 12, color: 'var(--ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {r.email}{r.orderNumber ? ` · ${r.orderNumber}` : ''}
                    </div>
                    {r.note && <div style={{ fontSize: 12, color: 'var(--ink-4)', marginTop: 2 }}>“{r.note}”{r.by ? ` — ${r.by}` : ''}</div>}
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontFamily: 'var(--mono)', fontWeight: 700, color: r.points < 0 ? 'var(--warn)' : 'var(--forest)' }}>
                      {r.points > 0 ? '+' : ''}{r.points}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--ink-4)' }}>
                      {new Date(r.at).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Main Admin Page ────────────────────────────────────────────────────────

type Tab = 'overview' | 'orders' | 'messages' | 'customers' | 'products' | 'blog' | 'emails' | 'campaigns' | 'promotions' | 'reviews' | 'reports' | 'subscribers' | 'loyalty' | 'users';

const TABS: Tab[] = ['overview', 'orders', 'messages', 'customers', 'products', 'blog', 'emails', 'campaigns', 'promotions', 'reviews', 'reports', 'subscribers', 'loyalty', 'users'];

/**
 * The tab named by the current URL hash, or null.
 *
 * Validated against TABS rather than cast: the hash is user-editable, and an
 * unrecognised value would leave `tab` set to a string no section renders for —
 * a blank panel with a working sidebar, which reads as a broken page. Anything
 * unknown falls through to the default.
 *
 * Guards `window` because this component is rendered on the server too.
 */
function tabFromHash(): Tab | null {
  if (typeof window === 'undefined') return null;
  const raw = window.location.hash.replace(/^#/, '');
  return (TABS as string[]).includes(raw) ? raw as Tab : null;
}

// ── Reviews Section ────────────────────────────────────────────────────────

interface AdminReview {
  id: string; product_id: string; name: string; role?: string; email?: string;
  rating: number; comment: string; approved: boolean; featured: boolean; created_at: string;
  verified?: boolean; owner_reply?: string | null; helpful_count?: number;
  images?: string[] | null;
}

function ReviewStars({ value }: { value: number }) {
  return (
    <span style={{ display: 'inline-flex', gap: 2 }}>
      {[1,2,3,4,5].map(i => (
        <svg key={i} width="12" height="12" viewBox="0 0 24 24"
          fill={i <= value ? 'var(--amber)' : 'none'}
          stroke={i <= value ? 'var(--amber)' : 'var(--line)'}
          strokeWidth="2">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
        </svg>
      ))}
    </span>
  );
}

function ReplyEditor({ review, onSave }: { review: AdminReview; onSave: (text: string) => void }) {
  const [text, setText] = useState(review.owner_reply ?? '');
  const [open, setOpen] = useState(!!review.owner_reply);
  if (!open) {
    return (
      <button className="btn btn-sm btn-ghost" style={{ fontSize: 12, marginTop: 10 }} onClick={() => setOpen(true)}>
        {review.owner_reply ? 'Edit reply' : '↳ Reply as Store Owner'}
      </button>
    );
  }
  return (
    <div style={{ marginTop: 10 }}>
      <textarea value={text} onChange={e => setText(e.target.value)} rows={2} placeholder="Reply as Store Owner…"
        style={{ width: '100%', fontFamily: 'var(--sans)', fontSize: 13, padding: '8px 10px', border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', resize: 'vertical' }} />
      <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
        <button className="btn btn-sm btn-primary" style={{ fontSize: 12 }} onClick={() => onSave(text.trim())}>Save reply</button>
        {review.owner_reply && <button className="btn btn-sm btn-ghost" style={{ fontSize: 12 }} onClick={() => { setText(''); onSave(''); }}>Remove</button>}
      </div>
    </div>
  );
}

function ReviewsSection() {
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved'>('pending');
  const [rrating, setRrating] = useState<'all' | '5' | '4' | '3' | '2' | '1'>('all');
  const [rproduct, setRproduct] = useState('all');
  // Product names, so the filter reads "50 mg 7OH Tablet - Orange" rather than
  // "orange-50". Fetched rather than imported from the static catalogue: a
  // product added through this panel exists only in the database, and its
  // reviews would otherwise sit under an option labelled with a raw id.
  const [pnames, setPnames] = useState<Record<string, string>>({});
  const [rsort, setRsort] = useState<'new' | 'old' | 'high' | 'low'>('new');

  const load = useCallback(async () => {
    setLoading(true);
    const res = await aFetch('/api/admin/reviews');
    const data = await res.json();
    setReviews(data.reviews ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    fetch('/api/products')
      .then(r => r.json())
      .then(d => {
        const map: Record<string, string> = {};
        for (const p of d.products ?? []) map[p.id] = p.name;
        setPnames(map);
      })
      .catch(() => {});   // falls back to showing the id, which is still usable
  }, []);

  const patch = async (id: string, updates: Partial<AdminReview>) => {
    await aFetch('/api/admin/reviews', { method: 'PATCH', body: JSON.stringify({ id, ...updates }) });
    setReviews(prev => prev.map(r => r.id === id ? { ...r, ...updates } : r));
  };

  const remove = async (id: string) => {
    if (!confirm('Delete this review permanently?')) return;
    await aFetch('/api/admin/reviews', { method: 'DELETE', body: JSON.stringify({ id }) });
    setReviews(prev => prev.filter(r => r.id !== id));
  };

  const filtered = reviews.filter(r => {
    if (filter === 'pending' && r.approved) return false;
    if (filter === 'approved' && !r.approved) return false;
    if (rrating !== 'all' && Math.round(r.rating) !== Number(rrating)) return false;
    if (rproduct !== 'all' && r.product_id !== rproduct) return false;
    return true;
  });

  // Only products that actually have reviews, each with its count. Listing all
  // 13 would fill the menu with options that select nothing, and the counts are
  // what make it useful — they answer "which products have feedback?" without
  // clicking through.
  const productOptions = Array.from(
    reviews.reduce((m, r) => m.set(r.product_id, (m.get(r.product_id) ?? 0) + 1), new Map<string, number>()),
  ).sort((a, b) => (pnames[a[0]] ?? a[0]).localeCompare(pnames[b[0]] ?? b[0]));

  const pending = reviews.filter(r => !r.approved).length;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Reviews</h2>
          {pending > 0 && <p style={{ fontSize: 13, color: 'var(--warn)', margin: '4px 0 0' }}>{pending} pending approval</p>}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {(['pending', 'approved', 'all'] as const).map(f => (
            <button key={f} onClick={() => setFilter(f)}
              className={'btn btn-sm' + (filter === f ? ' btn-primary' : ' btn-ghost')}
              style={{ fontSize: 13, textTransform: 'capitalize' }}>
              {f}{f === 'pending' && pending > 0 ? ` (${pending})` : ''}
            </button>
          ))}
          {productOptions.length > 1 && (
            <select value={rproduct} onChange={e => setRproduct(e.target.value)} style={FBAR_SELECT}>
              <option value="all">All products ({reviews.length})</option>
              {productOptions.map(([id, n]) => (
                <option key={id} value={id}>{pnames[id] ?? id} ({n})</option>
              ))}
            </select>
          )}
          <select value={rrating} onChange={e => setRrating(e.target.value as typeof rrating)} style={FBAR_SELECT}>
            <option value="all">All ratings</option><option value="5">5★</option><option value="4">4★</option><option value="3">3★</option><option value="2">2★</option><option value="1">1★</option>
          </select>
          <select value={rsort} onChange={e => setRsort(e.target.value as typeof rsort)} style={FBAR_SELECT}><option value="new">Newest</option><option value="old">Oldest</option><option value="high">Highest rating</option><option value="low">Lowest rating</option></select>
        </div>
      </div>

      {loading ? (
        <p style={{ color: 'var(--ink-3)', fontSize: 14 }}>Loading…</p>
      ) : filtered.length === 0 ? (
        <div className="card" style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>
          {/* Names the filters actually in force. "No reviews." while a product
              and a rating are selected reads as "this product has none", which
              may be false — the reviews are there, just not 3-star ones. */}
          No {filter === 'all' ? '' : filter} reviews
          {rproduct !== 'all' && ` for ${pnames[rproduct] ?? rproduct}`}
          {rrating !== 'all' && ` at ${rrating}★`}.
          {(rproduct !== 'all' || rrating !== 'all') && (
            <button className="btn btn-ghost btn-sm" style={{ marginLeft: 10, fontSize: 13 }}
              onClick={() => { setRproduct('all'); setRrating('all'); }}>Clear filters</button>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {[...filtered].sort((a, b) => rsort === 'high' ? b.rating - a.rating : rsort === 'low' ? a.rating - b.rating : rsort === 'old' ? +new Date(a.created_at) - +new Date(b.created_at) : +new Date(b.created_at) - +new Date(a.created_at)).map(r => (
            <div key={r.id} className="card" style={{ padding: '18px 20px', borderLeft: `3px solid ${r.approved ? 'var(--forest)' : 'var(--warn)'}` }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6, flexWrap: 'wrap' }}>
                    <ReviewStars value={r.rating} />
                    <span style={{ fontWeight: 600, fontSize: 14 }}>{r.name}</span>
                    {r.role && <span style={{ fontSize: 12, color: 'var(--ink-4)' }}>{r.role}</span>}
                    <span className="mono" style={{ fontSize: 11, color: 'var(--ink-4)' }}>{r.product_id}</span>
                    <span style={{ fontSize: 11, color: 'var(--ink-4)' }}>{new Date(r.created_at).toLocaleDateString('en-CA')}</span>
                  </div>
                  <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--ink-2)', margin: 0 }}>{r.comment}</p>
                  {r.email && <p style={{ fontSize: 12, color: 'var(--ink-4)', marginTop: 6 }}>{r.email}</p>}
                  {/* Shown before the approve decision, not after. A customer
                      photo is public content the moment the review is approved,
                      and approving one sight-unseen is how something you would
                      never have published ends up on a product page. */}
                  {Array.isArray(r.images) && r.images.length > 0 && (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '10px 0' }}>
                      {r.images.map((src: string) => (
                        <a key={src} href={src} target="_blank" rel="noreferrer noopener" style={{ lineHeight: 0 }}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={src} alt="Customer photo awaiting review" width={72} height={72}
                            style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--line)' }} />
                        </a>
                      ))}
                    </div>
                  )}
                  <ReplyEditor review={r} onSave={(text) => patch(r.id, { owner_reply: text })} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 }}>
                  {!r.approved ? (
                    <button className="btn btn-sm btn-primary" style={{ fontSize: 12 }} onClick={() => patch(r.id, { approved: true })}>Approve</button>
                  ) : (
                    <button className="btn btn-sm btn-ghost" style={{ fontSize: 12 }} onClick={() => patch(r.id, { approved: false })}>Unapprove</button>
                  )}
                  <button
                    className="btn btn-sm"
                    style={{ fontSize: 12, background: (r.verified ?? true) ? 'var(--sage-tint)' : 'var(--paper-2)', color: (r.verified ?? true) ? 'var(--forest)' : 'var(--ink-3)', border: '1px solid var(--line)' }}
                    onClick={() => patch(r.id, { verified: !(r.verified ?? true) })}
                    title="Show a Verified badge on this review">
                    {(r.verified ?? true) ? '✓ Verified' : 'Unverified'}
                  </button>
                  <button
                    className="btn btn-sm"
                    style={{ fontSize: 12, background: r.featured ? 'var(--amber)' : 'var(--paper-2)', color: r.featured ? '#fff' : 'var(--ink-3)', border: '1px solid var(--line)' }}
                    onClick={() => patch(r.id, { featured: !r.featured })}
                    title="Featured reviews appear on the homepage">
                    {r.featured ? '★ Featured' : '☆ Feature'}
                  </button>
                  <button className="btn btn-sm btn-ghost" style={{ fontSize: 12, color: '#c0392b', borderColor: '#fce8e8' }} onClick={() => remove(r.id)}>Delete</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}


interface EmailTpl { key: string; label: string; description: string; placeholders: { key: string; desc: string }[]; subject: string; body: string; customized: boolean; defaultSubject: string; defaultBody: string; }

// /admin → Emails → "Payment instructions".
//
// 🔴 **NOT a new sidebar item.** The nav's vertical budget is spent (see
// CLAUDE.md, "Admin panel layout"), and a new *section* would also need a new
// permission — which is baked into the session token at login, so it would be
// invisible to every signed-in admin until granted AND they signed in again.
// That is exactly why Form inquiries is a sub-view of Messages rather than a
// fifteenth item, and the same answer applies here.
// 🔑 **Emails is the right tab rather than merely the cheapest one**: these two
// values are placeholders in the order-confirmation template edited three
// cards below, so the screen that renders `{{etransferQuestion}}` is the screen
// that sets it.
function PaymentInstructionsCard() {
  const pInput: React.CSSProperties = { width: '100%', padding: '10px 14px', fontFamily: 'var(--sans)', fontSize: 14, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' };
  const pLabel: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--ink-2)', margin: '0 0 6px' };

  const [draft, setDraft] = useState<EtransferDraft | null>(null);
  const [saved, setSaved] = useState<EtransferDraft | null>(null);
  const [defaults, setDefaults] = useState<EtransferPayment | null>(null);
  const [differs, setDiffers] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);

  const load = () => {
    aFetch('/api/admin/payment-info')
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(d => {
        const p: EtransferDraft = { autodeposit: !!d.pay?.autodeposit, question: d.pay?.question ?? '', answer: d.pay?.answer ?? '' };
        setDraft(p); setSaved(p); setDefaults(d.defaults ?? null); setDiffers(!!d.differs);
      })
      .catch(() => setLoadFailed(true));
  };
  useEffect(load, []);

  if (loadFailed) {
    // 🔴 Says so rather than rendering an empty form. A blank question box that
    // looks editable is one Save away from wiping the live value.
    return (
      <div className="card" style={{ padding: '20px 24px', marginBottom: 18, border: '1px solid var(--warn)' }}>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>Payment instructions</div>
        <p style={{ fontSize: 13.5, color: 'var(--warn)' }}>
          Couldn&apos;t load the current settings, so they are not shown — reload to try again.
          Nothing has changed on the site.
        </p>
      </div>
    );
  }
  if (!draft || !saved) return null;

  const errors = validateEtransferPayment(draft);
  const warnings = etransferWarnings(draft);
  const dirty = draft.autodeposit !== saved.autodeposit
    || draft.question.trim() !== saved.question.trim()
    || draft.answer.trim() !== saved.answer.trim();

  const set = <K extends keyof EtransferDraft>(k: K, v: EtransferDraft[K]) =>
    setDraft(d => (d ? { ...d, [k]: v } : d));

  const save = async () => {
    if (errors.length) return;
    setBusy(true);
    try {
      // ⚠️ `aFetch` does not throw on a 4xx — the rule this panel keeps
      // relearning. A refused write that reported "Saved" would leave the owner
      // believing customers are being given a password the store never stored.
      const r = await aFetch('/api/admin/payment-info', { method: 'PUT', body: JSON.stringify(draft) });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.ok) {
        const p: EtransferDraft = { autodeposit: !!d.pay?.autodeposit, question: d.pay?.question ?? '', answer: d.pay?.answer ?? '' };
        setDraft(p); setSaved(p); setDefaults(d.defaults ?? null); setDiffers(!!d.differs);
        setNotice('Saved — live on the site within a minute.');
        setTimeout(() => setNotice(''), 4000);
      } else {
        setNotice(d.error || `Could not save (HTTP ${r.status})`);
      }
    } catch { setNotice('Could not reach the server'); }
    setBusy(false);
  };

  return (
    <div className="card" style={{ padding: '20px 24px', marginBottom: 18 }}>
      <div style={{ fontSize: 15, fontWeight: 700 }}>Payment instructions</div>
      <div style={{ fontSize: 13, color: 'var(--ink-3)', margin: '2px 0 14px' }}>
        What a customer paying by e-Transfer is told to type into their banking app. Shown on the
        order screen, on their order page, and in the order confirmation email.
      </div>

      {/* The switch that decides whether any of it is shown at all. */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
        padding: '10px 14px', marginBottom: 14, borderRadius: 'var(--r-sm)',
        background: draft.autodeposit ? 'var(--paper-2)' : 'var(--warn-bg)', border: '1px solid var(--line)',
      }}>
        <span style={{ fontSize: 13.5, fontWeight: 600, color: draft.autodeposit ? 'var(--ink-2)' : 'var(--warn)' }}>
          {draft.autodeposit
            ? 'Auto-deposit is ON — the bank never asks for a security question, so none is shown.'
            : 'Auto-deposit is OFF — the customer must set the question and answer below.'}
        </span>
        <button className="btn btn-ghost btn-sm" onClick={() => set('autodeposit', !draft.autodeposit)}>
          {draft.autodeposit ? 'Turn auto-deposit off' : 'Turn auto-deposit on'}
        </button>
      </div>

      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)' }}>
        <div>
          <label style={pLabel} htmlFor="et-q">Security question</label>
          <input id="et-q" style={pInput} value={draft.question} maxLength={ETRANSFER_MAX_QUESTION}
            onChange={e => set('question', e.target.value)} />
        </div>
        <div>
          <label style={pLabel} htmlFor="et-a">Answer</label>
          <input id="et-a" style={pInput} value={draft.answer} maxLength={ETRANSFER_MAX_ANSWER}
            onChange={e => set('answer', e.target.value)} />
        </div>
      </div>

      {/* 🔴 THE ANSWER MUST MATCH THE BANK, and nothing here can check that.
          It is the one value in the panel whose correctness lives entirely
          outside this system, so the screen says so instead of implying the
          save is the end of the job. */}
      <p style={{ fontSize: 12.5, color: 'var(--ink-3)', margin: '10px 0 0', lineHeight: 1.55 }}>
        Set the <strong>same answer in your bank</strong> first. Interac compares it character for
        character, and nothing here can check what your account expects — if the two differ, every
        e-Transfer becomes unclaimable and nothing on this site will report it.
      </p>

      {warnings.map((w, i) => (
        <p key={i} style={{ fontSize: 12.5, color: 'var(--warn)', margin: '8px 0 0', lineHeight: 1.5 }}>⚠️ {w}</p>
      ))}
      {errors.map((e, i) => (
        <p key={i} style={{ fontSize: 12.5, color: 'var(--forest)', margin: '8px 0 0', fontWeight: 600, lineHeight: 1.5 }}>{e}</p>
      ))}

      {/* 🔴 The drift warning. Once a value is stored, the constant compiled
          into the site is a STALE FALLBACK: a customer whose browser cannot
          reach the settings is shown it, and their bank refuses the transfer.
          Nothing in the code can close that, so it is made visible to the only
          person who can — at the moment they create it, naming the file and
          the exact value. See src/lib/etransferPayment.ts. */}
      {differs && defaults && (
        <div style={{
          marginTop: 14, padding: '10px 14px', borderRadius: 'var(--r-sm)',
          background: 'var(--warn-bg)', border: '1px solid var(--warn)', fontSize: 12.5, lineHeight: 1.6,
        }}>
          {/* ⚠️ The word "developer" must not appear anywhere in this panel —
              `adminDevSections.test.ts` greps the whole file for it, because
              nothing an owner can read may reveal that the role exists. This
              copy said it and the guard caught it. */}
          <strong style={{ color: 'var(--warn)' }}>This still needs a code change.</strong>{' '}
          These settings no longer match the values built into the site
          (<span className="mono">{defaults.question}</span> / <span className="mono">{defaults.answer}</span>),
          which is what a customer is shown if their browser can&apos;t load this setting. Until the
          two agree, that customer would be given the old answer. Send{' '}
          <span className="mono">src/lib/etransferPayment.ts</span> to whoever maintains the site.
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 14, flexWrap: 'wrap' }}>
        <button className="btn btn-primary btn-sm" onClick={save} disabled={busy || !dirty || errors.length > 0}>
          {busy ? 'Saving…' : 'Save'}
        </button>
        {dirty && <span style={{ fontSize: 12.5, color: 'var(--ink-4)' }}>Unsaved changes</span>}
        {notice && <span style={{ fontSize: 12.5, color: 'var(--ink-2)', fontWeight: 600 }}>{notice}</span>}
      </div>
    </div>
  );
}

function EmailsSection() {
  const eInput: React.CSSProperties = { width: '100%', padding: '10px 14px', fontFamily: 'var(--sans)', fontSize: 14, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' };
  const eLabel: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--ink-2)', margin: '0 0 6px' };
  const [tpls, setTpls] = useState<EmailTpl[]>([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, { subject: string; body: string }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Record<string, string>>({});
  const [testTo, setTestTo] = useState('');
  // The abandoned-cart on/off switch. `null` = the server could not read it,
  // so no toggle is offered (a guessed state the owner then saves would flip it
  // over a blip); `undefined` = an older API that does not report it.
  const [cartOn, setCartOn] = useState<boolean | null | undefined>(undefined);

  const load = () => {
    aFetch('/api/admin/email-templates').then(r => r.json()).then(d => {
      const list: EmailTpl[] = d.templates || [];
      setCartOn(typeof d.abandonedCartEnabled === 'boolean' ? d.abandonedCartEnabled : d.abandonedCartEnabled === null ? null : undefined);
      setTpls(list);
      const dr: Record<string, { subject: string; body: string }> = {};
      list.forEach(t => { dr[t.key] = { subject: t.subject, body: t.body }; });
      setDrafts(dr); setLoading(false);
    });
  };
  useEffect(load, []);

  const flash = (k: string, m: string) => { setNotice(n => ({ ...n, [k]: m })); setTimeout(() => setNotice(n => { const x = { ...n }; delete x[k]; return x; }), 2600); };
  const setDraft = (k: string, f: 'subject' | 'body', v: string) => setDrafts(d => ({ ...d, [k]: { ...d[k], [f]: v } }));
  const save = async (k: string) => { setBusy(k); const r = await aFetch('/api/admin/email-templates', { method: 'PUT', body: JSON.stringify({ key: k, ...drafts[k] }) }); const d = await r.json(); flash(k, d.ok ? 'Saved' : (d.error || 'Error')); setBusy(null); if (d.ok) load(); };
  const reset = async (k: string) => { if (!confirm('Reset this email to its default wording?')) return; setBusy(k); await aFetch('/api/admin/email-templates?key=' + k, { method: 'DELETE' }); const t = tpls.find(x => x.key === k); if (t) setDrafts(d => ({ ...d, [k]: { subject: t.defaultSubject, body: t.defaultBody } })); flash(k, 'Reset to default'); setBusy(null); load(); };
  // `aFetch` does not throw on a 4xx, so the response is checked: a switch
  // that shows "Off" while the server refused the write is a reminder email
  // still going out to customers.
  const toggleCart = async () => {
    if (typeof cartOn !== 'boolean') return;
    const next = !cartOn;
    if (!next && !confirm('Stop sending the "you left something in your cart" email? No reminders go out until you switch it back on.')) return;
    setBusy('cart-toggle');
    try {
      const r = await aFetch('/api/admin/email-templates', { method: 'PATCH', body: JSON.stringify({ abandonedCartEnabled: next }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.ok) { setCartOn(next); flash('abandoned_cart', next ? 'Switched on' : 'Switched off'); }
      else flash('abandoned_cart', d.error || `Could not save (HTTP ${r.status})`);
    } catch { flash('abandoned_cart', 'Could not reach the server'); }
    setBusy(null);
  };
  const test = async (k: string) => { if (!testTo) { flash(k, 'Enter a test email up top'); return; } setBusy(k + '-t'); const r = await aFetch('/api/admin/email-templates', { method: 'POST', body: JSON.stringify({ key: k, ...drafts[k], to: testTo }) }); const d = await r.json(); flash(k, d.ok ? 'Test sent ✓' : (d.error || 'Error')); setBusy(null); };

  if (loading) return <p style={{ color: 'var(--ink-3)' }}>Loading…</p>;
  return (
    <div>
      <div style={{ marginBottom: 18 }}>
        <h2 style={{ fontSize: 20, marginBottom: 6 }}>Emails</h2>
        <p style={{ fontSize: 14, color: 'var(--ink-3)' }}>Edit the emails sent to customers. The <span className="mono">{'{{tags}}'}</span> shown on each fill in automatically — leave them in place. Body is HTML.</p>
      </div>
      <div className="card" style={{ padding: '14px 16px', marginBottom: 18, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <input value={testTo} onChange={e => setTestTo(e.target.value)} placeholder="you@email.com" style={{ ...eInput, maxWidth: 260 }} />
        <span style={{ fontSize: 12.5, color: 'var(--ink-4)' }}>Send yourself a test of any email below (uses sample data).</span>
      </div>
      {/* Above the templates: the order-confirmation template three cards down
          renders {{etransferQuestion}} / {{etransferAnswer}}, and this is where
          those two come from. */}
      <PaymentInstructionsCard />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {tpls.map(t => (
          <div key={t.key} className="card" style={{ padding: '20px 24px' }}>
            <div style={{ fontSize: 15, fontWeight: 700 }}>{t.label}{t.customized && <span style={{ marginLeft: 8, fontSize: 11, color: 'var(--forest)', fontWeight: 600 }}>· customized</span>}</div>
            <div style={{ fontSize: 13, color: 'var(--ink-3)', margin: '2px 0 12px' }}>{t.description}</div>
            {t.key === 'abandoned_cart' && cartOn !== undefined && (
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
                padding: '10px 14px', marginBottom: 14, borderRadius: 'var(--r-sm)',
                background: cartOn === false ? 'var(--warn-bg)' : 'var(--paper-2)',
                border: '1px solid var(--line)',
              }}>
                <span style={{ fontSize: 13.5, color: cartOn === false ? 'var(--warn)' : 'var(--ink-2)', fontWeight: 600 }}>
                  {cartOn === null
                    ? "Couldn't read whether this email is switched on — reload to try again."
                    : cartOn
                      ? 'On — sent automatically once a day to shoppers who left checkout without ordering.'
                      : 'Off — this email is not being sent to anyone.'}
                </span>
                {cartOn !== null && (
                  <button
                    className={'btn btn-sm ' + (cartOn ? 'btn-ghost' : 'btn-primary')}
                    role="switch" aria-checked={cartOn}
                    onClick={toggleCart} disabled={busy === 'cart-toggle'}>
                    {busy === 'cart-toggle' ? 'Saving…' : cartOn ? 'Turn off' : 'Turn on'}
                  </button>
                )}
              </div>
            )}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
              {t.placeholders.map(p => <span key={p.key} className="mono" title={p.desc} style={{ fontSize: 11.5, background: 'var(--paper-2)', border: '1px solid var(--line)', borderRadius: 6, padding: '3px 7px', color: 'var(--ink-2)' }}>{'{{' + p.key + '}}'}</span>)}
            </div>
            <label style={eLabel}>Subject</label>
            <input value={drafts[t.key]?.subject || ''} onChange={e => setDraft(t.key, 'subject', e.target.value)} style={eInput} />
            <label style={{ ...eLabel, marginTop: 12 }}>Body (HTML)</label>
            <textarea value={drafts[t.key]?.body || ''} onChange={e => setDraft(t.key, 'body', e.target.value)} rows={9} style={{ ...eInput, fontFamily: 'var(--mono)', fontSize: 12.5, lineHeight: 1.5, resize: 'vertical' }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <button className="btn btn-primary btn-sm" onClick={() => save(t.key)} disabled={busy === t.key}>{busy === t.key ? 'Saving…' : 'Save'}</button>
              <button className="btn btn-ghost btn-sm" onClick={() => test(t.key)} disabled={busy === t.key + '-t'}>{busy === t.key + '-t' ? 'Sending…' : 'Send test'}</button>
              <button className="btn btn-ghost btn-sm" onClick={() => reset(t.key)}>Reset to default</button>
              {notice[t.key] && <span style={{ fontSize: 13, color: 'var(--forest)', fontWeight: 600 }}>{notice[t.key]}</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// `status` and `failed_count` are optional so a panel running against a database
// where 2026_08_campaign_recipients.sql hasn't been applied yet still renders the
// history instead of throwing — the whole tab is one client component, so one
// undefined read takes down the page, not just this list.
interface Campaign { id: string; subject: string; discount_code: string | null; recipient_count: number; sent_count: number; created_at: string; status?: string; failed_count?: number; }

interface DeliveryReport {
  counts?: DeliveryCounts;
  rows?: RecipientRow[];
  reasons?: { reason: string; count: number }[];
  truncated?: boolean;
  /** Already subscribed when this went out, and never queued at all. */
  missed?: string[];
  missedTruncated?: boolean;
  error?: string;
}

/**
 * The addresses that DID receive a campaign.
 *
 * Fetched on demand rather than with the report above — `sent` is the big half
 * of a campaign, so loading it every time a row is opened would make the
 * screen the slow part of the feature.
 */
interface DeliveredList {
  delivered?: string[];
  total?: number;
  truncated?: boolean;
  error?: string;
}

/**
 * Who received one campaign and who did not.
 *
 * 🔴 **`failed` and `pending` are shown SEPARATELY and never added together.**
 * Both mean "did not receive it", and they need opposite actions: pending is
 * finished by pressing Resume, failed is not retried by it. One combined
 * number would make a resumable campaign look broken, and the obvious fix for
 * a broken campaign — send it again — double-emails everyone who already got
 * it, which is the failure the recipient table exists to prevent.
 */
function DeliveryPanel({ report, loading, onRetry, sending, delivered, deliveredLoading, onShowDelivered }: {
  report: DeliveryReport | null; loading: boolean;
  onRetry: () => void; sending: boolean;
  delivered: DeliveredList | null; deliveredLoading: boolean; onShowDelivered: () => void;
}) {
  const [copied, setCopied] = useState('');
  if (loading) return <div style={{ fontSize: 13, color: 'var(--ink-3)', paddingTop: 10 }}>Loading…</div>;
  if (!report) return null;
  if (report.error) {
    return (
      <div style={{ fontSize: 13, color: 'var(--warn)', paddingTop: 10, flexBasis: '100%' }}>{report.error}</div>
    );
  }
  const c = report.counts || { sent: 0, failed: 0, pending: 0, total: 0 };
  const rows = report.rows || [];
  const missed = notDelivered(c);
  const neverSent = report.missed || [];

  // ⚠️ Only ever claims success after the clipboard write RESOLVED. The call
  // fails in an insecure context and in some locked-down webviews, and saying
  // "Copied" anyway means the owner pastes whatever was there before and does
  // not check — the rule `CopyField` already carries.
  const copy = async (what: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(''), 1400); }
    catch { setCopied('failed'); setTimeout(() => setCopied(''), 2400); }
  };

  const chip = (label: string, n: number, color: string) => (
    <span style={{ fontSize: 12.5, fontWeight: 600, color, background: 'var(--paper-2)', border: '1px solid var(--line)', borderRadius: 999, padding: '3px 10px' }}>
      {n} {label}
    </span>
  );

  return (
    <div style={{ flexBasis: '100%', marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {chip('received it', c.sent, 'var(--ok)')}
        {c.failed > 0 && chip('failed', c.failed, 'var(--forest-text)')}
        {c.pending > 0 && chip('never attempted', c.pending, 'var(--warn)')}
        <span style={{ fontSize: 12.5, color: 'var(--ink-4)' }}>of {c.total} on the list</span>
      </div>

      {/* The delivered addresses, on request. ⚠️ Its own fetch: on a large
          campaign this is nearly every row, and it is wanted far less often
          than the list of people who missed it. */}
      {c.sent > 0 && (
        <div style={{ marginTop: 10 }}>
          {!delivered && (
            <button className="btn btn-sm" onClick={onShowDelivered} disabled={deliveredLoading}>
              {deliveredLoading ? 'Loading…' : `Show the ${c.sent} who got it`}
            </button>
          )}
          {delivered?.error && (
            <p style={{ fontSize: 12.5, color: 'var(--warn)', margin: '4px 0 0' }}>{delivered.error}</p>
          )}
          {delivered && !delivered.error && (
            <>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                <button className="btn btn-sm" onClick={() => copy('sent', (delivered.delivered || []).join('\n'))}>
                  {copied === 'sent' ? 'Copied ✓' : copied === 'failed' ? 'Select it' : `Copy the ${(delivered.delivered || []).length} who got it`}
                </button>
              </div>
              {delivered.truncated && (
                <p style={{ fontSize: 12, color: 'var(--warn)', margin: '0 0 6px' }}>
                  Showing the first {(delivered.delivered || []).length} of {delivered.total}.
                </p>
              )}
              <textarea
                readOnly
                rows={Math.min(8, Math.max(3, (delivered.delivered || []).length))}
                value={(delivered.delivered || []).join('\n')}
                style={{ width: '100%', fontFamily: 'var(--mono)', fontSize: 11.5, padding: 8, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper-2)', color: 'var(--ink-2)' }}
              />
            </>
          )}
        </div>
      )}

      {/* 🔴 The one control that acts on everyone who missed it — the failed,
          the never attempted AND the never queued. Resume covers only the
          middle one, so without this the panel named two groups it gave no way
          to reach. The server recomputes the list; nothing is sent from here.
          Says "nobody is emailed twice" because that is the fear that stops
          somebody pressing it, and it is true by construction: a delivered
          address is never re-queued. */}
      {(missed > 0 || neverSent.length > 0) && (
        <div style={{ marginTop: 12 }}>
          <button className="btn btn-primary btn-sm" onClick={onRetry} disabled={sending}>
            {sending ? 'Sending…' : `Send to the ${missed + neverSent.length} who didn’t get it`}
          </button>
          <p style={{ fontSize: 12.5, color: 'var(--ink-3)', margin: '6px 0 0' }}>
            Sends the same email to everyone above and nobody else. Anyone who already
            received it is skipped, so this is safe to press more than once.
          </p>
        </div>
      )}

      {(report.reasons || []).length > 0 && (
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-2)', marginBottom: 4 }}>Why they failed</div>
          {(report.reasons || []).map(r => (
            <div key={r.reason} style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>
              <strong>{r.count}</strong> — {r.reason}
            </div>
          ))}
        </div>
      )}

      {/* 🔴 Never QUEUED — invisible to every count above, because these
          people have no recipient row at all. A send truncated by the
          1000-row cap reports "1000 of 1000, all delivered" and looks
          flawless precisely because the missing ones are missing. Only the
          subscriber list can answer it, so it is answered separately and
          said loudly. */}
      {neverSent.length > 0 && (
        <div style={{ marginTop: 12, padding: '10px 12px', border: '1px solid var(--line)', borderLeft: '3px solid var(--forest-text)', borderRadius: 'var(--r-sm)', background: 'var(--paper-2)' }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--forest-text)' }}>
            {neverSent.length} subscriber{neverSent.length === 1 ? '' : 's'} were never even queued
          </div>
          <p style={{ fontSize: 12.5, color: 'var(--ink-3)', margin: '4px 0 8px' }}>
            They were already on the list when this went out and have no record against this
            campaign at all — so none of the numbers above count them. This is what the
            1,000-row send limit did before it was fixed. They can be sent a fresh copy.
          </p>
          {report.missedTruncated && (
            <p style={{ fontSize: 12, color: 'var(--warn)', margin: '0 0 6px' }}>
              Showing the first {neverSent.length}. There may be more.
            </p>
          )}
          <button className="btn btn-sm" onClick={() => copy('missed', neverSent.join('\n'))}>
            {copied === 'missed' ? 'Copied ✓' : `Copy the ${neverSent.length} addresses`}
          </button>
          <textarea
            readOnly
            rows={Math.min(6, Math.max(2, neverSent.length))}
            value={neverSent.join('\n')}
            style={{ width: '100%', marginTop: 6, fontFamily: 'var(--mono)', fontSize: 11.5, padding: 8, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink-2)' }}
          />
        </div>
      )}

      {missed === 0 && neverSent.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--ok)', margin: '10px 0 0' }}>Everyone on the list received this.</p>
      ) : missed === 0 ? null : (
        <div style={{ marginTop: 10 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
            <button className="btn btn-sm" onClick={() => copy('all', recipientLines(rows).join('\n'))}>
              {copied === 'all' ? 'Copied ✓' : copied === 'failed' ? 'Select it' : `Copy the ${missed} who didn’t get it`}
            </button>
          </div>
          {report.truncated && (
            <p style={{ fontSize: 12, color: 'var(--warn)', margin: '0 0 6px' }}>
              Showing the first {rows.length}. There are more.
            </p>
          )}
          <textarea
            readOnly
            rows={Math.min(8, Math.max(3, rows.length))}
            value={recipientLines(rows).join('\n')}
            style={{ width: '100%', fontFamily: 'var(--mono)', fontSize: 11.5, padding: 8, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper-2)', color: 'var(--ink-2)' }}
          />
        </div>
      )}
    </div>
  );
}

function CampaignsSection() {
  const eInput: React.CSSProperties = { width: '100%', padding: '10px 14px', fontFamily: 'var(--sans)', fontSize: 14, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' };
  const eLabel: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--ink-2)', margin: '0 0 6px' };
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [code, setCode] = useState('');
  const [subs, setSubs] = useState(0);
  const [history, setHistory] = useState<Campaign[]>([]);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState('');
  // Which campaign's delivery breakdown is open, and the report for it.
  const [openId, setOpenId] = useState('');
  const [report, setReport] = useState<DeliveryReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [delivered, setDelivered] = useState<DeliveredList | null>(null);
  const [deliveredLoading, setDeliveredLoading] = useState(false);
  // Readiness, read from the same GET. Each field defaults to the OPTIMISTIC
  // value: an older deployment's response carries none of them, and a warning
  // banner shown because a key is missing from the payload — rather than from
  // the environment — would be a false alarm nobody could act on.
  const [ready, setReady] = useState<{ email: boolean; address: boolean; testTo: string[] }>({ email: true, address: true, testTo: [] });
  // Which configured admin address the test goes to. `null` = all of them,
  // which is the default and the old behaviour. This is an INDEX into
  // ready.testTo, never an address: the request may only pick among
  // destinations the server already resolved. See pickTestRecipients.
  const [testPick, setTestPick] = useState<number | null>(null);
  // A free-typed destination — for checking how it renders in Outlook, or
  // sending a draft to the client. '' means use the picker above instead.
  const [testOther, setTestOther] = useState('');
  const [testToOther, setTestToOther] = useState(false);

  const load = () => {
    aFetch('/api/admin/campaigns').then(r => r.json()).then(d => {
      setSubs(d.subscriberCount || 0);
      setHistory(d.campaigns || []);
      setReady({
        email: d.emailConfigured !== false,
        address: d.hasBusinessAddress !== false,
        testTo: Array.isArray(d.testTo) ? d.testTo : (d.testTo ? [d.testTo] : []),
      });
    });
  };
  useEffect(load, []);

  // Sends one copy to the admin's own address. No campaign row, no recipients,
  // so it can be pressed as often as you like — and it is the only way to see
  // the email before an irreversible send to the whole list.
  const sendTest = async () => {
    if (!subject.trim() || !body.trim()) { setTestResult('Add a subject and body first.'); return; }
    setTesting(true); setTestResult('');
    const res = await aFetch('/api/admin/campaigns', {
      method: 'POST',
      body: JSON.stringify({ test: true, subject, body, discountCode: code.trim() || undefined,
        // A position, not an address — the server can only narrow its own list.
        // A typed address wins; otherwise a position in the server's own list.
        ...(testToOther ? { testEmail: testOther.trim() } : testPick === null ? {} : { testIndex: testPick }) }),
    });
    // aFetch does not throw on 4xx/5xx, so the body decides — reporting a
    // refusal as success here would be worse than anywhere else in the panel,
    // because the owner would conclude sending works and blast the real list.
    const d = await res.json().catch(() => ({}));
    setTesting(false);
    setTestResult(d?.ok ? `Test sent to ${d.to}. Check your inbox before sending to everyone.` : (d?.error || 'Could not send the test.'));
  };

  // A campaign is sent in slices: each request sends what it can inside the
  // serverless time limit and reports how many are left, so this keeps calling
  // until `done`. One request can never finish a real list — that's what used to
  // make a big send silently stop partway.
  //
  // `campaignId` is passed on every call after the first, so a resumed run picks
  // up the same campaign instead of queueing everyone again.
  const runSlices = async (first: () => Promise<Response>) => {
    // Clear the test line too: "Test sent to you" left on screen beside a real
    // send in progress reads as a report about the campaign.
    setSending(true); setResult(''); setTestResult('');
    let res = await first();
    let d = await res.json().catch(() => ({}));

    while (d?.ok && !d.done) {
      setResult(`Sending… ${d.sent} of ${d.total} sent${d.failed ? `, ${d.failed} failed` : ''}. Keep this tab open.`);
      res = await aFetch('/api/admin/campaigns', { method: 'POST', body: JSON.stringify({ campaignId: d.campaignId }) });
      const next = await res.json().catch(() => ({}));
      // No forward progress means retrying will just spin — stop and say so
      // rather than looping forever against a broken provider.
      if (!next?.ok || (next.sent === d.sent && next.failed === d.failed && !next.done)) {
        setResult(next?.error
          || `Stopped with ${d.remaining} still to send. Nothing was lost — press Resume to continue.`);
        setSending(false); load();
        return;
      }
      d = next;
    }

    setSending(false);
    if (d?.ok) {
      setResult(d.failed
        ? `Finished: ${d.sent} sent, ${d.failed} could not be delivered.`
        : `Sent to all ${d.sent} subscriber${d.sent === 1 ? '' : 's'}.`);
      setSubject(''); setBody(''); setCode('');
    } else {
      setResult(d?.error || 'Could not send.');
    }
    load();
  };

  // Pre-fill from a template. 🔴 A draft the owner has typed is never
  // overwritten without asking — the textarea holds unsaved work and there is
  // no undo. An empty form, or one still holding an untouched template, is
  // replaced silently, so switching templates costs no click.
  const applyTemplate = (t: CampaignTemplate) => {
    if (templateWouldOverwrite(subject, body) && !confirm(`Replace the subject and body you have written with the "${t.label}" template?`)) return;
    setSubject(t.subject); setBody(t.body); setResult(''); setTestResult('');
  };

  const send = async () => {
    if (!subject.trim() || !body.trim()) { setResult('Add a subject and body first.'); return; }
    // A template's [PRODUCT NAME] going to the whole list is the one way the
    // templates could embarrass the store, so the real send refuses while any
    // placeholder is left. A test send is still allowed — it is how the owner
    // previews the template.
    const unfilled = unfilledPlaceholders(subject + ' ' + body);
    if (unfilled.length) { setResult(`Fill in ${unfilled.join(', ')} before sending.`); return; }
    // 🔴 States the DURATION and that the tab has to stay open. Sends are
    // paced under the provider's per-second limit, so a big list takes a long
    // time and nothing else on this screen hints that. Someone expecting it to
    // finish in a moment closes the tab and the campaign stops half-sent —
    // recoverable, but only if they know to come back and press Resume.
    if (!confirm(
      `Send this email to ${subs} subscriber${subs === 1 ? '' : 's'}?\n\n`
      + `This takes ${describeSendTime(subs)}. Keep this tab open until it finishes.\n`
      + 'If it is interrupted you can press Resume — nobody is emailed twice.\n\n'
      + "This can't be undone.",
    )) return;
    await runSlices(() => aFetch('/api/admin/campaigns', {
      method: 'POST',
      body: JSON.stringify({ subject, body, discountCode: code.trim() || undefined }),
    }));
  };

  const resume = async (id: string) => {
    await runSlices(() => aFetch('/api/admin/campaigns', { method: 'POST', body: JSON.stringify({ campaignId: id }) }));
  };

  // Send the same campaign to everyone who did not receive it — the failed,
  // the never attempted and the never queued.
  //
  // ⚠️ The server recomputes who that is; this sends only the campaign id.
  // ⚠️ The report is RELOADED afterwards, not left on screen: it was fetched
  // before the send and every count in it is now stale, so leaving it would
  // show the same "N didn't get it" the owner has just acted on.
  const retryMissed = async (id: string) => {
    const n = (report?.counts ? notDelivered(report.counts) : 0) + (report?.missed?.length || 0);
    if (!confirm(
      `Send this email to the ${n} who didn't receive it?\n\n`
      + `This takes ${describeSendTime(n)}. Keep this tab open until it finishes.\n`
      + 'Anyone who already received it is skipped.',
    )) return;
    await runSlices(() => aFetch('/api/admin/campaigns', {
      method: 'POST',
      body: JSON.stringify({ campaignId: id, retryMissed: true }),
    }));
    setReportLoading(true);
    const res = await aFetch(`/api/admin/campaigns?recipients=${encodeURIComponent(id)}`);
    const d = await res.json().catch(() => ({}));
    setReportLoading(false);
    setReport(res.ok && !d.error ? d : { error: d.error || `Couldn't reload that (HTTP ${res.status}).` });
    // ⚠️ The delivered list was fetched BEFORE this send and no longer names
    // everyone who has the email — the same staleness the report above is
    // reloaded for. Cleared rather than refetched: it is the expensive half
    // and it is only on screen because somebody asked for it.
    setDelivered(null);
  };

  // 🔴 Fetched on open, never with the campaign list. A 10,000-recipient
  // campaign is 10,000 rows, and loading them for every row of the history —
  // on a tab the owner opens to write an email — would make the screen the
  // slow part of sending one.
  const openDelivery = async (id: string) => {
    // ⚠️ `delivered` is cleared with the report, or opening a second campaign
    // shows the first one's addresses under its counts.
    if (openId === id) { setOpenId(''); setReport(null); setDelivered(null); return; }
    setOpenId(id); setReport(null); setDelivered(null); setReportLoading(true);
    const res = await aFetch(`/api/admin/campaigns?recipients=${encodeURIComponent(id)}`);
    // ⚠️ `aFetch` does not throw on a 4xx — the rule this panel keeps
    // relearning. Reporting a refused read as an empty list would say "nobody
    // failed" about a campaign nobody could read.
    const d = await res.json().catch(() => ({}));
    setReportLoading(false);
    setReport(res.ok && !d.error ? d : { error: d.error || `Couldn't load that (HTTP ${res.status}).` });
  };

  // The addresses that DID receive it — its own request, on request.
  const showDelivered = async (id: string) => {
    setDeliveredLoading(true);
    const res = await aFetch(`/api/admin/campaigns?recipients=${encodeURIComponent(id)}&delivered=1`);
    const d = await res.json().catch(() => ({}));
    setDeliveredLoading(false);
    // ⚠️ A refused read must not render as an empty list. "Nobody received it"
    // is the worst wrong answer this panel can give, and it is exactly what a
    // 4xx would look like without this — `aFetch` does not throw.
    setDelivered(res.ok && !d.error ? d : { error: d.error || `Couldn't load that (HTTP ${res.status}).` });
  };

  return (
    <div>
      <div style={{ marginBottom: 18 }}>
        <h2 style={{ fontSize: 20, marginBottom: 6 }}>Campaigns</h2>
        <p style={{ fontSize: 14, color: 'var(--ink-3)' }}>Send a newsletter to your subscriber list. You have <strong>{subs}</strong> subscriber{subs === 1 ? '' : 's'}. An unsubscribe link is added automatically.</p>
      </div>
      {/* 🔴 Stated BEFORE the form, not on pressing Send. Both of these refuse or
          swallow a campaign, and both used to be discovered only after the email
          was written and the button pressed — on the one action in this panel
          that cannot be taken back. */}
      {!ready.email && (
        <div role="alert" style={{ padding: '12px 14px', marginBottom: 12, background: 'var(--warn-bg)', border: '1px solid var(--warn)', borderRadius: 8, color: 'var(--warn)', fontSize: 13, lineHeight: 1.5 }}>
          <strong>Email is not sending right now.</strong> There is no verified sending domain configured,
          so a campaign would be refused for every recipient. Send a test to yourself first — it fails the
          same way, and that is the fastest confirmation. Nothing is queued or lost in the meantime.
        </div>
      )}
      {!ready.address && (
        <div role="alert" style={{ padding: '12px 14px', marginBottom: 12, background: 'var(--warn-bg)', border: '1px solid var(--warn)', borderRadius: 8, color: 'var(--warn)', fontSize: 13, lineHeight: 1.5 }}>
          <strong>A mailing address is required before sending.</strong> Canadian anti-spam law requires a
          physical address in the footer of commercial email, so a campaign will be refused until
          BUSINESS_ADDRESS is set in the hosting environment. A test send still works, and shows you the
          footer exactly as customers would see it.
        </div>
      )}
      <div className="card" style={{ padding: '20px 24px', marginBottom: 22 }}>
        {/* Quiet buttons, not a menu: three short notes, each one click. The
            [BRACKETED] parts are for the owner to replace before sending; the
            unsubscribe link, mailing address and research-use line are added
            to every campaign automatically, so the templates do not repeat them. */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Start from a template:</span>
          {CAMPAIGN_TEMPLATES.map(t => (
            <button key={t.key} type="button" className="btn btn-ghost btn-sm" onClick={() => applyTemplate(t)} disabled={sending || testing}>{t.label}</button>
          ))}
        </div>
        <label style={eLabel}>Subject</label>
        <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="New batch just dropped — 15% off this week" style={eInput} />
        <label style={{ ...eLabel, marginTop: 12 }}>Body (HTML allowed)</label>
        <textarea value={body} onChange={e => setBody(e.target.value)} rows={8} placeholder="<h1>New arrivals</h1><p>Hi there — we just restocked…</p>" style={{ ...eInput, fontFamily: 'var(--mono)', fontSize: 12.5, lineHeight: 1.5, resize: 'vertical' }} />
        <label style={{ ...eLabel, marginTop: 12 }}>Discount code to feature (optional)</label>
        <input value={code} onChange={e => setCode(e.target.value)} placeholder="SUMMER15" style={{ ...eInput, maxWidth: 240, textTransform: 'uppercase' }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 16, flexWrap: 'wrap' }}>
          {/* Test first, then the real send — in that order on screen because
              that is the order they should be pressed in. The test is a quiet
              button beside the primary one, not a second call to action: there
              is one irreversible action here and it must stay the obvious one. */}
          <button className="btn btn-primary" onClick={send} disabled={sending || testing}>{sending ? 'Sending…' : `Send to ${subs} subscriber${subs === 1 ? '' : 's'}`}</button>
          <button className="btn btn-sm" onClick={sendTest} disabled={sending || testing}
            title={ready.testTo.length ? `Sends one copy to ${testPick === null ? ready.testTo.join(', ') : ready.testTo[testPick]}` : 'Sends one copy to your admin email address'}>
            {testing ? 'Sending test…' : 'Send test to myself'}
          </button>
          {/* 🔴 Only rendered when there is an actual choice to make. With one
              configured address a dropdown of one option is a control that
              cannot do anything, and it would imply the destination is more
              configurable than it is.
              ⚠️ The value posted is the INDEX, never the address — the server
              resolves its own list and this can only narrow it. A free-text
              "send to" box here would turn the campaigns permission into a way
              to mail arbitrary HTML from the store's signed domain to anyone,
              which is why the /api/admin/email-templates box is not the
              precedent to copy. */}
          {/* ⚠️ Rendered whenever there is ANY destination, not only when there
              are several: "Other address…" is a choice even with one admin
              configured, so the control is never a menu of one. */}
          {ready.testTo.length > 0 && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--ink-3)' }}>
              to
              <select
                value={testToOther ? 'other' : testPick === null ? 'all' : String(testPick)}
                onChange={e => {
                  const v = e.target.value;
                  setTestToOther(v === 'other');
                  if (v !== 'other') setTestPick(v === 'all' ? null : Number(v));
                }}
                style={{ ...eInput, padding: '5px 8px', fontSize: 13, width: 'auto', maxWidth: 230 }}
              >
                {ready.testTo.length > 1 && <option value="all">everyone ({ready.testTo.length})</option>}
                {ready.testTo.map((addr, i) => <option key={addr} value={i}>{addr}</option>)}
                <option value="other">Other address…</option>
              </select>
            </label>
          )}
          {testToOther && (
            <input
              type="email"
              value={testOther}
              onChange={e => setTestOther(e.target.value)}
              placeholder="someone@example.com"
              style={{ ...eInput, padding: '5px 8px', fontSize: 13, width: 'auto', maxWidth: 240 }}
            />
          )}
          {result && <span style={{ fontSize: 13.5, color: result.startsWith('Sent') ? 'var(--forest)' : 'var(--warn)', fontWeight: 600 }}>{result}</span>}
        </div>
        {/* Its own line, and its own state. Sharing `result` with the real send
            would let "Test sent" sit there reading as though the campaign had
            gone out — the one confusion a preview feature must not cause. */}
        {testResult && (
          <p style={{ fontSize: 13, marginTop: 10, marginBottom: 0, lineHeight: 1.5, fontWeight: 600, color: testResult.startsWith('Test sent') ? 'var(--forest)' : 'var(--warn)' }}>
            {testResult}
          </p>
        )}
        <p style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 10, marginBottom: 0, lineHeight: 1.5 }}>
          A campaign cannot be recalled once it starts. The test goes only to
          {testToOther
            ? <> <strong>{testOther.trim() || 'the address you type'}</strong></>
            : ready.testTo.length
              ? <> <strong>{testPick === null ? ready.testTo.join(', ') : ready.testTo[testPick]}</strong></>
              : ' your own admin address'}, creates no
          campaign, and can be repeated as often as you like.
          {testToOther && <> Sends to a typed address are capped at {TEST_SEND_MAX_PER_HOUR} an hour and recorded.</>}
        </p>
      </div>
      <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>Recent campaigns</h3>
      {history.length === 0 ? <p style={{ fontSize: 14, color: 'var(--ink-3)' }}>No campaigns sent yet.</p> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {history.map(c => (
            <div key={c.id} className="card" style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600 }}>{c.subject}</div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-4)' }}>{new Date(c.created_at).toLocaleString('en-CA')}{c.discount_code ? ` · code ${c.discount_code}` : ''}</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, whiteSpace: 'nowrap' }}>
                <div style={{ fontSize: 13, color: 'var(--ink-3)' }}>
                  {c.sent_count}/{c.recipient_count} sent
                  {c.failed_count ? <span style={{ color: 'var(--warn)', fontWeight: 600 }}> · {c.failed_count} failed</span> : null}
                </div>
                {/* An interrupted campaign stays 'sending' with its remaining
                    recipients queued, so finishing it is one click and cannot
                    re-send to anyone already done. */}
                {c.status === 'sending' && (
                  <button className="btn btn-sm" onClick={() => resume(c.id)} disabled={sending}>
                    {sending ? 'Sending…' : 'Resume'}
                  </button>
                )}
                {/* 🔴 "Who got it?" — the rows have existed since the recipient
                    migration and nothing ever read them, so the owner could see
                    HOW MANY and never WHICH ONES. Asked for directly:
                    "Not sure how to see who received and who didn't". */}
                <button className="btn btn-sm" onClick={() => openDelivery(c.id)}>
                  {openId === c.id ? 'Hide' : 'Who got it?'}
                </button>
              </div>
              {openId === c.id && (
                <DeliveryPanel
                  report={report}
                  loading={reportLoading}
                  sending={sending}
                  onRetry={() => retryMissed(c.id)}
                  delivered={delivered}
                  deliveredLoading={deliveredLoading}
                  onShowDelivered={() => showDelivered(c.id)}
                />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const USER_SECTIONS: [string, string][] = [['overview','Overview'],['orders','Orders'],['messages','Messages'],['customers','Customers'],['products','Products'],['promotions','Promotions'],['reviews','Reviews'],['blog','Blog'],['emails','Emails'],['campaigns','Campaigns'],['reports','Reports'],['subscribers','Subscribers'],['loyalty','Loyalty']];
interface AdminUser { id: string; email: string; name?: string; perms: string[]; active: boolean; created_at: string; }

function UsersSection() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState<{ email: string; name: string; password: string; perms: string[] }>({ email: '', name: '', password: '', perms: [] });
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  // Derived, never held in state. The role IS the tick list — keeping a second
  // copy is how the label and the boxes under it drift apart.
  //
  // 🔴 An EMPTY form is not "Custom", and the difference is the whole bug this
  // screen had. `roleFor([])` matches no preset and so answers `custom`, which
  // is correct for that function and wrong as a label here: "Custom" means
  // "sections ticked by hand", and on a blank form none have been. It read as a
  // settled choice, so the obvious path — type the three fields, press Add —
  // created an account with `perms: []` that could sign in and see nothing.
  const formRole = form.perms.length ? roleFor(form.perms) : NO_ROLE;

  const load = async () => {
    setLoading(true);
    try { const d = await aFetch('/api/admin/users').then(r => r.json()); if (Array.isArray(d.users)) setUsers(d.users); } catch {}
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const toggleFormPerm = (x: string) => setForm(f => ({ ...f, perms: f.perms.includes(x) ? f.perms.filter(y => y !== x) : [...f.perms, x] }));

  // Report a write the server refused. `aFetch` does NOT throw on a 4xx — the
  // rule this panel keeps relearning — so every call below reads `res.ok`.
  const refused = async (res: Response, fallback: string) => {
    const d = await res.json().catch(() => ({}));
    setNotice((d as { error?: string })?.error || fallback);
    setTimeout(() => setNotice(''), 5000);
  };

  const create = async () => {
    if (!form.email.trim() || form.password.length < 6) { setNotice('Email and a 6+ character password are required.'); return; }
    // 🔴 Refused here AND in the route. An account with no sections is not a
    // restricted account, it is a broken one: they sign in successfully, the
    // sidebar is empty and the panel shows "Nothing here". Nothing about that
    // screen says the account was created without access, so it reads as the
    // admin being down rather than as a step that was missed.
    if (form.perms.length === 0) { setNotice('Pick a role, or tick at least one section — an account with none can sign in and see nothing.'); return; }
    setSaving(true);
    const d = await aFetch('/api/admin/users', { method: 'POST', body: JSON.stringify(form) }).then(r => r.json());
    setSaving(false);
    if (d.error) { setNotice(d.error); return; }
    setForm({ email: '', name: '', password: '', perms: [] }); setShowForm(false); setNotice(''); load();
  };
  // 🔴 Optimistic, and ROLLED BACK when the write is refused. It used to update
  // the row and ignore the response, so a 403 from an expired session left the
  // tick sitting there looking saved — and it sprang back on the next reload,
  // hours later, with nothing to connect the two.
  const savePerms = async (u: AdminUser, next: string[]) => {
    const before = u.perms;
    setUsers(list => list.map(z => z.id === u.id ? { ...z, perms: next } : z));
    const res = await aFetch('/api/admin/users', { method: 'PATCH', body: JSON.stringify({ id: u.id, perms: next }) });
    if (!res.ok) {
      setUsers(list => list.map(z => z.id === u.id ? { ...z, perms: before } : z));
      await refused(res, 'Could not save that permission change.');
    }
  };
  const updatePerms = (u: AdminUser, x: string) =>
    savePerms(u, u.perms.includes(x) ? u.perms.filter(y => y !== x) : [...u.perms, x]);
  // Picking a role REPLACES the tick list rather than adding to it — a role is
  // an answer to "what does this person do", so leaving an old section ticked
  // would mean the label no longer describes the account. It is one PATCH, so
  // the label the owner picked and what is stored cannot end up half-applied.
  const applyRole = (u: AdminUser, role: string) => {
    if (role === CUSTOM_ROLE) return;
    savePerms(u, permsForRole(role));
  };
  const toggleActive = async (u: AdminUser) => {
    setUsers(list => list.map(z => z.id === u.id ? { ...z, active: !z.active } : z));
    const res = await aFetch('/api/admin/users', { method: 'PATCH', body: JSON.stringify({ id: u.id, active: !u.active }) });
    if (!res.ok) {
      // Same rollback, and it matters more here: a Disable that silently did
      // not take leaves somebody still able to sign in while the screen says
      // they cannot.
      setUsers(list => list.map(z => z.id === u.id ? { ...z, active: u.active } : z));
      await refused(res, 'Could not change that account.');
    }
  };
  const resetPw = async (u: AdminUser) => {
    const np = prompt(`New password for ${u.email} (min 6 characters):`);
    if (!np) return;
    const d = await aFetch('/api/admin/users', { method: 'PATCH', body: JSON.stringify({ id: u.id, password: np }) }).then(r => r.json());
    setNotice(d.error ? d.error : 'Password updated.'); setTimeout(() => setNotice(''), 2500);
  };
  const del = async (u: AdminUser) => {
    if (!confirm(`Delete ${u.email}? They will lose access.`)) return;
    const res = await aFetch('/api/admin/users', { method: 'DELETE', body: JSON.stringify({ id: u.id }) });
    if (!res.ok) { await refused(res, 'Could not delete that account.'); return; }
    load();
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 12, flexWrap: 'wrap' }}>
        <h2 style={{ fontSize: 20 }}>Users &amp; access</h2>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {notice && <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>{notice}</span>}
          {!showForm && <button className="btn btn-primary btn-sm" onClick={() => { setShowForm(true); setNotice(''); }}>+ Add user</button>}
        </div>
      </div>
      <div className="card" style={{ padding: '12px 16px', marginBottom: 16, fontSize: 13, color: 'var(--ink-2)' }}>
        Add team members and pick a role — it ticks the sections that go with the job. Change any tick afterwards and the role reads as <strong>Custom</strong>, which is fine: the ticks are what actually decide access. You (owner) always have full access; staff sign in with their email + password.
      </div>
      {showForm && (
        <div className="card" style={{ padding: 24, marginBottom: 16 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 16 }}>New user</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 14, marginBottom: 16 }}>
            <Field label="Email" value={form.email} onChange={v => setForm(f => ({ ...f, email: v }))} placeholder="andrew@example.com" />
            <Field label="Name" value={form.name} onChange={v => setForm(f => ({ ...f, name: v }))} placeholder="Andrew" />
            <Field label="Temp password (6+ chars)" value={form.password} onChange={v => setForm(f => ({ ...f, password: v }))} placeholder="At least 6 characters" autoComplete="new-password" />
          </div>
          <div style={{ marginBottom: 14 }}>
            <label style={{ display: 'block', fontSize: 12.5, color: 'var(--ink-3)', marginBottom: 6 }}>Role</label>
            <select
              value={formRole}
              onChange={e => { const r = e.target.value; if (r !== CUSTOM_ROLE && r !== NO_ROLE) setForm(f => ({ ...f, perms: permsForRole(r) })); }}
              style={{ padding: '9px 11px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--paper)', fontSize: 13.5, minWidth: 220 }}
            >
              {/* The blank form's state, and it is NOT "Custom" — see formRole.
                  Disabled so it can only ever be read, never re-chosen. */}
              {formRole === NO_ROLE && <option value={NO_ROLE} disabled>Choose a role…</option>}
              {ADMIN_ROLES.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
              {/* Only offered while it is the truth — "Custom" is what the ticks
                  add up to, never something to choose. */}
              {formRole === CUSTOM_ROLE && <option value={CUSTOM_ROLE}>Custom</option>}
            </select>
            <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 6 }}>
              {formRole === NO_ROLE
                ? 'Pick a role to tick the sections that go with the job, or tick them yourself below.'
                : roleHelp(formRole) || 'Sections ticked by hand.'}
            </div>
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginBottom: 8 }}>Allowed sections</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
            {USER_SECTIONS.map(([id, label]) => (
              <button key={id} onClick={() => toggleFormPerm(id)} style={{ fontSize: 12.5, fontWeight: 600, padding: '6px 12px', borderRadius: 999, cursor: 'pointer', border: '1px solid ' + (form.perms.includes(id) ? 'var(--forest)' : 'var(--line)'), background: form.perms.includes(id) ? 'var(--forest)' : 'var(--paper)', color: form.perms.includes(id) ? '#fff' : 'var(--ink-2)' }}>
                {form.perms.includes(id) ? '✓ ' : ''}{label}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn btn-primary btn-sm" onClick={create} disabled={saving}>{saving ? 'Adding…' : 'Add user'}</button>
            <button className="btn btn-ghost btn-sm" onClick={() => { setShowForm(false); setForm({ email: '', name: '', password: '', perms: [] }); }}>Cancel</button>
          </div>
        </div>
      )}
      {loading && <p style={{ color: 'var(--ink-3)' }}>Loading…</p>}
      {!loading && users.length === 0 && !showForm && <div className="card" style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>No staff users yet. Add one above.</div>}
      {users.map(u => (
        <div key={u.id} className="card" style={{ padding: '16px 20px', marginBottom: 12, opacity: u.active ? 1 : 0.6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14.5 }}>
                {u.name || u.email}
                {/* The role reads off the ticks below, so the two can never
                    disagree — there is nothing stored that could. */}
                <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--ink-3)', border: '1px solid var(--line)', borderRadius: 999, padding: '2px 8px', marginLeft: 8, verticalAlign: 'middle' }}>{roleLabel(roleFor(u.perms))}</span>
                {!u.active && <span style={{ fontSize: 11, color: 'var(--warn)', fontWeight: 600 }}> · disabled</span>}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>{u.email}</div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                value={roleFor(u.perms)}
                onChange={e => applyRole(u, e.target.value)}
                aria-label={`Role for ${u.email}`}
                style={{ padding: '5px 9px', borderRadius: 7, border: '1px solid var(--line)', background: 'var(--paper)', fontSize: 12 }}
              >
                {ADMIN_ROLES.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
                {roleFor(u.perms) === CUSTOM_ROLE && <option value={CUSTOM_ROLE}>Custom</option>}
              </select>
              <button className="btn btn-ghost btn-sm" style={{ fontSize: 12 }} onClick={() => resetPw(u)}>Reset password</button>
              <button className="btn btn-ghost btn-sm" style={{ fontSize: 12 }} onClick={() => toggleActive(u)}>{u.active ? 'Disable' : 'Enable'}</button>
              <button className="btn btn-ghost btn-sm" style={{ fontSize: 12, color: 'var(--warn)' }} onClick={() => del(u)}>Delete</button>
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
            {USER_SECTIONS.map(([id, label]) => (
              <button key={id} onClick={() => updatePerms(u, id)} style={{ fontSize: 11.5, fontWeight: 600, padding: '4px 10px', borderRadius: 999, cursor: 'pointer', border: '1px solid ' + (u.perms.includes(id) ? 'var(--forest)' : 'var(--line)'), background: u.perms.includes(id) ? 'var(--forest)' : 'var(--paper)', color: u.perms.includes(id) ? '#fff' : 'var(--ink-3)' }}>
                {u.perms.includes(id) ? '✓ ' : ''}{label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}


interface Subscriber { email: string; subscribed_at: string; source?: string; }

function SubscribersSection() {
  const [subs, setSubs] = useState<Subscriber[]>([]);
  const [counts, setCounts] = useState({ total: 0, week: 0, month: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'new' | 'old' | 'email'>('new');
  const [notice, setNotice] = useState('');
  const [sending, setSending] = useState('');
  // Email is the only key the API returns for a subscriber, so it's the
  // selection key too. A Set because this is membership-tested once per row on
  // every render, and the list runs to thousands.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [removing, setRemoving] = useState(false);
  // The bulk-add panel. Closed by default: this screen's everyday job is
  // reading and exporting the list, and an always-open textarea would put the
  // one irreversible-ish action on it above everything else.
  const [addOpen, setAddOpen] = useState(false);
  const [paste, setPaste] = useState('');
  const [importing, setImporting] = useState('');
  const [result, setResult] = useState<{ added: number; existing: number; rejected: number; needsMigration: boolean } | null>(null);
  // Parsed on every keystroke so the preview is live. Pure and cheap — a
  // regex over a few thousand short strings — and it is the whole point of the
  // panel: the owner sees what will be written BEFORE writing it.
  const parsed = useMemo(() => parseEmailList(paste), [paste]);

  const load = async () => {
    setLoading(true);
    try {
      const d = await aFetch('/api/admin/subscribers').then(r => r.json());
      if (d.subscribers) { setSubs(d.subscribers); setCounts({ total: d.total || 0, week: d.week || 0, month: d.month || 0 }); }
    } catch {}
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const sendDigest = async (period: 'week' | 'month') => {
    setSending(period); setNotice('');
    try {
      const d = await aFetch('/api/admin/subscribers', { method: 'POST', body: JSON.stringify({ period }) }).then(r => r.json());
      setNotice(d.error ? d.error : `Sent ${period === 'week' ? 'weekly' : 'monthly'} digest (${d.count} new) to your team email.`);
    } catch { setNotice('Failed to send.'); }
    setSending(''); setTimeout(() => setNotice(''), 4500);
  };

  const q = search.trim().toLowerCase();
  const shown = subs.filter(s => !q || s.email.toLowerCase().includes(q))
    .sort((a, b) => sort === 'email' ? a.email.localeCompare(b.email) : sort === 'old' ? +new Date(a.subscribed_at) - +new Date(b.subscribed_at) : +new Date(b.subscribed_at) - +new Date(a.subscribed_at));

  // Selection is confined to what's on screen. Selecting rows a filter is
  // hiding, then acting on them, is how a "remove 3" turns into a "remove 800".
  const shownEmails = shown.map(s => s.email);
  const selectedShown = shownEmails.filter(e => selected.has(e));
  const allShownSelected = shown.length > 0 && selectedShown.length === shown.length;

  const toggleOne = (email: string) => setSelected(prev => {
    const next = new Set(prev);
    if (next.has(email)) next.delete(email); else next.add(email);
    return next;
  });

  const toggleAllShown = () => setSelected(prev => {
    const next = new Set(prev);
    // Clearing removes only the visible rows, so a selection made under a
    // different filter isn't silently discarded by unticking this box.
    if (allShownSelected) shownEmails.forEach(e => next.delete(e));
    else shownEmails.forEach(e => next.add(e));
    return next;
  });

  // Exports what's on screen, or just the ticked rows when there are any — the
  // same rule as the Orders export, because the filters are how you pick a batch
  // to work on. It used to export the whole table regardless of the search box,
  // so "search, then export" quietly gave you everything.
  //
  // Built with toCsv rather than string concatenation: the old version wrote
  // `${email},${subscribed_at}` raw, so a display name containing a comma or a
  // quote would shift every later column. Email addresses can legitimately
  // contain both.
  const exportCsv = () => {
    const rows = selectedShown.length ? shown.filter(s => selected.has(s.email)) : shown;
    if (!rows.length) return;
    const csv = CSV_BOM + toCsv(
      ['Email', 'Signed up'],
      rows.map(s => [s.email, s.subscribed_at]),
    );
    const scope = selectedShown.length ? 'selected' : (q ? 'filtered' : 'all');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `7ohyea-subscribers-${scope}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  /**
   * 🔴 Sent in chunks, SEQUENTIALLY, and the count of what landed is read back
   * from each response rather than assumed.
   *
   * Jasmin's document is 1,193 addresses. One request would be a 40 KB body
   * against a serverless time budget, and a failure halfway would leave nobody
   * able to say which addresses made it. Chunked, a failure stops and reports
   * how far it got, and re-running is safe because the route inserts with
   * `ignoreDuplicates`.
   *
   * ⚠️ `res.ok` is checked on every chunk. `aFetch` does not throw on a 4xx, so
   * a rejected write would otherwise be counted as a success — the same shape
   * as the campaign sender and `sendEmail`.
   */
  const importPaste = async () => {
    const emails = parsed.valid;
    if (!emails.length || importing) return;
    const batches = chunk(emails);
    if (!confirm(
      `Add ${emails.length} address${emails.length === 1 ? '' : 'es'} to the newsletter list?\n\n` +
      'Only add people who agreed to hear from 7OHYEA. Everyone on this list receives campaigns.'
    )) return;

    setImporting('…'); setResult(null); setNotice('');
    let added = 0, existing = 0, rejected = 0, needsMigration = false, failed = '';
    for (let i = 0; i < batches.length; i++) {
      setImporting(batches.length > 1 ? `Adding ${i * IMPORT_CHUNK + 1}–${i * IMPORT_CHUNK + batches[i].length} of ${emails.length}…` : 'Adding…');
      try {
        const res = await aFetch('/api/admin/subscribers', { method: 'PUT', body: JSON.stringify({ emails: batches[i] }) });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) { failed = typeof d.error === 'string' ? d.error : `HTTP ${res.status}`; break; }
        added += d.added || 0; existing += d.existing || 0; rejected += d.rejected || 0;
        if (d.needsMigration) needsMigration = true;
      } catch { failed = 'Could not reach the server.'; break; }
    }
    setImporting('');
    if (failed) {
      // Says how far it got, because the alternative is asking somebody to
      // work out which of 1,193 addresses are already on the list.
      setNotice(`${failed} — ${added} added before it stopped. Re-running is safe.`);
      setTimeout(() => setNotice(''), 9000);
    } else {
      setResult({ added, existing, rejected, needsMigration });
      setPaste('');
    }
    await load();
  };

  const removeSelected = async () => {
    const emails = selectedShown;
    if (!emails.length || removing) return;
    // Names the count and warns it's permanent. Unsubscribing someone by
    // mistake is not recoverable from this screen — the address is gone.
    if (!confirm(`Remove ${emails.length} subscriber${emails.length === 1 ? '' : 's'} from the list? This cannot be undone.`)) return;
    setRemoving(true);
    setNotice('');
    try {
      const res = await aFetch('/api/admin/subscribers', { method: 'DELETE', body: JSON.stringify({ emails }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice(typeof d.error === 'string' ? d.error : `Could not remove (HTTP ${res.status}).`);
      } else {
        setNotice(`Removed ${d.removed ?? emails.length} subscriber${(d.removed ?? emails.length) === 1 ? '' : 's'}.`);
        setSelected(new Set());
        await load();
      }
    } catch {
      setNotice('Could not reach the server — nothing was removed.');
    }
    setRemoving(false);
    setTimeout(() => setNotice(''), 4500);
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, gap: 12, flexWrap: 'wrap' }}>
        <h2 style={{ fontSize: 20 }}>Subscribers</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {notice && <span style={{ fontSize: 13, color: 'var(--forest)' }}>{notice}</span>}
          {/* The count is in the label so the scope is never in doubt — this
              button used to say "Export CSV" while exporting the whole table
              regardless of the search box. */}
          <button className="btn btn-ghost btn-sm" onClick={exportCsv} disabled={!shown.length}>
            ↓ Export CSV ({selectedShown.length || shown.length})
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => { setAddOpen(o => !o); setResult(null); }} aria-expanded={addOpen}>
            {addOpen ? 'Close' : '+ Add subscribers'}
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => sendDigest('week')} disabled={sending === 'week'}>{sending === 'week' ? 'Sending…' : 'Send weekly digest'}</button>
          <button className="btn btn-primary btn-sm" onClick={() => sendDigest('month')} disabled={sending === 'month'}>{sending === 'month' ? 'Sending…' : 'Send monthly digest'}</button>
        </div>
      </div>

      {/* 🔴 Bulk add (Jasmin, 2026-09-13: "can you make a way on the 7ohyea admin
          panel so that we can add subscribers in manually? we have a word doc
          from kyle for the 2000 extra subscribers"). Until this, the only
          writer to `subscribers` was the public signup form.

          🔑 It PREVIEWS before it writes, and that is the feature rather than a
          nicety. The input is a blob pasted out of somebody's Word document, so
          the two things nobody can tell by looking at it are how many real
          addresses are in there and which lines are not addresses at all. Both
          are on screen before the button is pressed, and the rejected ones are
          shown VERBATIM so they can be found in the original document — a
          swallowed line is a customer who quietly never hears from the store
          again, and nobody would know to go looking. */}
      {addOpen && (
        <div className="card" style={{ padding: 20, marginBottom: 24 }}>
          <h3 style={{ fontSize: 15, marginBottom: 4 }}>Add subscribers</h3>
          <p style={{ fontSize: 12.5, color: 'var(--ink-3)', margin: '0 0 12px' }}>
            Paste addresses from anywhere — one per line, or separated by commas. Names
            and <code>&lt;angle brackets&gt;</code> are fine; they are stripped.
          </p>
          {/* ⚠️ Stated on the screen where the action is taken, not in a doc
              nobody opens. Everyone added here receives campaigns, and consent
              is the importer's claim to make, not something the software can
              check. It is one line and it is the only place it can be read at
              the right moment. */}
          <p style={{ fontSize: 12.5, color: 'var(--warn)', margin: '0 0 12px' }}>
            Only add people who agreed to hear from 7OHYEA — everyone on this list receives campaigns.
          </p>
          <textarea
            value={paste}
            onChange={e => setPaste(e.target.value)}
            rows={7}
            placeholder={'someone@example.com\nanother@example.com'}
            style={{ width: '100%', padding: '11px 14px', fontFamily: 'var(--mono)', fontSize: 12.5, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--card)', color: 'var(--ink)', resize: 'vertical' }}
          />
          {paste.trim() && (
            <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 10 }}>
              <strong style={{ color: 'var(--ink)' }}>{parsed.valid.length}</strong> address{parsed.valid.length === 1 ? '' : 'es'} found
              {parsed.duplicates > 0 && <> · {parsed.duplicates} repeated in this paste</>}
              {parsed.invalid.length > 0 && <> · <span style={{ color: 'var(--warn)' }}>{parsed.invalid.length} not an email</span></>}
              {parsed.invalid.length > 0 && (
                <div style={{ marginTop: 6, fontFamily: 'var(--mono)', fontSize: 11.5, color: 'var(--warn)', maxHeight: 84, overflowY: 'auto' }}>
                  {parsed.invalid.slice(0, 40).map((v, i) => <div key={i}>{v}</div>)}
                  {parsed.invalid.length > 40 && <div>…and {parsed.invalid.length - 40} more</div>}
                </div>
              )}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <button className="btn btn-primary btn-sm" onClick={importPaste} disabled={!parsed.valid.length || !!importing}>
              {importing || `Add ${parsed.valid.length || ''} to the list`.trim()}
            </button>
            {!!paste && !importing && <button className="btn btn-ghost btn-sm" onClick={() => { setPaste(''); setResult(null); }}>Clear</button>}
          </div>
          {result && (
            <div style={{ fontSize: 13, marginTop: 12, color: 'var(--forest)' }}>
              {/* "Added 0" alone reads as a failure, and re-pasting the same
                  document is the ordinary way this gets used — so what was
                  already on the list is stated beside it, read back from the
                  database rather than assumed. */}
              Added <strong>{result.added}</strong>.
              {result.existing > 0 && <> {result.existing} already on the list.</>}
              {result.rejected > 0 && <> {result.rejected} rejected.</>}
              {result.needsMigration && (
                <div style={{ color: 'var(--warn)', marginTop: 6 }}>
                  They were added, but <code>2026_09_subscriber_source.sql</code> has not been applied —
                  so they count as new signups in the two boxes below and in the digest email.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="admin-stats" style={{ ...statVars('repeat(4, minmax(0, 1fr))', 16, STATS_MD_2), marginBottom: 24 }}>
        {([['Total list', counts.total], ['New this week', counts.week], ['New this month', counts.month]] as [string, number][]).map(([l, v]) => (
          <div key={l} className="card" style={{ padding: '18px 22px' }}>
            <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 4 }}>{l}</div>
            <div className="display" style={{ fontSize: 28, fontWeight: 700, color: 'var(--forest)' }}>{v}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search email…" style={FBAR_INPUT} />
        <select value={sort} onChange={e => setSort(e.target.value as typeof sort)} style={FBAR_SELECT}><option value="new">Newest</option><option value="old">Oldest</option><option value="email">Email A-Z</option></select>
      </div>

      {/* Selection bar — only present when something is ticked, so it can't be
          mistaken for a permanent toolbar. It states the count and the scope,
          because "remove selected" on a filtered list is the operation most
          likely to do more than intended. */}
      {selectedShown.length > 0 && (
        <div className="card" style={{ padding: '10px 16px', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', background: 'var(--sage-tint)' }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>
            {selectedShown.length} selected
            {q && <span style={{ fontWeight: 400, color: 'var(--ink-3)' }}> of {shown.length} matching “{search.trim()}”</span>}
          </span>
          <div style={{ display: 'flex', gap: 8, marginLeft: 'auto', flexWrap: 'wrap' }}>
            <button className="btn btn-ghost btn-sm" style={{ fontSize: 12.5 }} onClick={() => setSelected(new Set())}>Clear selection</button>
            <button className="btn btn-ghost btn-sm" style={{ fontSize: 12.5, color: 'var(--warn)', borderColor: 'var(--warn-bg)' }}
              onClick={removeSelected} disabled={removing}>
              {removing ? 'Removing…' : `Remove from list (${selectedShown.length})`}
            </button>
          </div>
        </div>
      )}

      {loading && <p style={{ color: 'var(--ink-3)' }}>Loading...</p>}
      {!loading && subs.length === 0 && <div className="card" style={{ padding: 48, textAlign: 'center', color: 'var(--ink-3)' }}>No subscribers yet.</div>}
      {!loading && subs.length > 0 && shown.length === 0 && (
        <div className="card" style={{ padding: 48, textAlign: 'center', color: 'var(--ink-3)' }}>
          No subscriber matches “{search.trim()}”.
        </div>
      )}
      {shown.length > 0 && (
        <div className="card admin-table-wrap">
          <div className="admin-table" style={SUBSCRIBER_TABLE_VARS}>
            <div className="admin-table-head" style={{ padding: '12px 20px', background: 'var(--paper-2)', fontSize: 11, fontFamily: 'var(--mono)', letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--ink-3)', alignItems: 'center' }}>
              {/* Selects the rows currently listed, not the whole table. The
                  label says which, and it's the accessible name too — a bare
                  checkbox in a header announces as nothing. */}
              <input
                type="checkbox"
                checked={allShownSelected}
                onChange={toggleAllShown}
                aria-label={allShownSelected
                  ? `Clear selection of all ${shown.length} listed subscribers`
                  : `Select all ${shown.length} listed subscribers`}
                style={{ accentColor: 'var(--forest)', cursor: 'pointer' }}
              />
              <span>Email</span><span>Signed up</span>
            </div>
            {shown.map((s, i) => (
              <div key={s.email + i} className="admin-table-row" style={{ padding: '11px 20px', borderTop: '1px solid var(--line-2)', fontSize: 13.5, alignItems: 'center', background: selected.has(s.email) ? 'var(--sage-tint)' : undefined }}>
                <input
                  type="checkbox"
                  checked={selected.has(s.email)}
                  onChange={() => toggleOne(s.email)}
                  aria-label={`Select ${s.email}`}
                  style={{ accentColor: 'var(--forest)', cursor: 'pointer' }}
                />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.email}</span>
                <span data-l="Signed up" style={{ color: 'var(--ink-3)', fontSize: 12.5 }}>{new Date(s.subscribed_at).toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' })}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminPage() {
  const [authed, setAuthed] = useState(false);
  const [pw, setPw] = useState('');
  const [email, setEmail] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [pwError, setPwError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  // The open tab lives in the URL hash (`/admin#orders`), not just in state.
  //
  // It used to be state alone, initialised to 'overview', so every reload threw
  // you back to Overview — and reloading is exactly what you do while working a
  // tab, because most sections only refetch on mount. Working through Orders
  // meant re-selecting Orders after each refresh.
  //
  // The hash rather than sessionStorage: it survives a reload the same way, and
  // it also makes a tab linkable and shareable, which storage can't. Read
  // lazily so the first render is already the right tab — setting it in an
  // effect would paint Overview for a frame first.
  const [tab, setTab] = useState<Tab>(() => tabFromHash() ?? 'overview');
  const [pendingCount, setPendingCount] = useState(0);
  // The Messages badge is these two summed: unanswered live chats, and unread
  // form inquiries (wholesale / partner / contact). Kept apart rather than as
  // one number so each source can update its own half without clobbering the
  // other's.
  const [chatUnread, setChatUnread] = useState(0);
  const [inqUnread, setInqUnread] = useState(0);
  const [perms, setPerms] = useState<string[]>([]);
  const [owner, setOwner] = useState(false);
  // Who is signed in, shown in the sidebar. The panel never said — which was
  // survivable with one login and isn't with three: owner and developer are both
  // "leave the email blank", so without this the only way to tell which one you
  // got is to notice which tabs are missing.
  const [who, setWho] = useState('');
  // Mobile nav drawer. Under 820px the sidebar collapses to a bar with a
  // hamburger; above it the drawer markup is just the normal sidebar column and
  // this flag is inert.
  const [navOpen, setNavOpen] = useState(false);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);

  // Every section this page renders is an ordinary one, so the plain rule is the
  // whole rule here. The developer sections are not in `Tab` at all any more —
  // they live on /admin/dev, which is what makes them invisible from here
  // without any gating to maintain.
  const can = (section: string) => owner || perms.includes(section);

  /** Close the drawer and hand focus back to the button that opened it. */
  const closeNav = useCallback((refocus = true) => {
    setNavOpen(false);
    if (refocus) menuBtnRef.current?.focus();
  }, []);

  // Escape closes, and Tab cycles inside the open drawer rather than escaping
  // into the page behind it.
  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); closeNav(); return; }
      if (e.key !== 'Tab') return;
      const root = drawerRef.current;
      if (!root) return;
      const focusable = [...root.querySelectorAll<HTMLElement>('button, a[href]')]
        .filter(el => !el.hasAttribute('disabled') && el.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      // Include the trigger in the cycle so Shift+Tab off the top lands somewhere
      // sensible instead of behind the drawer.
      if (e.shiftKey && (active === first || active === menuBtnRef.current)) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault(); menuBtnRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [navOpen, closeNav]);

  // If the viewport grows past the breakpoint the drawer is meaningless — the
  // sidebar is on screen again — so drop the flag rather than leave it stuck.
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 821px)');
    const sync = () => { if (mq.matches) setNavOpen(false); };
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    try {
      const saved = getAdminKey();
      if (saved) {
        setPerms(JSON.parse(sessionStorage.getItem('7oh_admin_perms') || '[]'));
        setOwner(sessionStorage.getItem('7oh_admin_owner') === '1');
        setWho(sessionStorage.getItem('7oh_admin_name') || '');
        setAuthed(true);
      }
    } catch {}
  }, []);

  // Keep the hash in step with the tab, so a reload lands where you were.
  //
  // replaceState, not pushState: with push, leaving /admin after working through
  // six tabs would take six presses of Back. The hashchange listener below still
  // covers Back and Forward across whatever entries do exist, and someone
  // editing the hash by hand.
  useEffect(() => {
    if (window.location.hash.replace(/^#/, '') === tab) return;
    window.history.replaceState(null, '', `#${tab}`);
  }, [tab]);

  useEffect(() => {
    const onHash = () => { const t = tabFromHash(); if (t) setTab(t); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // If the current tab isn't permitted, jump to the first allowed one. This is
  // also what catches a deep link to a tab the account can't see — the hash sets
  // `tab` before perms have loaded, and this corrects it once they do.
  //
  // 🔴 The owner is NO LONGER exempt from this check. They used to be, on the
  // reasonable assumption that the owner could see everything — but Shipping and
  // Errors are developer sections now, so `/admin#shipping` would otherwise
  // leave the owner parked on a screen whose every request comes back 401.
  //
  // The fallback tries the everyday tabs first and then anything permitted at
  // all, because a developer account holds only `shipping` and `errors` and
  // would otherwise match nothing in that list and land nowhere.
  useEffect(() => {
    if (!authed) return;
    const allowed = (t: string) => owner || perms.includes(t);
    if (allowed(tab)) return;
    const preferred = ['overview','orders','messages','customers','products','promotions','reviews','blog','reports'];
    const first = preferred.find(allowed) ?? TABS.find(allowed);
    if (first) setTab(first as Tab);
  }, [authed, owner, perms, tab]);

  // Keep the Messages badge fresh regardless of which tab is open — both halves
  // of it. The inquiries call asks for `unread=1`, which returns a count rather
  // than 300 message bodies; the two are awaited independently so a failure in
  // one doesn't zero the other's number.
  useEffect(() => {
    if (!authed) return;
    let alive = true;
    const tick = async () => {
      try {
        const d = await aFetch('/api/admin/chat').then(r => r.json());
        if (alive && Array.isArray(d.conversations)) {
          setChatUnread(d.conversations.filter((c: { admin_unread?: number }) => (c.admin_unread || 0) > 0).length);
        }
      } catch {}
      try {
        const d = await aFetch('/api/admin/inquiries?unread=1').then(r => r.json());
        if (alive && typeof d.unread === 'number') setInqUnread(d.unread);
      } catch {}
    };
    tick();
    const id = setInterval(tick, 15000);
    return () => { alive = false; clearInterval(id); };
  }, [authed]);

  const handleLogin = async () => {
    if (!pw || loggingIn) return;
    setLoggingIn(true);
    setPwError('');
    try {
      const res = await fetch('/api/admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password: pw }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.token) {
        setAdminKey(body.token);
        const p = Array.isArray(body.perms) ? body.perms : [];
        try {
          sessionStorage.setItem('7oh_admin_perms', JSON.stringify(p));
          sessionStorage.setItem('7oh_admin_owner', body.owner ? '1' : '0');
          sessionStorage.setItem('7oh_admin_name', String(body.name || ''));
        } catch {}
        setPerms(p); setOwner(!!body.owner); setWho(String(body.name || ''));
        if (!body.owner && p.length && !p.includes('overview')) setTab(p[0] as Tab);
        setAuthed(true);
      } else {
        setPwError(res.status === 429 ? (body.error ?? 'Too many attempts. Try again later.') : (body.error ?? 'Incorrect email or password.'));
      }
    } catch {
      setPwError('Could not connect. Try again.');
    }
    setLoggingIn(false);
  };

  if (!authed) {
    return (
      <div style={{ position: 'fixed', inset: 0, background: 'var(--forest-darker)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, zIndex: 200 }}>
        <div style={{ background: 'var(--card)', borderRadius: 'var(--r-xl)', padding: 48, maxWidth: 380, width: '100%', boxShadow: 'var(--sh-3)' }}>
          <div style={{ marginBottom: 32, textAlign: 'center' }}>
            {/* The red tile is gone with the silhouette: a red disc sitting inside
                a red rounded square is red on red. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-lockup-light.png" alt="7OHYEA" width={171} height={40} style={{ objectFit: 'contain', margin: '0 auto 14px' }} />
            <span style={{ display: 'block', fontSize: 12, color: 'var(--ink-4)', fontFamily: 'var(--mono)', letterSpacing: '0.08em', textTransform: 'uppercase', marginTop: 4 }}>Admin panel</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Blank email is a REAL, supported way to sign in, and nothing on
                this screen used to say so: a box that looks required, with a
                placeholder showing an address. The only way to learn that
                leaving it empty works was to be told.
                ⚠️ The wording stops at "owner" on purpose. The developer login
                goes through this same box, and the owner must not learn from
                this screen that a second role exists. */}
            <div>
              <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 5 }}>
                <span>Email</span>
                <span style={{ color: 'var(--ink-4)' }}>Staff only</span>
              </span>
              <input type="email" value={email} onChange={e => { setEmail(e.target.value); setPwError(''); }} onKeyDown={e => e.key === 'Enter' && handleLogin()} placeholder="Leave blank for owner sign-in"
                autoComplete="username"
                style={{ width: '100%', padding: '12px 16px', fontFamily: 'var(--sans)', fontSize: 15, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' }} />
            </div>
            <div>
              <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>
                {email.trim() ? 'Password' : 'Owner password'}
              </span>
              <div style={{ position: 'relative' }}>
                <input
                  type={showPw ? 'text' : 'password'}
                  value={pw}
                  onChange={e => { setPw(e.target.value); setPwError(''); }}
                  onKeyDown={e => e.key === 'Enter' && handleLogin()}
                  placeholder="Password"
                  autoComplete="current-password"
                  autoFocus
                  style={{ width: '100%', padding: '12px 52px 12px 16px', fontFamily: 'var(--sans)', fontSize: 15, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPw(s => !s)}
                  style={{ position: 'absolute', right: 2, top: '50%', transform: 'translateY(-50%)', width: 44, height: 44, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-4)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  tabIndex={-1}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                >
                  {showPw ? (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/>
                    </svg>
                  ) : (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>
                    </svg>
                  )}
                </button>
              </div>
            </div>
            {pwError && <p style={{ fontSize: 13, color: 'var(--warn)', margin: 0 }}>{pwError}</p>}
            <button className="btn btn-primary btn-block" onClick={handleLogin} disabled={loggingIn}>{loggingIn ? 'Checking…' : 'Sign in'}</button>
            <p style={{ textAlign: 'center', margin: 0 }}>
              <a href="/admin/forgot-password" style={{ fontSize: 13, color: 'var(--ink-3)' }}>Forgot password?</a>
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Grouped rather than a flat list of fourteen. Every item is still here — the
  // problem was never that the panel does too much, it's that a section you open
  // once a month sat at the same visual weight as one you open hourly. "Today" is
  // the actual daily loop: check what came in, confirm payment landed, reply.
  const NAV: { group: string; items: { id: Tab; label: string; badge?: number }[] }[] = [
    { group: 'Today', items: [
      { id: 'overview',   label: 'Overview' },
      { id: 'orders',     label: 'Orders', badge: pendingCount || undefined },
      // Unanswered live chats PLUS unread form inquiries — see MessagesTab.
      // The two share a tab, so one badge covers both; a wholesale enquiry that
      // only showed a count once you were already inside the tab would be no
      // more visible than it was when nothing read the table at all.
      { id: 'messages',   label: 'Messages', badge: (chatUnread + inqUnread) || undefined },
    ] },
    { group: 'Shop', items: [
      { id: 'products',   label: 'Products' },
      { id: 'promotions', label: 'Promotions' },
      { id: 'reviews',    label: 'Reviews' },
      { id: 'customers',  label: 'Customers' },
    ] },
    { group: 'Marketing', items: [
      { id: 'campaigns',  label: 'Campaigns' },
      { id: 'subscribers', label: 'Subscribers' },
      { id: 'loyalty',    label: 'Loyalty' },
      { id: 'emails',     label: 'Emails' },
      { id: 'blog',       label: 'Blog' },
    ] },
    { group: 'Settings', items: [
      { id: 'reports',    label: 'Reports' },
      { id: 'users',      label: 'Users' },
    ] },
  ];

  return (
    <div className="admin-shell">
      {/* Sidebar */}
      <aside className="admin-side">
        <div className="admin-brand">
          <span className="display" style={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>
            <span style={{ color: '#df413f' }}>7OH</span>YEA
          </span>
          <div className="admin-brand-sub" style={{ fontSize: 10.5, color: 'var(--sage)', marginTop: 3, letterSpacing: '.1em', textTransform: 'uppercase' }}>
            {who || 'Admin'}
          </div>
        </div>

        {/* Hidden above 820px, where the sidebar is always visible. Icon-only, so
            it carries an aria-label; aria-expanded/controls tie it to the drawer. */}
        <button
          ref={menuBtnRef}
          type="button"
          className="admin-menu-btn"
          aria-label={navOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={navOpen}
          aria-controls="admin-nav-drawer"
          onClick={() => (navOpen ? closeNav(false) : setNavOpen(true))}
        >
          <span className="admin-menu-label">{navOpen ? 'Close' : 'Menu'}</span>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            {navOpen
              ? <><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></>
              : <><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" /></>}
          </svg>
        </button>

        <div
          id="admin-nav-drawer"
          ref={drawerRef}
          className={`admin-side-body${navOpen ? ' open' : ''}`}
        >
        <nav className="admin-nav">
          {NAV.map(({ group, items }) => {
            // Permissions are per-tab, so a restricted admin can empty a whole
            // group. Drop the heading with it rather than leaving a label over
            // nothing.
            const visible = items.filter(t => can(t.id));
            if (!visible.length) return null;
            return (
              <div key={group} className="admin-nav-group">
                <div className="admin-nav-group-label">{group}</div>
                {visible.map(t => (
                  <button
                    key={t.id}
                    aria-current={tab === t.id ? 'page' : undefined}
                    onClick={() => { setTab(t.id); if (navOpen) closeNav(); }}
                    className={`admin-nav-btn${tab === t.id ? ' active' : ''}`}
                  >
                    <span>{t.label}</span>
                    {t.badge ? <span style={{ background: 'var(--forest)', color: '#fff', borderRadius: 99, fontSize: 10, padding: '2px 7px', fontWeight: 700 }}>{t.badge}</span> : null}
                  </button>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="admin-foot">
          <a href="/" target="_blank" rel="noreferrer" className="btn btn-sm" style={{ background: 'rgba(255,255,255,.08)', color: 'var(--paper)', border: 'none', fontSize: 13, justifyContent: 'center' }}>View site ↗</a>
          <button className="btn btn-sm" style={{ background: 'rgba(255,255,255,.08)', color: 'var(--paper)', border: 'none', fontSize: 13, justifyContent: 'center' }}
            onClick={() => { clearAdminKey(); setPerms([]); setOwner(false); setWho(''); setAuthed(false); }}>
            Sign out
          </button>
        </div>
        </div>

        {/* Tap-outside-to-close. Inside the aside so it sits under the drawer but
            over the page; purely decorative, hence aria-hidden — Escape and the
            Close button are the accessible ways out. */}
        {navOpen && (
          <div className="admin-nav-backdrop" aria-hidden="true" onClick={() => closeNav(false)} />
        )}
      </aside>

      {/* Content */}
      <main className="admin-main">
        {/* One boundary per section, keyed by tab.
            The whole panel is a single client component, so before this a throw
            anywhere inside any section unmounted the entire tree — nav included
            — and left a blank page with no way back. It has happened twice, both
            times from a 200 response missing a key (`data?.recentOrders.map`
            guarded `data` but not the array; Reports read `data.series.length`
            in ten places). Both were one-line fixes found only by reading the
            code, because the screen showed nothing at all.
            Now a broken section shows an error where the section was, and the
            sidebar still works — so you can reach the other fifteen tabs and,
            more importantly, see which one is broken.
            `key={tab}` matters: without it the boundary keeps its error state
            when you switch tabs, and one bad section would make every
            subsequently visited tab look broken too. */}
        <div className="admin-content">
          <ErrorBoundary key={tab} fallback={<SectionError tab={tab} />}>
            {/* Gated on can() as well as the nav, because the nav is not the
                only way in: /admin#shipping sets `tab` directly. The effect
                above corrects it a tick later, and rendering the section in the
                meantime would flash a screen the account cannot use. */}
            {!can(tab) && <SectionDenied tab={tab} hasAny={owner || perms.length > 0} />}
            {can(tab) && <>
            {tab === 'overview'   && <OverviewSection onNavigate={setTab} />}
            {tab === 'orders'     && <OrdersSection onPendingCount={setPendingCount} />}
            {tab === 'messages'   && <MessagesTab onChatUnread={setChatUnread} onInqUnread={setInqUnread} />}
            {tab === 'customers'  && <CustomersSection />}
            {tab === 'products'   && <ProductsSection />}
            {tab === 'promotions' && <PromotionsSection />}
            {tab === 'reviews'    && <ReviewsSection />}
            {tab === 'blog'       && <BlogSection />}
            {tab === 'emails'     && <EmailsSection />}
            {tab === 'campaigns'  && <CampaignsSection />}
            {tab === 'reports'    && <ReportsSection />}
            {tab === 'subscribers' && <SubscribersSection />}
            {tab === 'loyalty'    && <LoyaltySection />}
            {tab === 'users'      && <UsersSection />}
            </>}
          </ErrorBoundary>
        </div>
      </main>
    </div>
  );
}
