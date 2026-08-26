-- Keep the shipping label's PDF, so it can be re-printed from the admin.
--
-- `buyLabel()` already returns a `labelUrl` — Shippo's `label_url`, ClickShip's
-- `label.url` — and the buy route threw it away. The file therefore existed only
-- inside the carrier account, so re-printing a label meant leaving the admin,
-- signing in to Shippo (which is Kyle's account, not the owner's) and finding the
-- shipment by tracking number. For a label the store has already paid for.
--
-- Nullable, and no backfill is possible: the URLs for labels bought before this
-- column existed were never captured, so those orders keep showing the "it's in
-- Shippo" line. That is the honest state, not a gap to paper over.
alter table public.orders
  add column if not exists label_url text;

comment on column public.orders.label_url is
  'Carrier label PDF from the provider. Set when a label is bought; NULL for orders shipped before this column existed, and for orders marked shipped by hand.';

-- Verify. A committed migration that never ran silently does nothing, and the
-- admin would keep saying the label is only in Shippo while the code expected a
-- column that isn''t there.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'orders' and column_name = 'label_url'
  ) then
    raise exception 'orders.label_url was not created';
  end if;
end $$;
