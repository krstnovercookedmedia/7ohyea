alter table public.orders add column if not exists delivery_status text;
alter table public.orders add column if not exists delivery_detail text;
alter table public.orders add column if not exists delivery_checked_at timestamptz;

create index if not exists orders_delivery_open_idx
  on public.orders (delivery_checked_at)
  where fulfillment_status = 'fulfilled'
    and coalesce(delivery_status, '') not in ('delivered', 'returned', 'failure');
