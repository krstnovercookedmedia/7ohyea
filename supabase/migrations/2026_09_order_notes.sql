-- An "additional notes" line at checkout (2026-09-06), owner's request.
--
-- Free text the customer types when placing an order — "leave with the
-- concierge", "please double-bag", "this is a gift". Stored on the order and
-- shown in /admin, so whoever packs it sees it.
--
-- 🔴 THE ROUTE WRITES THIS AS ITS OWN STATEMENT, NOT AS PART OF THE INSERT,
-- and that is the whole reason this file can be run late without breaking
-- anything. Postgres rejects an INSERT naming a column that does not exist —
-- the entire row, not just the field — so folding `notes` into the order insert
-- would mean that on any database where this migration has not run, EVERY
-- CHECKOUT FAILS. Two days before a launch that is not a risk worth taking for
-- a text field.
--
-- Written separately, the worst case is an order that saves correctly and
-- silently loses its note, which reports to `error_log` under
-- `orders.notes_unsaved`. Same pattern and the same reasoning as
-- `2026_08_order_label_url.sql`, where folding the label URL into the
-- fulfilment write would have left a bought label on an unfulfilled order.
--
-- ⚠️ It is a note to the SHOP, not to the courier. Nothing here reaches the
-- carrier: Shippo and ClickShip have their own delivery-instruction fields with
-- different support and different length limits, and a note that silently never
-- reaches the driver is worse than no field at all. The checkout hint says so
-- in as many words.
--
-- Nullable with no default: NULL and '' both mean "no note" and the UI treats
-- them the same, so nothing needs backfilling.
--
-- Safe to run more than once.

begin;

alter table public.orders
  add column if not exists notes text;

do $$
declare with_notes int;
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'orders' and column_name = 'notes'
  ) then
    raise exception 'orders.notes was not created. Rolling back.';
  end if;

  select count(*) into with_notes
    from public.orders where coalesce(notes, '') <> '';
  raise notice 'orders.notes ready. % existing order(s) carry a note.', with_notes;
  if with_notes = 0 then
    raise notice 'None yet, which is expected — nothing could write one before now.';
  end if;
end $$;

commit;
