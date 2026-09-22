import { storeDayKey } from './storeTime';

// CSV generation for admin exports.
//
// Pulled out of the admin component so the escaping rules are testable. Two of
// them are easy to get wrong and both matter here, because every string in an
// orders export is customer-supplied:
//
//   1. Quoting — a name containing a comma, a quote or a newline must not shift
//      every following column by one.
//   2. Formula injection — a spreadsheet treats a cell starting with = + - @ (or
//      tab/CR) as a formula. `=HYPERLINK(...)` and the older DDE payloads run on
//      open, so a hostile order name could attack whoever does the export.
//      Prefixing with an apostrophe makes the cell literal text.

/** Cells whose first character makes a spreadsheet treat them as a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * Render one value as a CSV cell.
 *
 * Numbers are emitted bare so spreadsheets keep the column numeric — quoting
 * them makes some tools import text and then refuse to sum it. Everything else is
 * quoted, which is always safe.
 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';

  let s = String(value);
  // Neutralise before quoting, so the apostrophe ends up inside the quotes.
  if (FORMULA_START.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/**
 * A money value as a number rounded to cents, or '' when absent.
 *
 * Deliberately a number, not a '12.50' string: the point of exporting is usually
 * to total a column, and a text cell won't sum. Trailing-zero display is the
 * spreadsheet's job.
 */
export function csvMoney(value: unknown): number | '' {
  // Guard absent values BEFORE Number(): Number(null) is 0, not NaN, so a column
  // the DB never populated would otherwise export as a confident 0.00.
  if (value === null || value === undefined || value === '') return '';
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : '';
}

/**
 * Join headers + rows into a CSV document. CRLF per RFC 4180 — Excel prefers it
 * and everything else accepts it.
 */
export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
}

/**
 * Byte-order mark. Without it Excel on Windows reads UTF-8 as the local codepage
 * and mangles any accented name or the é in a product title.
 */
export const CSV_BOM = '﻿';

export interface ExportOrder {
  order_number: string;
  created_at: string;
  email?: string;
  name?: string;
  address?: { street?: string; city?: string; province?: string; postal?: string; country?: string; phone?: string } | null;
  items?: Array<{ id: string; qty: number; pack?: number }> | null;
  subtotal?: number;
  shipping?: number;
  tax?: number;
  discount_code?: string | null;
  discount_amount?: number;
  points_discount?: number | null;
  total: number;
  payment_method?: string;
  payment_status?: string;
  fulfillment_status?: string;
  tracking_number?: string | null;
  carrier?: string | null;
  source?: string | null;
  medium?: string | null;
  campaign?: string | null;
}

export const ORDER_CSV_HEADERS = [
  'Order', 'Date', 'Payment', 'Fulfillment', 'Customer', 'Email', 'Phone',
  'Street', 'City', 'Province', 'Postal', 'Country',
  'Items', 'Units',
  'Subtotal', 'Shipping', 'Discount code', 'Discount', 'Points off', 'Tax', 'Total',
  'Method', 'Tracking', 'Carrier', 'Source', 'Medium', 'Campaign',
];

/** `qty` counts packs and `pack` is units per pack — see src/lib/stock.ts. */
function unitsOf(items: ExportOrder['items']): number {
  return (items ?? []).reduce((n, i) => n + (Number(i.qty) || 0) * (Number(i.pack) || 1), 0);
}

function itemsLabel(items: ExportOrder['items']): string {
  return (items ?? [])
    .map(i => `${i.qty} x ${i.id}${i.pack && i.pack > 1 ? ` (pack of ${i.pack})` : ''}`)
    .join('; ');
}

/**
 * Date only — a full timestamp is noise in a spreadsheet column.
 *
 * 🔴 **The STORE's day, not the UTC one.** This was `iso.slice(0, 10)`, which
 * reads the date straight off the timestamp — i.e. in UTC — so every order
 * placed after 5pm Pacific exported on the FOLLOWING day. It disagreed with
 * the Overview's "Orders today", with the Reports chart and with the date in
 * the Orders table, all three of which count a Vancouver day, and a
 * spreadsheet is exactly where that gets reconciled against a bank statement.
 *
 * 🔑 Found while adding the time of day to the Orders table (2026-09-22): the
 * export would have contradicted a timestamp now visible one screen away,
 * which is what made a long-standing silent bug worth fixing in the same pass.
 */
function dateOnly(iso: string): string {
  if (typeof iso !== 'string' || !iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : storeDayKey(d);
}

export function orderCsvRow(o: ExportOrder): unknown[] {
  const a = o.address ?? {};
  return [
    o.order_number,
    dateOnly(o.created_at),
    o.payment_status ?? '',
    o.fulfillment_status ?? '',
    o.name ?? '',
    o.email ?? '',
    // Next to the email, because both are "how to reach this person" and the
    // export is what a shipping label gets typed from. Left as stored digits
    // rather than formatted: a spreadsheet is as likely to be pasted into a
    // carrier form as read, and (250) 555-0134 is not what those accept.
    a.phone ?? '',
    a.street ?? '', a.city ?? '', a.province ?? '', a.postal ?? '', a.country ?? 'CA',
    itemsLabel(o.items),
    unitsOf(o.items),
    csvMoney(o.subtotal),
    csvMoney(o.shipping),
    o.discount_code ?? '',
    csvMoney(o.discount_amount ?? 0),
    csvMoney(o.points_discount ?? 0),
    csvMoney(o.tax),
    csvMoney(o.total),
    o.payment_method ?? '',
    o.tracking_number ?? '',
    o.carrier ?? '',
    o.source ?? '',
    o.medium ?? '',
    o.campaign ?? '',
  ];
}

export function ordersToCsv(orders: ExportOrder[]): string {
  return toCsv(ORDER_CSV_HEADERS, orders.map(orderCsvRow));
}
