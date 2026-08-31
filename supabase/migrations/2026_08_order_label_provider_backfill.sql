update public.orders
   set label_provider = 'clickship'
 where coalesce(label_provider, '') = ''
   and label_txn is not null
   and lower(coalesce(carrier, '')) like '%purolator%';

update public.orders
   set label_provider = 'shippo'
 where coalesce(label_provider, '') = ''
   and label_txn is not null;
