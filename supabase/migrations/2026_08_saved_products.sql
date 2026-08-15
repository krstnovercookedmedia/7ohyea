-- Saved products (favourites), attached to an account.
--
-- Favouriting stays device-local for guests on purpose — gating a one-tap action
-- behind a signup form at the moment someone is still deciding costs more than
-- it gains. This table is the other half: once there IS an account, the list
-- follows the customer to their next device instead of living in one browser's
-- localStorage, where clearing site data silently loses it.
--
-- Product ids, never product rows: prices, names and images all change, and a
-- snapshot taken when someone tapped a heart would go stale with nothing to
-- notice it. The catalogue is the source of truth; this is pointers into it.
-- A retired product simply stops resolving and is dropped from the display.
--
-- No foreign key to products: the catalogue is partly a code constant
-- (src/lib/products.ts) and partly the products table, so a real FK would reject
-- ids for products that exist perfectly well in the built-in list.
--
-- Safe to run multiple times.

create table if not exists public.saved_products (
  user_id    uuid not null references auth.users(id) on delete cascade,
  product_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

-- Newest save first, per user — the order the list is read in.
create index if not exists saved_products_user_created_idx
  on public.saved_products (user_id, created_at desc);

-- RLS on with NO policy is the intended state, not an oversight: every read and
-- write goes through /api/favorites with the service key (which bypasses RLS)
-- after the caller's access token has been resolved to a user id. Denying anon
-- and authenticated outright means the anon key that ships in the browser bundle
-- cannot read one customer's saved list, or write to another's.
-- The advisor's rls_enabled_no_policy INFO notice for this table is expected.
alter table public.saved_products enable row level security;

-- To confirm it took:
--   select count(*) from information_schema.tables
--   where table_schema = 'public' and table_name = 'saved_products';
