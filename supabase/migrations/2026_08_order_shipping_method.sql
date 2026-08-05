-- Record which shipping service the customer actually chose and paid for.
--
-- The customer picks a carrier and service at checkout ("Canada Post · Expedited
-- Parcel, $18.85") and is charged for it, but nothing was stored: validateShipping()
-- worked the label out from the matched rate and priceOrder() discarded it. So at
-- ship time the admin panel had no idea what had been sold and asked again from
-- scratch — with nothing stopping a $15 UPS label being bought against a $18.85
-- Canada Post sale, and the shipped email then naming a carrier the customer never
-- picked.
--
-- Separate from orders.carrier, which records what was ACTUALLY shipped once a
-- label is bought. Keeping both is the point: the gap between them is how you
-- notice a substitution.

alter table public.orders add column if not exists shipping_method text;

comment on column public.orders.shipping_method is
  'Carrier + service the customer chose at checkout, e.g. "Canada Post · Expedited Parcel". Compare with orders.carrier, which is what actually shipped.';
