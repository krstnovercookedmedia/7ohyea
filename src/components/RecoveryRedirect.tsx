'use client';
import { useEffect } from 'react';

/**
 * Carry a password-recovery link to the page that can actually use it.
 *
 * 🔴 **WHY THIS EXISTS: Supabase decides where its own links land, and it does
 * not always honour what we ask for.** `generateLink` is given
 * `https://7ohyea.ca/account/reset-password`, and when Supabase does not match
 * that against Authentication → URL Configuration → Redirect URLs it does not
 * error — it silently substitutes the project's **Site URL** and sends the
 * customer there instead. Observed live on 2026-09-14 across three dashboard
 * changes: the link kept arriving as the bare Site URL with the path stripped,
 * first `https://7ohyea.vercel.app` and then `https://7ohyea.ca`.
 *
 * The tokens still arrive — they are appended to whatever URL Supabase chose —
 * so the customer lands on the **homepage**, silently signed in, with a valid
 * recovery session and no password form anywhere in sight. To them the reset
 * link simply did nothing.
 *
 * 🔑 **The fix has to be on our side.** Chasing it through the dashboard is
 * whack-a-mole against a setting nothing in this repo can read, assert or test
 * — and the same redirect carries all ~344 Wix member invites, so a
 * configuration that silently reverts would strand the entire migration. This
 * runs on every page: if a recovery token shows up anywhere, it goes to the one
 * page that can spend it.
 *
 * ⚠️ **The hash never reaches the server.** A URL fragment is client-only by
 * design — which is what keeps the token out of access logs and Referer
 * headers — so this cannot be middleware or a server redirect. It has to be an
 * effect in the browser.
 *
 * ⚠️ **`replace`, not `push`.** The recovery URL must not stay in history: Back
 * would return to a page that immediately forwards again, and the token would
 * sit in the session's history entry.
 */
export default function RecoveryRedirect() {
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash || hash.length < 2) return;

    // Already where it needs to be — forwarding again would loop.
    if (window.location.pathname === '/account/reset-password') return;

    const p = new URLSearchParams(hash.replace(/^#/, ''));
    const type = p.get('type');

    // `recovery` is the ordinary reset. `invite` is what the Wix member
    // migration sends; the landing page accepts either, because what it needs
    // is a session and not a particular event.
    const isAuthLink = type === 'recovery' || type === 'invite';

    // An expired or already-used link carries an error instead of a token, and
    // it is worth forwarding too: the reset page explains it and offers a fresh
    // one, where the homepage would just look like nothing happened.
    const isAuthError = !!p.get('error_code') || (!!p.get('error') && !!p.get('error_description'));

    if (!isAuthLink && !isAuthError) return;

    window.location.replace(`/account/reset-password${hash}`);
  }, []);

  return null;
}
