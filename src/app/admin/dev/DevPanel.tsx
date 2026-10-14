'use client';
/**
 * The developer panel's sections: Overview, Shipping and Errors.
 *
 * These lived in `src/app/admin/page.tsx` until 2026-09-02. They MOVED rather
 * than being shared, because the owner's panel no longer renders them at all —
 * so there is one copy, not two, and no risk of the shop panel and the developer
 * page drifting apart on what a carrier check reports.
 *
 * Everything here is read-only or a diagnostic request. Nothing in this file
 * writes customer-facing data.
 */
import { useState, useEffect } from 'react';
import { aFetch } from '@/lib/adminClient';
// Type-only: shipping.ts pulls in server-side reporting and the whole carrier
// integration, and an `import type` is erased at compile time. It was a
// hand-copied interface once and drifted within a single change.
import type { ShippingDiagnosis, ClickshipDiagnosis, ClickshipMethodsResult } from '@/lib/shipping';
import { FLAT_RATE_FALLBACK } from '@/lib/shippingRates';
// Import-free by design — see the note in that file. It is what keeps a
// deliberate audit record out of the list headed "failures".
import { splitAuditRows } from '@/lib/auditScope';

/** 2xx. Shippo answers a shipment POST with 201, so this can't test for 200. */
function okStatus(s: number | null) { return s !== null && s >= 200 && s < 300; }

/** Which view the developer is looking at. */
export type DevView = 'overview' | 'shipping' | 'errors';

interface ErrorRow {
  fingerprint: string; scope: string; message: string;
  count: number; first_seen: string; last_seen: string; notified_at?: string | null;
  /** Whatever reportError() was given — the third party's response body, the
   *  field that was empty, the order it happened on. Shape varies by scope. */
  detail?: unknown;
}

/**
 * `detail` as readable text, without ever throwing.
 *
 * The column is jsonb and its shape varies by scope, so this must cope with an
 * object, a string, a number, or something circular that JSON.stringify refuses.
 * The admin panel is one client component: a throw in here would blank every
 * tab, not just Reports — which would make the error viewer the thing that
 * breaks during an incident.
 */
function safeJson(v: unknown): string {
  if (typeof v === 'string') return v;
  try { return JSON.stringify(v, null, 2) ?? String(v); }
  catch { return String(v); }
}

// Recent failures from error_log. Several paths in this codebase swallow errors
// on purpose so an outage can't break checkout, which means email alerts are the
// only signal — and email is a poor place to judge whether something is STILL
// happening. This is the standing "is anything wrong" list.
/**
 * The developer's landing view.
 *
 * A developer session holds only these three sections, so without this they land
 * on Shipping — a screen for answering one specific question ("are the carriers
 * quoting?") rather than the one you actually arrive with, which is "is anything
 * wrong right now?".
 *
 * It reads the SAME endpoint the Errors tab does and derives everything from
 * that one response: no second source to disagree with it, and no live carrier
 * calls on load. The carrier checks stay behind a click on the Shipping tab,
 * because each one spends a real request against a real account.
 */
