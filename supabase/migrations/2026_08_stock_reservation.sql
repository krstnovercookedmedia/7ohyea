-- Inventory: atomic stock reservation.
--
-- products.stock existed but nothing ever read or wrote it, so the store could
-- accept unlimited orders for something it had run out of. Checking then
-- updating from application code isn't enough: two simultaneous orders for the
-- last unit would both read "1 available" and both succeed. The check and the
-- decrement have to happen inside one transaction, under a row lock.
--
-- stock IS NULL means "untracked / unlimited" and is left alone, so this is
-- inert for any product the owner hasn't given a count.
-- Safe to run multiple times.

-- Reserve stock for an order. p_items is [{"id": "...", "units": N}, ...] where
-- units is the real unit count (qty x pack), not the number of line items.
-- Returns ok=false plus the offending product if any line can't be satisfied,
-- having changed nothing.
create or replace function public.reserve_stock(p_items jsonb)
returns table (ok boolean, failed_id text, available int)
language plpgsql
security definer
set search_path = public
as $$
declare
  it     record;
  cur    int;
  exists_row boolean;
begin
  -- Pass 1: lock and verify. Items are aggregated by product first — the same
  -- product can appear on more than one line (different pack sizes), and
  -- checking the lines separately would let their combined total exceed stock.
  -- Ordered by id so two concurrent orders lock in the same sequence and can't
  -- deadlock against each other.
  for it in
    select (e->>'id')::text as id, sum((e->>'units')::int) as units
    from jsonb_array_elements(p_items) e
    group by 1
    order by 1
  loop
    select p.stock, true into cur, exists_row
    from public.products p where p.id = it.id
    for update;

    if not found then
      return query select false, it.id, 0;
      return;
    end if;

    if cur is null then continue; end if;        -- untracked product
    if cur < it.units then
      return query select false, it.id, cur;     -- nothing has been decremented
      return;
    end if;
  end loop;

  -- Pass 2: apply. Every row involved is already locked by this transaction, so
  -- no one can slip in between the check above and this update.
  for it in
    select (e->>'id')::text as id, sum((e->>'units')::int) as units
    from jsonb_array_elements(p_items) e
    group by 1
  loop
    update public.products
       set stock = stock - it.units
     where id = it.id and stock is not null;
  end loop;

  return query select true, null::text, null::int;
end $$;

-- Give stock back when an order is cancelled or refunded. Deliberately has no
-- idempotency guard of its own: the caller only invokes it on a status
-- transition into cancelled/refunded, and orders.payment_status can't
-- re-enter the same state twice without passing through another first.
create or replace function public.release_stock(p_items jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare it record;
begin
  for it in
    select (e->>'id')::text as id, sum((e->>'units')::int) as units
    from jsonb_array_elements(p_items) e
    group by 1
    order by 1
  loop
    update public.products
       set stock = stock + it.units
     where id = it.id and stock is not null;
  end loop;
end $$;

-- Lock these down. BOTH halves are required on Supabase: revoking PUBLIC clears
-- the `=X/` ACL entry, but Supabase's default privileges also grant anon and
-- authenticated EXPLICITLY at creation, and those grants survive a PUBLIC
-- revoke. Naming only `public` here is what left these callable by anyone
-- holding the browser's anon key — see 2026_08_lock_down_rpcs_v2.sql.
revoke execute on function public.reserve_stock(jsonb) from public, anon, authenticated;
revoke execute on function public.release_stock(jsonb) from public, anon, authenticated;
grant execute on function public.reserve_stock(jsonb) to service_role;
grant execute on function public.release_stock(jsonb) to service_role;
