'use client';

import { useEffect, useState } from 'react';
import { SITE } from '@/config/site';

// Wall-clock time in a timezone → absolute UTC ms (DST-safe).
function zonedWallToUtcMs(y: number, mo: number, d: number, h: number, mi: number, tz: string) {
  const guess = Date.UTC(y, mo - 1, d, h, mi, 0);
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const p: Record<string, string> = {};
  dtf.formatToParts(new Date(guess)).forEach(x => { if (x.type !== 'literal') p[x.type] = x.value; });
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return guess - (asUtc - guess);
}

function partsInTz(ms: number, tz: string) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const p: Record<string, string> = {};
  dtf.formatToParts(new Date(ms)).forEach(x => { if (x.type !== 'literal') p[x.type] = x.value; });
  return { y: +p.year, mo: +p.month, d: +p.day };
}

// Day-of-week (0 = Sun … 6 = Sat) for a calendar date — a date's weekday is
// fixed regardless of timezone, so a UTC read of the same y/mo/d is correct.
function dowOf(y: number, mo: number, d: number) {
  return new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
}
const isBusinessDay = (dow: number) => dow >= 1 && dow <= 5; // Mon–Fri

// Next shipping dispatch: the cutoff instant of the next *business* day we can
// actually hand a parcel to Canada Post. We don't ship weekends (post office
// closed Sat/Sun), so after Friday's cutoff — and all through the weekend — the
// next dispatch rolls to Monday.
// Exported for tests: the weekend/cutoff rollover is fiddly date logic and the
// easiest thing in this file to get subtly wrong.
export function computeCutoff() {
  const { cutoffHour, cutoffMinute, timeZone } = SITE.shipping;
  const now = Date.now();
  const t = partsInTz(now, timeZone);
  const todayCutoff = zonedWallToUtcMs(t.y, t.mo, t.d, cutoffHour, cutoffMinute, timeZone);

  // Ships today only on a weekday, before the cutoff.
  if (isBusinessDay(dowOf(t.y, t.mo, t.d)) && now < todayCutoff) {
    return { target: todayCutoff, shipsToday: true, daysAhead: 0, shipDow: dowOf(t.y, t.mo, t.d) };
  }

  // Otherwise advance to the next business day and target its cutoff. Anchor on
  // noon so adding whole days can't land on a DST-shifted instant.
  const noonToday = zonedWallToUtcMs(t.y, t.mo, t.d, 12, 0, timeZone);
  for (let i = 1; i <= 7; i++) {
    const p = partsInTz(noonToday + i * 86_400_000, timeZone);
    const dow = dowOf(p.y, p.mo, p.d);
    if (isBusinessDay(dow)) {
      return { target: zonedWallToUtcMs(p.y, p.mo, p.d, cutoffHour, cutoffMinute, timeZone), shipsToday: false, daysAhead: i, shipDow: dow };
    }
  }
  return { target: todayCutoff, shipsToday: true, daysAhead: 0, shipDow: dowOf(t.y, t.mo, t.d) };
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function Unit({ value, label }: { value: string; label: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <span className="display tnum ship-cd-digit" style={{ fontSize: 'clamp(2.2rem, 6vw, 3.2rem)', fontWeight: 800, color: '#fff', lineHeight: 1 }}>{value}</span>
      <span className="mono ship-cd-label" style={{ fontSize: 10.5, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--platinum-2)', marginTop: 6 }}>{label}</span>
    </div>
  );
}

export default function ShippingCountdown() {
  const [state, setState] = useState<{ h: string; m: string; s: string; shipsToday: boolean; shipLabel: string; localTime: string } | null>(null);

  useEffect(() => {
    const tick = () => {
      const { target, shipsToday, daysAhead, shipDow } = computeCutoff();
      const rem = Math.max(0, target - Date.now());
      const total = Math.floor(rem / 1000);
      const pad = (n: number) => String(n).padStart(2, '0');
      // The cutoff instant expressed in THIS visitor's own local time.
      const localTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(target));
      // When it dispatches: "today", "tomorrow", or the named weekday (so a
      // Friday-night / weekend visitor sees "Monday", never Saturday).
      const shipLabel = shipsToday ? 'today' : daysAhead === 1 ? 'tomorrow' : DAY_NAMES[shipDow];
      setState({
        h: pad(Math.floor(total / 3600)),
        m: pad(Math.floor((total % 3600) / 60)),
        s: pad(total % 60),
        shipsToday,
        shipLabel,
        localTime,
      });
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  // Render nothing until mounted (needs the visitor's clock; avoids hydration mismatch).
  if (!state) return <div style={{ minHeight: 118, marginBottom: 26 }} aria-hidden />;

  const sep = (
    <span className="display" style={{ fontSize: 'clamp(1.8rem, 5vw, 2.6rem)', fontWeight: 700, color: 'var(--platinum-2)', alignSelf: 'flex-start', lineHeight: 1.1 }}>:</span>
  );

  return (
    <div className="ship-cd" style={{
      marginBottom: 26, padding: '16px 20px 18px', borderRadius: 'var(--r)',
      background: 'rgba(255,255,255,.045)', border: '1px solid rgba(255,255,255,.13)', maxWidth: 430,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 12 }}>
        <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#d6453d', boxShadow: '0 0 0 4px rgba(224,82,106,.2)' }} />
        <span className="mono" style={{ fontSize: 11.5, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--platinum)', fontWeight: 600 }}>
          {state.shipsToday ? 'Order within: ships today' : `Next dispatch: order now, ships ${state.shipLabel}`}
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <Unit value={state.h} label="hrs" />
        {sep}
        <Unit value={state.m} label="min" />
        {sep}
        <Unit value={state.s} label="sec" />
      </div>
      <div className="ship-cd-note" style={{ fontSize: 12.5, color: 'var(--sage-soft)', marginTop: 12 }}>
        {state.shipsToday ? (
          <>Order before <strong style={{ color: '#fff' }}>{SITE.shipping.cutoffLabel}</strong>
          {' '}(<strong style={{ color: '#fff' }}>{state.localTime}</strong> your time) for {SITE.shipping.promise} · ships from {SITE.region.split(',')[0]}</>
        ) : (
          <>Order before <strong style={{ color: '#fff' }}>{SITE.shipping.cutoffLabel}</strong> {state.shipLabel}
          {' '}(<strong style={{ color: '#fff' }}>{state.localTime}</strong> your time) to ship <strong style={{ color: '#fff' }}>{state.shipLabel}</strong> · we don&apos;t ship weekends · from {SITE.region.split(',')[0]}</>
        )}
      </div>
    </div>
  );
}
