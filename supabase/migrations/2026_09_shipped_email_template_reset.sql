-- Clear any saved override of the "order processed" email, so the code default
-- is what customers receive.
--
-- renderEmail() reads email_templates first and falls back to the built-in
-- default only when there is no row. So a template that was ever opened and
-- saved in /admin -> Emails keeps sending the saved copy for ever, and a change
-- to the code deploys and does nothing, with nothing anywhere saying why.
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

  delete from public.email_templates where key = 'shipped';
  get diagnostics removed = row_count;

  if removed > 0 then
    raise notice 'removed % saved override(s) of the shipped email; the code default now applies', removed;
  else
    raise notice 'no saved override of the shipped email - the code default was already in use';
  end if;
end $$;