export function DevOverview({ onNavigate }: { onNavigate: (v: DevView) => void }) {
  const [rows, setRows] = useState<ErrorRow[]>([]);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadedAt, setLoadedAt] = useState(0);

  useEffect(() => {
    aFetch('/api/admin/errors')
      .then(r => r.json())
      .then(d => {
        // Reported rather than rendered as "all clear". An unreachable error log
        // and an empty one look identical on screen and mean opposite things —
        // the same "empty vs broken" rule the storefront follows.
        if (d.error) setErr(d.error);
        setRows(Array.isArray(d.errors) ? d.errors : []);
        setLoadedAt(Date.now());
      })
      .catch(() => setErr('Could not load the error log.'))
      .finally(() => setLoading(false));
  }, []);

  const DAY = 24 * 60 * 60 * 1000;
  const seen = rows.filter(r => loadedAt - new Date(r.last_seen).getTime() < DAY);
  // 🔴 Audit records are counted separately, never as failures. This card's
  // whole value is that a zero means a quiet store; rows that are there because
  // something WORKED would spend that, permanently.
  const { failures: recent, audit } = splitAuditRows(seen);
  const occurrences = recent.reduce((n, r) => n + (r.count || 0), 0);
  const auditCount = audit.reduce((n, r) => n + (r.count || 0), 0);

  // Grouped by the first segment of the scope — `shipping.clickship.norates`
  // counts as `shipping`. Which AREA is unhappy is the question you arrive with;
  // the exact fingerprint is what the Errors tab is for.
  const byArea = Object.entries(
    recent.reduce<Record<string, number>>((acc, r) => {
      const area = String(r.scope || '').split('.')[0] || 'other';
      acc[area] = (acc[area] || 0) + (r.count || 0);
      return acc;
    }, {}),
  ).sort((a, b) => b[1] - a[1]);

  const newest = recent[0];
  const ago = (iso: string) => {
    const mins = Math.max(0, Math.round((loadedAt - new Date(iso).getTime()) / 60000));
    if (mins < 60) return `${mins}m ago`;
    if (mins < 1440) return `${Math.round(mins / 60)}h ago`;
    return `${Math.round(mins / 1440)}d ago`;
  };

  const card: React.CSSProperties = { padding: '18px 22px 20px' };
  const h3: React.CSSProperties = { fontSize: 15, fontWeight: 700, margin: '0 0 10px' };

  return (
    <div>
      <div style={{ marginBottom: 18 }}>
        <h2 style={{ fontSize: 20, marginBottom: 6 }}>Developer</h2>
        <p style={{ fontSize: 14, color: 'var(--ink-3)', margin: 0 }}>
          Carrier diagnostics and the error log. This account can&apos;t reach the shop
          sections, and nothing here changes customer-facing data.
        </p>
      </div>

      <div className="card" style={{ ...card, marginBottom: 14 }}>
        <h3 style={h3}>Last 24 hours</h3>
        {loading ? (
          <p style={{ fontSize: 14, color: 'var(--ink-3)', margin: 0 }}>Loading…</p>
        ) : err ? (
          <p style={{ fontSize: 14, color: 'var(--warn)', margin: 0 }}>{err}</p>
        ) : recent.length === 0 ? (
          <p style={{ fontSize: 14, color: 'var(--ink-3)', margin: 0 }}>
            Nothing in the error log. Most failure paths here are deliberately fail-open,
            so this is the screen that would show them — quiet means quiet.
          </p>
        ) : (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 26px', alignItems: 'baseline', marginBottom: 12 }}>
              <span style={{ fontSize: 28, fontWeight: 700, fontFamily: 'var(--mono)' }}>{recent.length}</span>
              <span style={{ fontSize: 13.5, color: 'var(--ink-3)' }}>
                distinct {recent.length === 1 ? 'failure' : 'failures'}, {occurrences} occurrence{occurrences === 1 ? '' : 's'}
                {newest && <> · newest {ago(newest.last_seen)}</>}
              </span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {byArea.map(([area, n]) => (
                <span key={area} style={{
                  fontFamily: 'var(--mono)', fontSize: 12, padding: '4px 10px', borderRadius: 999,
                  border: '1px solid var(--line)', background: 'var(--paper-2)', color: 'var(--ink-2)',
                }}>
                  {area} · {n}
                </span>
              ))}
            </div>
          </>
        )}
        {/* Stated, not hidden. These rows exist to be read — a typed-address
            test send is the one action here with no other record of it — but
            they are deliberately outside the failure count above. */}
        {!loading && !err && audit.length > 0 && (
          <p style={{ fontSize: 12.5, color: 'var(--ink-4)', margin: '10px 0 0' }}>
            Plus {audit.length} audit {audit.length === 1 ? 'record' : 'records'} ({auditCount} occurrence
            {auditCount === 1 ? '' : 's'}) — things that worked, listed separately in the error log.
          </p>
        )}
        <div style={{ marginTop: 14 }}>
          <button className="btn btn-sm btn-ghost" style={{ fontSize: 12.5 }} onClick={() => onNavigate('errors')}>
            Open the error log →
          </button>
        </div>
      </div>

      <div className="card" style={card}>
        <h3 style={h3}>Carrier checks</h3>
        <p style={{ fontSize: 14, color: 'var(--ink-3)', margin: '0 0 12px', maxWidth: '62ch' }}>
          Each check sends a real rate request to a real account, so they run on demand
          rather than on load. <strong>Run check</strong> covers Shippo; <strong>Check
          ClickShip</strong> is the other half — the two are separate because one can be
          quoting perfectly while the other is switched off.
        </p>
        <button className="btn btn-sm btn-primary" style={{ fontSize: 12.5 }} onClick={() => onNavigate('shipping')}>
          Go to Shipping →
        </button>
      </div>
    </div>
  );
}

export function ErrorLogCard() {
  const [rows, setRows] = useState<ErrorRow[]>([]);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  // Stamped alongside the fetch rather than read during render: Date.now() in a
  // render body is impure and would differ on every pass.
  const [loadedAt, setLoadedAt] = useState(0);

  useEffect(() => {
    aFetch('/api/admin/errors')
      .then(r => r.json())
      .then(d => {
        if (d.error) setErr(d.error);
        setRows(Array.isArray(d.errors) ? d.errors : []);
        setLoadedAt(Date.now());
      })
      .catch(() => setErr('Could not load the error log.'))
      .finally(() => setLoading(false));
  }, []);

  const ago = (iso: string) => {
    const mins = Math.max(0, Math.round((loadedAt - new Date(iso).getTime()) / 60000));
    if (mins < 60) return `${mins}m ago`;
    if (mins < 1440) return `${Math.round(mins / 60)}h ago`;
    return `${Math.round(mins / 1440)}d ago`;
  };

  // 🔴 The two lists are the same table with different meanings, and mixing
  // them cost this screen its usefulness: a successful campaign test send sat
  // under a heading reading "failures the store recovered from silently", on
  // the one page someone opens to find out whether anything is wrong.
  const { failures, audit } = splitAuditRows(rows);

  return (
    <div className="card" style={{ padding: '20px 24px', marginTop: 16 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 4 }}>
        <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>Recent errors</h3>
        {failures.length > 0 && (
          <span className="mono" style={{ fontSize: 12, color: 'var(--ink-4)' }}>{failures.length} distinct</span>
        )}
      </div>
      <p style={{ fontSize: 12.5, color: 'var(--ink-4)', margin: '0 0 14px' }}>
        Failures the store recovered from silently. Grouped by cause, newest first.
      </p>

      {loading && <p style={{ fontSize: 13, color: 'var(--ink-4)', margin: 0 }}>Loading…</p>}

      {!loading && err && (
        <p style={{ fontSize: 13, color: 'var(--warn)', margin: 0 }}>
          Couldn&apos;t read the error log: {err}
        </p>
      )}

      {!loading && !err && failures.length === 0 && (
        <p style={{ fontSize: 13, color: 'var(--forest)', margin: 0 }}>
          Nothing logged — no silent failures recorded.
        </p>
      )}

      {!loading && failures.length > 0 && <ErrorTable rows={failures} ago={ago} />}

      {/* The audit trail: rows written because something WORKED. Same table, own
          heading, below the failures — reading it is the point of writing it,
          and a typed-address test send has no other record anywhere. */}
      {!loading && !err && audit.length > 0 && (
        <div style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid var(--line)' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 4 }}>
            <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>Audit trail</h3>
            <span className="mono" style={{ fontSize: 12, color: 'var(--ink-4)' }}>{audit.length} distinct</span>
          </div>
          <p style={{ fontSize: 12.5, color: 'var(--ink-4)', margin: '0 0 14px' }}>
            Not failures. Deliberate records of actions worth being able to account for
            later — a campaign test sent to a typed address, for instance.
          </p>
          <ErrorTable rows={audit} ago={ago} />
        </div>
      )}
    </div>
  );
}

