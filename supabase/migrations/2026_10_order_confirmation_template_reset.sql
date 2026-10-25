-- Clear any saved override of the order-confirmation email, so the code default
-- -- which now carries the e-Transfer security question -- is what customers
-- receive.
--
-- WHY THIS IS NEEDED AND NOT OPTIONAL
--
-- renderEmail() reads email_templates first and falls back to the built-in
-- default only when there is no row. So a template that was ever opened and
-- saved in /admin -> Emails keeps sending the saved copy for ever: a change to
-- the code deploys, passes every test, and does nothing, with nothing anywhere
-- saying why. This store has already paid for that once, which is why
-- 2026_09_shipped_email_template_reset.sql exists.
--
-- It is near-certain here rather than hypothetical. On 2026-10-22 Deek said in
-- the 7OHYea chat that he was "changing the email coding and wording right now,
-- it will take effect immediately" -- and immediately, with no deploy, is what
-- editing the template in /admin does. So a saved row probably exists, it
-- predates the switch off autodeposit, and it would quietly suppress the
-- security question from every order confirmation.
--
-- THE CONSEQUENCE IF IT IS NOT RUN: the customer is told to send an e-Transfer
-- and is not told the password. Interac then makes them invent their own
-- question, nobody here can answer it, and the transfer expires back to them
-- ~30 days later. Nothing fails on our side; the order simply reads unpaid.
--
-- Scoped to this one key on purpose. The other templates may have been edited
-- deliberately and are none of this file's business.
--
-- Safe to run more than once: with no row it reports that and changes nothing.

do $$
declare
  removed int := 0;
begin
  if to_regclass('public.email_templates') is null then
    raise notice 'email_templates does not exist here - nothing to reset';
    return;
  end if;

  delete from public.email_templates where key = 'order_confirmation';
  get diagnostics removed = row_count;

  if removed > 0 then
    raise notice 'removed % saved override(s) of the order confirmation email; the code default (with the security question) now applies', removed;
  else
    raise notice 'no saved override of the order confirmation email - the code default was already in use';
  end if;
end $$;
