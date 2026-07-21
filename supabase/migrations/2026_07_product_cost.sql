-- Per-product cost (your cost) so Reports can compute real profit.
alter table public.products add column if not exists cost numeric(10,2) default 0;