/**
 * The error-log table. One component, rendered twice — failures and the audit
 * trail are the same columns with different meanings, and two copies of this
 * markup would eventually show different information about the same row.
 */
function ErrorTable({ rows, ago }: { rows: ErrorRow[]; ago: (iso: string) => string }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr style={{ textAlign: 'left', color: 'var(--ink-4)' }}>
            <th style={{ padding: '6px 10px 6px 0', fontWeight: 600 }}>Scope</th>
            <th style={{ padding: '6px 10px 6px 0', fontWeight: 600 }}>Message</th>
            <th style={{ padding: '6px 10px 6px 0', fontWeight: 600, textAlign: 'right' }}>Count</th>
            <th style={{ padding: '6px 0', fontWeight: 600, whiteSpace: 'nowrap' }}>Last seen</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.fingerprint} style={{ borderTop: '1px solid var(--line-2)' }}>
              <td className="mono" style={{ padding: '8px 10px 8px 0', whiteSpace: 'nowrap', color: 'var(--forest)' }}>{r.scope}</td>
              <td style={{ padding: '8px 10px 8px 0', color: 'var(--ink-2)', maxWidth: 420 }}>
                {r.message}
                {/* The context that makes the failure diagnosable. Collapsed
                    because most rows don't need it, but present — it used to
                    be readable only from the SQL editor, which is a poor
                    place to send someone mid-incident. */}
                {r.detail !== null && r.detail !== undefined && (
                  <details style={{ marginTop: 5 }}>
                    <summary style={{ fontSize: 12, color: 'var(--ink-4)', cursor: 'pointer' }}>detail</summary>
                    <pre style={{ fontSize: 11.5, background: 'rgba(0,0,0,.04)', padding: 10, borderRadius: 6, margin: '7px 0 0', whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 260, overflowY: 'auto' }}>
                      {safeJson(r.detail)}
                    </pre>
                  </details>
                )}
              </td>
              <td className="mono" style={{ padding: '8px 10px 8px 0', textAlign: 'right', fontWeight: r.count > 1 ? 700 : 400 }}>{r.count}</td>
              <td style={{ padding: '8px 0', color: 'var(--ink-4)', whiteSpace: 'nowrap' }}>{ago(r.last_seen)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ShipRow({ label, value, bad }: { label: string; value: string; bad?: boolean }) {
  return (
    <div style={{ display: 'flex', gap: 12, padding: '9px 0', borderBottom: '1px solid var(--line-2)', fontSize: 13.5 }}>
      <span style={{ width: 150, flexShrink: 0, color: 'var(--ink-3)' }}>{label}</span>
      <span style={{ fontWeight: bad ? 700 : 500, color: bad ? 'var(--warn)' : 'var(--ink)' }}>{value}</span>
    </div>
  );
}

export function ShippingSection() {
  const [d, setD] = useState<ShippingDiagnosis | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const run = async () => {
    setBusy(true); setErr(''); setD(null);
    try {
      const res = await aFetch('/api/admin/shipping', { method: 'POST', body: JSON.stringify({ action: 'diagnose' }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.diagnosis) { setErr(body.error || 'Could not run the check.'); return; }
      // Normalise the nested objects once, here, rather than guarding every read
      // site below. The admin panel is a single client component, so one missing
      // key in this payload would throw during render and blank every tab — not
      // just this one. Reachable in practice while a deploy is mid-rollout and an
      // older server still answers without the newer fields.
      const raw = body.diagnosis as Partial<ShippingDiagnosis>;
      setD({
        ...raw,
        missingFrom: raw.missingFrom ?? [],
        parcel: { size: '—', volumetricLb: 0, weightKg: 0, weightLb: 0, billedLb: 0,
          weightEnv: { base: '', perItem: '', max: '' }, warning: null, ...raw.parcel },
        carrierAccounts: { checked: false, total: 0, active: 0, list: [], error: null, ...raw.carrierAccounts },
        allowlist: { raw: '', entries: [], ...raw.allowlist },
        test: {
          attempted: false, httpStatus: null, rateCount: 0,
          carriers: [], offered: [], blocked: [], currencies: [],
          messages: [], error: null, warning: null, ...raw.test,
        },
      } as ShippingDiagnosis);
    } catch {
      setErr('Could not reach the server.');
    } finally {
      setBusy(false);
    }
  };

  const live = !!d && !d.test.error && d.test.rateCount > 0;
  // Rates working and a warning are not mutually exclusive, and the warning is
  // the more expensive of the two to miss — so it colours the banner even when
  // the rates themselves are fine.
  const warn = !!d && !!d.test.warning;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <h2 style={{ fontSize: 20 }}>Shipping</h2>
        <button className="btn btn-primary btn-sm" onClick={run} disabled={busy}>
          {busy ? 'Checking…' : 'Run check'}
        </button>
      </div>
      <p style={{ fontSize: 13.5, color: 'var(--ink-3)', marginBottom: 20, maxWidth: 640, lineHeight: 1.6 }}>
        Asks Shippo for real rates using the same request the checkout sends. Until this
        reports live rates, customers are charged the flat ${FLAT_RATE_FALLBACK.toFixed(2)} fallback.
        This check covers Shippo only — it reports nothing about ClickShip.
      </p>

      {err && <p style={{ color: 'var(--warn)', fontSize: 13.5, marginBottom: 16 }}>{err}</p>}

      {d && (
        <>
          <div className="card" style={{ padding: '18px 22px', marginBottom: 16, borderLeft: `3px solid ${live && !warn ? 'var(--ok)' : 'var(--warn)'}` }}>
            <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>
              {!live ? 'Live rates are NOT working'
                : warn ? 'Live rates are working, but the wrong carriers are offered'
                : 'Live rates are working'}
            </div>
            <div style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.6 }}>
              {live
                ? `Shippo returned ${d.test.rateCount} rate${d.test.rateCount === 1 ? '' : 's'} in ${d.storeCurrency} from ${d.test.carriers.join(', ')}.`
                : (d.test.error || (!d.keyPresent
                    ? 'No SHIPPO_API_KEY is set, so the flat rate is used.'
                    : `Origin address incomplete — missing: ${d.missingFrom.join(', ')}.`))}
            </div>
            {d.test.warning && (
              <div style={{ fontSize: 13, color: 'var(--warn)', lineHeight: 1.6, marginTop: 8 }}>
                {d.test.warning}
              </div>
            )}
          </div>

          <div className="card" style={{ padding: '10px 22px 18px', marginBottom: 16 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, margin: '12px 0 6px' }}>Configuration</h3>
            <ShipRow label="API key" value={d.keyPresent ? `present (${d.keyKind})` : 'not set'} bad={!d.keyPresent || d.keyKind === 'test'} />
            {d.keyKind === 'test' && (
              <p style={{ fontSize: 12.5, color: 'var(--warn)', margin: '8px 0 0' }}>
                This is a Shippo <strong>test</strong> key. It returns fake carriers that look real — swap it for a live key before taking orders.
              </p>
            )}
            <ShipRow label="Store currency" value={d.storeCurrency} />
            {/* The setting that decides what the customer sees. It was missing
                from this panel, which is why an empty allow-list was invisible
                here while UPS was being offered at checkout. */}
            <ShipRow
              label="Carriers offered"
              value={d.allowlist.raw
                ? `${d.allowlist.raw}  (from ${d.allowlist.source})`
                : 'SHIPPO_CARRIERS / SHIP_CARRIERS not set — every carrier Shippo quotes is offered'}
              bad={!d.allowlist.entries.length}
            />
            <ShipRow label="Ships from" value={`${d.from.street1 || '—'}, ${d.from.city} ${d.from.province} ${d.from.postal || '—'}, ${d.from.country}`} bad={d.missingFrom.length > 0} />
            {/* 🔴 The sender NAME, which is what prints at the top of the
                return address. It is a bare `.` by the owner's instruction
                (2026-10-08) — no company name on the parcel. This row is how
                you check that without buying a label, and it is why the
                ClickShip check has carried the same one since the
                SHIP_FROM_COUNTRY incident: a check that reports only which
                fields are EMPTY cannot find a wrong value. */}
            <ShipRow label="Sender name" value={d.from.name || 'not set'} bad={!d.from.name} />
            <ShipRow label="Origin phone" value={d.from.phone || 'not set — some carriers require one to buy a label'} bad={!d.from.phone} />
            {/* 🔴 The BOX. An oversized parcel bills as a heavy one — 20 × 15 × 8 cm
                measured 1.05 lb volumetric and Purolator charged the 2 lb tier on
                half-pound parcels, with nothing on any screen saying what size we
                sent. Same shape as the origin above: a check that reports only
                which fields are EMPTY cannot find a wrong value. */}
            <ShipRow label="Parcel" value={d.parcel.size} />
            <ShipRow
              label="Billed weight"
              value={`${d.parcel.billedLb} lb  —  box measures ${d.parcel.volumetricLb} lb, contents weigh ${d.parcel.weightLb} lb (1 pack)`}
              bad={d.parcel.billedLb > 1}
            />
            {d.parcel.warning && (
              <p style={{ fontSize: 12.5, color: 'var(--warn)', margin: '8px 0 0' }}>{d.parcel.warning}</p>
            )}
            {d.missingFrom.length > 0 && (
              <p style={{ fontSize: 12.5, color: 'var(--warn)', margin: '8px 0 0' }}>
                Missing: {d.missingFrom.join(', ')}. Set SHIP_FROM_STREET / _CITY / _POSTAL in the hosting environment, then redeploy.
              </p>
            )}
          </div>

          {/* Asked directly, so "no carriers" is a fact rather than an inference
              from an empty rate list — and an inactive account is distinguishable
              from a missing one, which needs a different fix. */}
          <div className="card" style={{ padding: '10px 22px 18px', marginBottom: 16 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, margin: '12px 0 6px' }}>Carriers connected to Shippo</h3>
            {d.carrierAccounts.error ? (
              <p style={{ fontSize: 13.5, color: 'var(--warn)', margin: '6px 0' }}>{d.carrierAccounts.error}</p>
            ) : !d.carrierAccounts.checked ? (
              <p style={{ fontSize: 13.5, color: 'var(--ink-3)', margin: '6px 0' }}>Not checked — no API key set.</p>
            ) : (
              <>
                <ShipRow label="Accounts" value={`${d.carrierAccounts.total} total, ${d.carrierAccounts.active} active`} bad={d.carrierAccounts.active === 0} />
                <ShipRow label="Carriers" value={d.carrierAccounts.list.length ? d.carrierAccounts.list.join(', ') : 'none'} bad={!d.carrierAccounts.list.length} />
                {d.carrierAccounts.total === 0 && (
                  <p style={{ fontSize: 12.5, color: 'var(--warn)', margin: '10px 0 0', lineHeight: 1.6 }}>
                    <strong>This is the problem.</strong> The Shippo account has no carriers
                    connected, so there is nothing to quote — a live API key on its own
                    connects none. Add one in Shippo → Carriers (their own Canada Post
                    account is quickest; no separate contract needed).
                  </p>
                )}
                {d.carrierAccounts.total > 0 && d.carrierAccounts.active === 0 && (
                  <p style={{ fontSize: 12.5, color: 'var(--warn)', margin: '10px 0 0', lineHeight: 1.6 }}>
                    <strong>This is the problem.</strong> The carrier account(s) exist but none
                    is active, so none of them quotes. Enable one in Shippo → Carriers.
                  </p>
                )}
              </>
            )}
          </div>

          <div className="card" style={{ padding: '10px 22px 18px' }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, margin: '12px 0 6px' }}>Test rate request</h3>
            {!d.test.attempted ? (
              <p style={{ fontSize: 13.5, color: 'var(--ink-3)', margin: '6px 0' }}>
                Not attempted — fix the configuration above first.
              </p>
            ) : (
              <>
                {/* Any 2xx is fine — Shippo answers a shipment POST with 201
                    Created, which this flagged red as a failure. The rate path
                    itself uses res.ok, so only this display was ever wrong. */}
                <ShipRow label="HTTP status" value={String(d.test.httpStatus ?? '—')} bad={!okStatus(d.test.httpStatus)} />
                <ShipRow label="Rates returned" value={String(d.test.rateCount)} bad={d.test.rateCount === 0} />
                <ShipRow label="Carriers" value={d.test.carriers.length ? d.test.carriers.join(', ') : 'none'} bad={!d.test.carriers.length} />
                {/* Quoted ≠ offered. Showing only the first hid the allow-list
                    doing nothing. */}
                <ShipRow
                  label="Shown at checkout"
                  value={d.test.offered.length ? d.test.offered.join(', ') : 'none — every quoted carrier is excluded'}
                  bad={!d.test.offered.length}
                />
                {d.test.blocked.length > 0 && (
                  <ShipRow label={`Excluded by ${d.allowlist.source}`} value={d.test.blocked.join(', ')} />
                )}
                <ShipRow label="Currencies" value={d.test.currencies.length ? d.test.currencies.join(', ') : 'none'} bad={d.test.currencies.length > 0 && !d.test.currencies.includes(d.storeCurrency)} />
                {d.test.messages.length > 0 && (
                  <div style={{ marginTop: 12 }}>
                    <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 4 }}>Shippo said:</div>
                    <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.6 }}>
                      {d.test.messages.map((m, i) => <li key={i}>{m}</li>)}
                    </ul>
                  </div>
                )}
                {/* Don't repeat the carrier-account guess when the card above already
                    answered it — that would send the owner to a screen that's fine. */}
                {d.test.rateCount === 0 && !d.test.messages.length && okStatus(d.test.httpStatus) && d.carrierAccounts.active > 0 && (
                  <p style={{ fontSize: 12.5, color: 'var(--ink-2)', margin: '10px 0 0', lineHeight: 1.6 }}>
                    Shippo accepted everything and returned nothing, without saying why —
                    and {d.carrierAccounts.active === 1 ? 'a carrier is' : 'carriers are'} connected
                    and active, so that isn&apos;t the cause. The remaining candidates are that the
                    carrier doesn&apos;t serve this origin, the origin postal code isn&apos;t in
                    its coverage, or the parcel exceeds its size/weight limits.
                  </p>
                )}
              </>
            )}
          </div>
        </>
      )}

      {!d && !busy && !err && (
        <div className="card" style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)', fontSize: 13.5 }}>
          Press <strong>Run check</strong> to test the shipping setup.
        </div>
      )}

      <ClickshipCheck />
      <ClickshipMethods />
    </div>
  );
}

