-- Chat FAQ + canned replies: retire the Standard/Express tiers (2026-09-06).
--
-- 🔴 These two rows are the LAST PLACE a retired claim survives, for the second
-- time. The code stopped advertising "Standard 2-4 business days, Express 1-2"
-- when /shipping and cities.ts were corrected — that service menu has never
-- existed, there is one rate and nothing to choose — but chat_faqs and
-- chat_canned live in the database, so no code search reached them and the chat
-- widget went on offering a choice checkout does not have. Exactly how the
-- free-shipping-over-300 claim outlived its own removal.
--
-- The values below are generated from src/lib/chatDefaults.ts, so the stored
-- copy and the code fallback are the same text. They also now say HOLIDAY as
-- well as weekend: ShippingCountdown steps over statutory holidays and names
-- the one it skipped, so without that clause the widget promised Monday
-- dispatch on the Friday before Labour Day while the countdown on the same
-- screen said "closed Labour Day".
--
-- ⚠️ `value` is a TEXT column holding JSON. Dollar-quoted so apostrophes and
-- em-dashes pass through untouched, and the assertion at the end refuses to
-- commit unless both rows still parse and hold the expected number of entries —
-- a malformed value here does not look broken, it just empties the widget.
--
-- Safe to run more than once.

begin;

insert into public.site_content (key, value, updated_at)
values ('chat_faqs', $json$[{"q":"Shipping times?","a":"We ship from within Canada (BC). Orders placed before 2:00 PM PT on a business day are dispatched the same day. There is no weekend or statutory-holiday dispatch, so a Friday-afternoon, weekend or holiday order goes out on the next business day. Most addresses get the parcel within 2–4 business days after that, often faster in BC. Tracking is emailed once it ships."},{"q":"Shipping cost?","a":"Shipping is calculated from your delivery address at checkout, and the exact amount is shown in your order summary before you pay. Everything ships tracked from within Canada."},{"q":"Payment methods?","a":"We accept Interac e-Transfer, credit or debit card (Visa, Mastercard, Amex) and crypto (USDC). You choose at checkout, and the payment details appear on the screen after you place your order — for e-Transfer, add your order number (ORD-…) as the reference."},{"q":"Returns & damaged orders","a":"Because these are research materials, opened items can't be returned. Unopened items in original packaging can be returned within 30 days (less shipping). If an order arrives damaged or incorrect, contact us within 7 days and we'll replace it."},{"q":"Who can order?","a":"Products are sold for laboratory and research use only, not for human or animal consumption. By ordering you confirm you are of legal age in your province and that the material is legal to possess where you are."},{"q":"Track my order","a":"You'll get a tracking number by email once your order ships. Send us your order number (ORD-…) here and we can check the status for you."}]$json$, now())
on conflict (key) do update set value = excluded.value, updated_at = now();

insert into public.site_content (key, value, updated_at)
values ('chat_canned', $json$[{"label":"Shipping","text":"We ship from within Canada (BC). Orders placed before 2:00 PM PT on a business day are dispatched the same day; weekend and statutory-holiday orders go out on the next business day. Most addresses get the parcel within 2–4 business days after that. Tracking is emailed once it ships."},{"label":"Shipping cost","text":"Shipping is worked out from your delivery address at checkout, and the exact amount is shown in your order summary before you pay."},{"label":"Payment","text":"We accept Interac e-Transfer, card (Visa, Mastercard, Amex) and crypto (USDC) — you pick at checkout and the details show on the payment screen after you order. For e-Transfer, please add your order number (ORD-…) as the reference/message."},{"label":"Returns","text":"Opened research materials can't be returned. Unopened items in original packaging can be returned within 30 days (less shipping). Damaged or incorrect orders are replaced. Just contact us within 7 days."},{"label":"Who can order","text":"Products are sold for laboratory and research use only, not for human or animal consumption. You confirm the material is legal to possess where you are and that you are of legal age in your province."}]$json$, now())
on conflict (key) do update set value = excluded.value, updated_at = now();

do $$
declare f jsonb; c jsonb;
begin
  select value::jsonb into f from public.site_content where key = 'chat_faqs';
  select value::jsonb into c from public.site_content where key = 'chat_canned';

  if f is null or jsonb_typeof(f) <> 'array' or jsonb_array_length(f) <> 6 then
    raise exception 'chat_faqs is not an array of 6. Rolling back.';
  end if;
  if c is null or jsonb_typeof(c) <> 'array' or jsonb_array_length(c) <> 5 then
    raise exception 'chat_canned is not an array of 5. Rolling back.';
  end if;

  if f::text like '%Express 1%' or c::text like '%Express 1%'
     or f::text like '%Standard 2%' or c::text like '%Standard 2%' then
    raise exception 'The Standard/Express tier claim is still there. Rolling back.';
  end if;

  raise notice 'chat_faqs: % entries. chat_canned: % entries. No service-tier claim.',
    jsonb_array_length(f), jsonb_array_length(c);
end $$;

commit;
