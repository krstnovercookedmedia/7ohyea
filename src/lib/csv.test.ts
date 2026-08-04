import { describe, it, expect } from 'vitest';
import {
  csvCell, csvMoney, toCsv, ordersToCsv, orderCsvRow, ORDER_CSV_HEADERS, CSV_BOM,
  type ExportOrder,
} from './csv';

// Every string in an orders export is customer-supplied, so the escaping is a
// correctness *and* a safety concern, not cosmetics.

/**
 * Minimal RFC 4180 field splitter, used to assert column counts.
 *
 * Counting commas does NOT work: a comma inside a quoted cell is legitimate and
 * inflates the count, which is exactly the bug a naive check would miss. None of
 * the fixtures embed a newline, so splitting lines before this is safe here.
 */
function parseRow(line: string): string[] {
  const out: string[] = [];
  let cur = '', inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; } else inQuotes = false;
      } else cur += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

const ORDER: ExportOrder = {
  order_number: 'ORD-ABC123',
  created_at: '2026-08-04T14:22:01.000Z',
  name: 'Jane Doe',
  email: 'jane@example.com',
  address: { street: '1 Main St', city: 'Vancouver', province: 'BC', postal: 'V6B1A1' },
  items: [{ id: 'blue-razz-30', qty: 2, pack: 10 }, { id: 'mojito-15', qty: 1 }],
  subtotal: 55.8, shipping: 12, tax: 8.14, total: 75.94,
  payment_method: 'etransfer', payment_status: 'paid', fulfillment_status: 'unfulfilled',
};

describe('csvCell', () => {
  it('quotes text and doubles embedded quotes', () => {
    expect(csvCell('plain')).toBe('"plain"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
  });

  it('keeps a comma or newline inside one cell', () => {
    // The classic breakage: an unquoted comma shifts every later column.
    expect(csvCell('Doe, Jane')).toBe('"Doe, Jane"');
    expect(csvCell('line1\nline2')).toBe('"line1\nline2"');
  });

  it('emits numbers bare so the column stays summable', () => {
    expect(csvCell(12.5)).toBe('12.5');
    expect(csvCell(0)).toBe('0');
  });

  it('renders absent values as empty, not "null"', () => {
    for (const v of [null, undefined, '']) expect(csvCell(v)).toBe('');
    expect(csvCell(NaN)).toBe('');
    expect(csvCell(Infinity)).toBe('');
  });

  it('neutralises formula injection', () => {
    // A spreadsheet runs these on open. The apostrophe must be INSIDE the quotes.
    for (const payload of [
      '=1+1',
      '=HYPERLINK("http://evil.example","click")',
      '+1234',
      '-1+2',
      '@SUM(A1:A9)',
      '\t=1+1',
    ]) {
      const cell = csvCell(payload);
      expect(cell.startsWith(`"'`), payload).toBe(true);
      // The dangerous character must never be the first thing a parser sees.
      expect(cell[1]).toBe("'");
    }
  });

  it('does not mangle ordinary text that merely contains those characters', () => {
    expect(csvCell('a=b')).toBe('"a=b"');
    expect(csvCell('Smith-Jones')).toBe('"Smith-Jones"');
    expect(csvCell('e@mail.com')).toBe('"e@mail.com"');
  });

  it('does not turn a negative number into text', () => {
    // -5 starts with '-', but it's a number, so it must stay numeric or a refund
    // column silently stops summing.
    expect(csvCell(-5)).toBe('-5');
    expect(csvMoney(-5)).toBe(-5);
  });
});

describe('csvMoney', () => {
  it('rounds to cents and stays numeric', () => {
    expect(csvMoney(12)).toBe(12);
    expect(csvMoney(12.005)).toBe(12.01);
    expect(csvMoney('55.80')).toBe(55.8);
  });

  it('is empty for absent or non-numeric input', () => {
    for (const v of [null, undefined, 'abc', NaN]) expect(csvMoney(v)).toBe('');
  });
});

describe('toCsv', () => {
  it('uses CRLF and puts headers first', () => {
    const csv = toCsv(['A', 'B'], [[1, 'x']]);
    expect(csv).toBe('"A","B"\r\n1,"x"');
  });

  it('keeps every row the same number of columns', () => {
    const rows = ordersToCsv([ORDER, { ...ORDER, order_number: 'ORD-2' }]).split('\r\n');
    expect(rows).toHaveLength(3);
    for (const r of rows) expect(parseRow(r)).toHaveLength(ORDER_CSV_HEADERS.length);
  });
});

describe('ordersToCsv', () => {
  it('has a header for every column it emits', () => {
    expect(orderCsvRow(ORDER)).toHaveLength(ORDER_CSV_HEADERS.length);
  });

  it('includes the fields needed to fulfil and reconcile an order', () => {
    const csv = ordersToCsv([ORDER]);
    for (const expected of ['ORD-ABC123', '2026-08-04', 'Jane Doe', 'jane@example.com',
                            'Vancouver', 'V6B1A1', 'paid', 'etransfer', '75.94']) {
      expect(csv, expected).toContain(expected);
    }
  });

  it('trims the timestamp to a date', () => {
    expect(ordersToCsv([ORDER])).not.toContain('T14:22:01');
  });

  it('flattens items and totals real units, not line count', () => {
    // qty is packs, pack is units per pack: 2x10 + 1 = 21.
    const csv = ordersToCsv([ORDER]);
    expect(csv).toContain('2 x blue-razz-30 (pack of 10); 1 x mojito-15');
    expect(csv).toContain(',21,');
  });

  it('survives an order with no address or items', () => {
    const bare: ExportOrder = { order_number: 'ORD-X', created_at: '2026-08-04T00:00:00Z', total: 0 };
    const row = orderCsvRow(bare);
    expect(row).toHaveLength(ORDER_CSV_HEADERS.length);
    expect(() => ordersToCsv([bare])).not.toThrow();
  });

  it('defaults country to CA rather than leaving it blank', () => {
    expect(ordersToCsv([ORDER])).toContain('"CA"');
  });

  it('escapes a hostile customer name without breaking the row', () => {
    const nasty: ExportOrder = {
      ...ORDER,
      name: '=cmd|\' /C calc\'!A0',
      email: 'a,b"c@example.com',
    };
    const rows = ordersToCsv([nasty]).split('\r\n');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toContain(`"'=cmd`);

    // Parsed, not comma-counted: the email legitimately contains a comma, so the
    // check is that the row still has exactly the right number of FIELDS and that
    // the values land in the right columns.
    const fields = parseRow(rows[1]);
    expect(fields).toHaveLength(ORDER_CSV_HEADERS.length);
    expect(fields[ORDER_CSV_HEADERS.indexOf('Customer')]).toBe(`'=cmd|' /C calc'!A0`);
    expect(fields[ORDER_CSV_HEADERS.indexOf('Email')]).toBe('a,b"c@example.com');
    expect(fields[ORDER_CSV_HEADERS.indexOf('Total')]).toBe('75.94');
  });

  it('exports an empty list as headers only', () => {
    expect(ordersToCsv([])).toBe(toCsv(ORDER_CSV_HEADERS, []));
    expect(ordersToCsv([]).split('\r\n')).toHaveLength(1);
  });
});

describe('CSV_BOM', () => {
  it('is the UTF-8 byte order mark', () => {
    // Excel on Windows needs this or accented names arrive mojibake.
    expect(CSV_BOM).toBe('﻿');
    expect(CSV_BOM).toHaveLength(1);
  });
});