/**
 * Is ClickShip quoting, and what does it quote?
 *
 * "Run check" above reads SHIPPO_API_KEY and calls Shippo, so it reports live
 * rates as working while ClickShip is misconfigured. And the two providers merge
 * into one list at checkout with nothing on screen naming the source — when both
 * quote Canada Post, the cheaper wins and the other becomes invisible. So there
 * was no way to answer this short of placing an order.
 */
function ClickshipCheck() {
  const [d, setD] = useState<ClickshipDiagnosis | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const run = async () => {
    setBusy(true); setErr(''); setD(null);
    try {
      const res = await aFetch('/api/admin/shipping', { method: 'POST', body: JSON.stringify({ action: 'diagnose-clickship' }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.diagnosis) { setErr(body.error || 'Could not run the check.'); return; }
      const raw = body.diagnosis as Partial<ClickshipDiagnosis>;
      // Normalised once, here — a missing key would throw in render and blank
      // every tab, not just this one.
      setD({
        keyPresent: false, paymentMethodPresent: false, enabled: false,
        base: '', baseIsTest: false, attempted: false, rateCount: 0, error: null,
        ...raw,
        missingFrom: raw.missingFrom ?? [],
        parcel: { size: '—', volumetricLb: 0, weightKg: 0, weightLb: 0, billedLb: 0,
          weightEnv: { base: '', perItem: '', max: '' }, warning: null, ...raw.parcel },
        surcharges: { residential: false, signature: 'not-required', ...raw.surcharges },
        carriers: raw.carriers ?? [],
        offered: raw.offered ?? [],
        blocked: raw.blocked ?? [],
        // ⚠️ Load-bearing defaults, not tidiness: these two are rendered with
        // `.length`, so a deployment whose response predates them would throw
        // in render and blank EVERY view on this page, not just this one.
        rateKeys: raw.rateKeys ?? [],
        rateWeights: raw.rateWeights ?? [],
        // Rendered behind its own truthiness test rather than `.length`, so no
        // default is load-bearing here — but kept explicit beside the two that
        // are, since an older response simply omits it.
        shipDate: raw.shipDate ?? null,
        allowlist: { raw: '', entries: [], ...raw.allowlist },
      } as ClickshipDiagnosis);
    } catch {
      setErr('Could not reach the server.');
    } finally {
      setBusy(false);
    }
  };

  // Same three states the Shippo banner distinguishes: working, working but
  // misconfigured, not working. `warn` is the middle one and it is the dangerous
  // one — rates look perfect while a label purchase would be refused.
  const live = !!d && d.enabled && !d.error && d.rateCount > 0;
  const warn = !!d?.warning;

  return (
    <div style={{ marginTop: 32, paddingTop: 26, borderTop: '1px solid var(--line-2)' }}>
      {/* Deliberately identical in structure to the Shippo block above: same
          header shape, same "Run check" label, same summary banner, same three
          cards. Two diagnostics that answer the same question about different
          providers should not need to be read differently. */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <h2 style={{ fontSize: 20 }}>ClickShip</h2>
        <button className="btn btn-primary btn-sm" onClick={run} disabled={busy}>
          {busy ? 'Checking…' : 'Run check'}
        </button>
      </div>
      <p style={{ fontSize: 13.5, color: 'var(--ink-3)', marginBottom: 20, maxWidth: 640, lineHeight: 1.6 }}>
        Asks ClickShip for real rates using the same request the checkout sends, and
        verifies the payment method against the account. This check covers ClickShip
        only — it reports nothing about Shippo.
      </p>

      {err && <p style={{ color: 'var(--warn)', fontSize: 13.5, marginBottom: 16 }}>{err}</p>}

      {d && (
        <>
          <div className="card" style={{ padding: '18px 22px', marginBottom: 16, borderLeft: `3px solid ${live && !warn ? 'var(--ok)' : 'var(--warn)'}` }}>
            <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>
              {!d.enabled ? 'ClickShip is switched OFF'
                : !live ? 'Live rates are NOT working'
                : warn ? 'Live rates are working, but the setup is wrong'
                : 'Live rates are working'}
            </div>
            <div style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.6 }}>
              {live
                ? `${d.rateCount} rate(s) from ${d.carriers.length} carrier(s).`
                : 'Customers are being charged the flat fallback for anything ClickShip would have quoted.'}
            </div>
            {d.error && <div style={{ fontSize: 13.5, color: 'var(--warn)', lineHeight: 1.6, marginTop: 8 }}>{d.error}</div>}
            {/* Kept apart from `error` for the reason the Shippo card does it: a
                setup that still returns rates is the one that costs money,
                because nothing looks broken until a purchase fails. */}
            {d.warning && <div style={{ fontSize: 13.5, color: 'var(--warn)', lineHeight: 1.6, marginTop: 8 }}>{d.warning}</div>}
          </div>

          <div className="card" style={{ padding: '10px 22px 18px', marginBottom: 16 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, margin: '12px 0 6px' }}>Configuration</h3>
            <ShipRow label="API key" value={d.keyPresent ? 'present' : 'not set'} bad={!d.keyPresent} />
            <ShipRow label="Store currency" value={d.storeCurrency} />
            <ShipRow
              label="Carriers offered"
              value={d.allowlist.raw
                ? `${d.allowlist.raw}  (from ${d.allowlist.source})`
                : 'CLICKSHIP_CARRIERS / SHIP_CARRIERS not set — every carrier ClickShip quotes is offered'}
              bad={!d.allowlist.entries.length}
            />
            {/* 🔴 The WHOLE origin, not just which fields are empty. "Origin
                missing" cannot tell you the country reads Canada instead of CA,
                and that is exactly the class of value Freightcom accepts when
                rating and rejects when booking. */}
            <ShipRow
              label="Ships from"
              value={`${d.from.street1 || '—'}, ${d.from.city} ${d.from.province} ${d.from.postal || '—'}, ${d.from.country}`}
              bad={d.missingFrom.length > 0}
            />
            <ShipRow label="Sender name" value={d.from.name || 'not set'} bad={!d.from.name} />
            <ShipRow label="Origin phone" value={d.from.phone || 'not set — some carriers require one to buy a label'} bad={!d.from.phone} />
            <ShipRow label="Origin email" value={d.from.email || 'not set — falls back to the store contact address'} />
            <ShipRow
              label="API base"
              value={d.base + (d.baseIsTest ? '  ← SANDBOX, not production' : '')}
              bad={d.baseIsTest}
            />
            {/* 🔴 The BOX. An oversized parcel bills as a heavy one — 20 × 15 × 8 cm
                measured 1.05 lb volumetric and Purolator charged the 2 lb tier on
                half-pound parcels, with nothing on any screen saying what size we
                sent. Same shape as the origin above: a check that reports only
                which fields are EMPTY cannot find a wrong value. */}
            <ShipRow label="Parcel" value={d.parcel.size} />
            {/* 🔴 What this provider is asked for that Shippo is not. A
                residential surcharge on Purolator and UPS but not on Canada
                Post makes the three incomparable, and `bestRateChoices()`
                still ranks them on price. */}
            <ShipRow
              label="Surcharges"
              value={`residential ${d.surcharges.residential ? 'DECLARED — Shippo is not asked this, so these quotes are not comparable with Canada Post' : 'not declared (matches Shippo)'} · signature ${d.surcharges.signature}`}
              bad={d.surcharges.residential}
            />
            <ShipRow
              label="Billed weight"
              value={`${d.parcel.billedLb} lb  —  box measures ${d.parcel.volumetricLb} lb, contents weigh ${d.parcel.weightLb} lb (1 pack)`}
              bad={d.parcel.billedLb > 1}
            />
            {d.parcel.warning && (
              <p style={{ fontSize: 12.5, color: 'var(--warn)', margin: '8px 0 0' }}>{d.parcel.warning}</p>
            )}
            {d.missingFrom.length > 0 && (
              <p style={{ fontSize: 12.5, color: 'var(--warn)', margin: '8px 0 0' }}>
                Missing: {d.missingFrom.map(f => `SHIP_FROM_${f.toUpperCase()}`).join(', ')}. Set them in the hosting environment, then redeploy.
              </p>
            )}
          </div>

          {/* The analogue of Shippo's carrier-accounts card: asked of the
              account, so a wrong id is a fact rather than an inference. The id
              is read at BUY time only, which is why a bad one quotes perfectly
              and then refuses every booking. */}
          <div className="card" style={{ padding: '10px 22px 18px', marginBottom: 16 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, margin: '12px 0 6px' }}>Payment method</h3>
            {!d.paymentMethod.id ? (
              <p style={{ fontSize: 13.5, color: 'var(--warn)', margin: '6px 0' }}>
                CLICKSHIP_PAYMENT_METHOD_ID is not set, so ClickShip is not asked for rates
                at all. Use <strong>Look up ID</strong> below to get it.
              </p>
            ) : d.paymentMethod.error ? (
              <p style={{ fontSize: 13.5, color: 'var(--warn)', margin: '6px 0' }}>{d.paymentMethod.error}</p>
            ) : (
              <>
                <ShipRow label="Configured ID" value={d.paymentMethod.id} />
                <ShipRow
                  label="On the account"
                  value={d.paymentMethod.found
                    ? `yes — 1 of ${d.paymentMethod.count}`
                    : `NO — ${d.paymentMethod.count} method(s) found, none matching. Every label purchase will be refused.`}
                  bad={!d.paymentMethod.found}
                />
              </>
            )}
          </div>

          <div className="card" style={{ padding: '10px 22px 18px' }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, margin: '12px 0 6px' }}>Test rate request</h3>
            {!d.attempted ? (
              <p style={{ fontSize: 13.5, color: 'var(--ink-3)', margin: '6px 0' }}>Not attempted — see above.</p>
            ) : (
              <>
                {/* 202 is what success looks like here: Freightcom accepts the
                    request and is then polled, so a check expecting 200 would
                    call a healthy setup broken. */}
                <ShipRow
                  label="HTTP status"
                  value={d.httpStatus === null ? '—' : String(d.httpStatus)}
                  bad={d.httpStatus === null || d.httpStatus >= 400}
                />
                <ShipRow label="Poll rounds" value={d.polls ? `${d.polls} of 8` : '—'} bad={d.polls >= 8} />
                <ShipRow label="Rates returned" value={String(d.rateCount)} bad={d.rateCount === 0} />
                <ShipRow label="Carriers" value={d.carriers.length ? d.carriers.join(', ') : 'none'} bad={!d.carriers.length} />
                {/* Quoted ≠ offered — exactly how "I can't see Purolator" looks. */}
                <ShipRow
                  label="Shown at checkout"
                  value={d.offered.length ? d.offered.join(', ') : 'none — every quoted carrier is excluded'}
                  bad={!d.offered.length}
                />
                {d.blocked.length > 0 && (
                  <ShipRow label={`Excluded by ${d.allowlist.source}`} value={d.blocked.join(', ')} />
                )}
                <ShipRow
                  label="Currencies"
                  value={d.currencies.length ? d.currencies.join(', ') : 'none'}
                  bad={d.currencies.length > 0 && !d.currencies.includes(d.storeCurrency)}
                />
                {/* 🔴 `expected_ship_date` — the one field in the request that
                    is a clock read rather than a fact about the shipment, and
                    the one nothing on any screen could show. It decides which
                    services Freightcom offers, and five bookings were refused
                    with `rate (not found)` before anybody looked at it. Same
                    shape as SHIP_FROM_COUNTRY reading `Canada`: the check
                    reported which fields were EMPTY and never what the rest
                    contained. */}
                {d.shipDate && (
                  <ShipRow
                    label="Ship date sent"
                    value={`${d.shipDate.slice(0, 4)}-${d.shipDate.slice(4, 6)}-${d.shipDate.slice(6, 8)}`}
                  />
                )}
                {/* 🔴 What Freightcom sends back per rate. "Billed weight"
                    above is OUR arithmetic on the 139 in3/lb divisor, so it
                    cannot say what the carrier charged — and this is the only
                    place their own figure could appear. We map five fields and
                    discard the rest, so these two rows are how anyone learns
                    whether a weight was there all along. Same lesson as the
                    4x6 label size, which was in the response for weeks. */}
                {d.rateWeights.length > 0 && (
                  <ShipRow label="Freightcom's own weight" value={d.rateWeights.join(' · ')} />
                )}
                {d.rateKeys.length > 0 && (
                  <ShipRow
                    label="Fields on a rate"
                    value={d.rateKeys.join(', ')}
                  />
                )}
                {/* 🔴 Every rate with its PRICE and whether we sell it. The rows
                    above name carriers only, which is why "the rates are too
                    high on Purolator" could not be checked against anything:
                    a cheaper Purolator Ground can be quoted and dropped by our
                    own service rule, and from the cart that looks identical to
                    Freightcom quoting an expensive rate. A struck-through row
                    is a price we HAD and chose not to offer. */}
                {d.quotes.length > 0 && (
                  <div style={{ marginTop: 14 }}>
                    <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 6 }}>
                      Every rate quoted ({d.quotes.filter(q => q.sold).length} of {d.quotes.length} reach checkout)
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {d.quotes.map((q, i) => (
                        <div key={i} style={{
                          display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap',
                          fontSize: 13, lineHeight: 1.5,
                          color: q.sold ? 'var(--ink)' : 'var(--ink-3)',
                        }}>
                          <span style={{ fontFamily: 'var(--mono)', minWidth: 72 }}>
                            ${q.amount.toFixed(2)}
                          </span>
                          <span style={{
                            fontWeight: q.sold ? 600 : 400,
                            textDecoration: q.sold ? 'none' : 'line-through',
                          }}>
                            {q.carrier} · {q.service}
                          </span>
                          {q.days != null && (
                            <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>~{q.days}d</span>
                          )}
                          {!q.sold && q.reason && (
                            <span style={{ fontSize: 12, color: 'var(--warn)' }}>not sold — {q.reason}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {/* Freightcom names the offending field as a KEY inside `data`
                    and puts nothing readable in `message`, so these are usually
                    the only useful part of a rejection. */}
                {d.messages.length > 0 && (
                  <div style={{ marginTop: 12 }}>
                    <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 4 }}>ClickShip said:</div>
                    <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.6 }}>
                      {d.messages.map((m, i) => <li key={i}>{m}</li>)}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}

      {!d && !busy && !err && (
        <div className="card" style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)', fontSize: 13.5 }}>
          Press <strong>Run check</strong> to test the ClickShip setup.
        </div>
      )}
    </div>
  );
}

/**
 * Reads the ClickShip payment method id off ClickShip, so it can be copied into
 * Vercel without a terminal.
 *
 * `CLICKSHIP_PAYMENT_METHOD_ID` is generated by ClickShip and appears nowhere in
 * this codebase, so the only way to learn it is to ask them — which previously
 * meant running a curl with the production token in it.
 *
 * Deliberately its own component and its own request rather than part of Run
 * check: that check is about whether rates work, this is a one-time setup
 * lookup, and folding them together would put a ClickShip failure in a banner
 * that says "live rates are not working" when Shippo is quoting perfectly well.
 */
function ClickshipMethods() {
  const [r, setR] = useState<ClickshipMethodsResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState('');

  const run = async () => {
    setBusy(true); setErr(''); setR(null);
    try {
      const res = await aFetch('/api/admin/shipping', { method: 'POST', body: JSON.stringify({ action: 'clickship-methods' }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.clickship) { setErr(body.error || 'Could not reach the server.'); return; }
      // Normalised where the state is set, like the diagnosis above: one missing
      // key would throw in render and blank every tab, not just this one.
      const raw = body.clickship as Partial<ClickshipMethodsResult>;
      setR({
        keyPresent: false, configured: false, current: '', raw: null, error: null,
        ...raw,
        methods: raw.methods ?? [],
      });
    } catch {
      setErr('Could not reach the server.');
    } finally {
      setBusy(false);
    }
  };

  // "Copied" only after the write actually resolved — the clipboard call fails
  // in an insecure context and in some webviews, and claiming success anyway is
  // worse than saying nothing, because the value pasted is whatever was already
  // there. Same rule as the customer-facing CopyField.
  const copy = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopied(id);
      setTimeout(() => setCopied(c => (c === id ? '' : c)), 1800);
    } catch {
      setErr('Could not copy — select the value and copy it by hand.');
    }
  };

  return (
    <div style={{ marginTop: 28, paddingTop: 22, borderTop: '1px solid var(--line-2)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 8, flexWrap: 'wrap' }}>
        <h3 style={{ fontSize: 16 }}>ClickShip payment method</h3>
        <button className="btn btn-sm" onClick={run} disabled={busy}>
          {busy ? 'Looking up…' : 'Look up ID'}
        </button>
      </div>
      <p style={{ fontSize: 13.5, color: 'var(--ink-3)', marginBottom: 16, maxWidth: 640, lineHeight: 1.6 }}>
        Needed once, as <code>CLICKSHIP_PAYMENT_METHOD_ID</code> in Vercel. ClickShip
        generates it, so it can only come from them. Set <code>CLICKSHIP_API_KEY</code>{' '}
        first — ClickShip stays switched off for customers until both are set, so
        the key on its own is safe.
      </p>

      {err && <p style={{ color: 'var(--warn)', fontSize: 13.5, marginBottom: 14 }}>{err}</p>}

      {r && (
        <div className="card" style={{ padding: '16px 20px' }}>
          {r.error && (
            <p style={{ color: 'var(--warn)', fontSize: 13.5, lineHeight: 1.6, margin: r.raw ? '0 0 12px' : 0 }}>{r.error}</p>
          )}

          {r.methods.map(m => (
            <div key={m.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--line-2)' }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ width: 150, flexShrink: 0, color: 'var(--ink-3)', fontSize: 13.5 }}>{m.label}</span>
                <code style={{ fontSize: 13, wordBreak: 'break-all', flex: 1, minWidth: 0 }}>{m.id}</code>
                {m.id === r.current && <span className="tag tag-lab">IN USE</span>}
                <button className="btn btn-sm" onClick={() => copy(m.id)}>{copied === m.id ? 'Copied' : 'Copy'}</button>
              </div>
              {/* The rest of the entry's fields. Two methods came back sharing
                  the label "credit-card" on the real account, and which one is
                  chosen decides which card every label is charged to. */}
              {m.detail && (
                <p style={{ fontSize: 12, color: 'var(--ink-4)', margin: '5px 0 0', paddingLeft: 162, wordBreak: 'break-word' }}>{m.detail}</p>
              )}
            </div>
          ))}

          {r.raw && (
            // Available even when the rows parsed, because they may not be
            // enough to choose between two entries that look alike.
            <details style={{ marginTop: 12 }}>
              <summary style={{ fontSize: 13, color: 'var(--ink-3)', cursor: 'pointer' }}>
                {r.methods.length ? "Show ClickShip's raw reply" : 'Raw reply'}
              </summary>
              <pre style={{ fontSize: 12, background: 'rgba(0,0,0,.04)', padding: 12, borderRadius: 6, overflowX: 'auto', margin: '10px 0 0', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{r.raw}</pre>
            </details>
          )}

          {!r.error && (
            <p style={{ fontSize: 13, color: 'var(--ink-3)', marginTop: 12, lineHeight: 1.6 }}>
              {r.configured
                ? 'Already set in Vercel. If the value above is not tagged IN USE, the variable is pointing at something else.'
                : 'Copy the ID into CLICKSHIP_PAYMENT_METHOD_ID in Vercel, then redeploy.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}


// ── Promotions Section ────────────────────────────────────────────────────

/**
 * A window edge for the table: date and time, or the open-ended word.
 *
 * The old cell printed only a date. That is exactly what concealed the bug it
 * replaces — the stored value was midnight UTC, five hours off the operator's
 * own evening, and with no time on screen there was nothing to contradict.
 */
