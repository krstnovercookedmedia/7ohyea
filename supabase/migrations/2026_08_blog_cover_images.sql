update public.blog_posts set img = '/photos/car-red-pouch.webp', updated_at = now()
 where id = 'what-is7-hydroxymitragynine-7oh-a-complete-research-guide-for-canada'
   and coalesce(img, '') = '';

update public.blog_posts set img = '/photos/resting-blue-raspberry.webp', updated_at = now()
 where id = 'buy-7oh-in-canada-a-complete-guide-to-research-grade7-hydroxymitragynine'
   and coalesce(img, '') = '';

update public.blog_posts set img = '/photos/car-green-pouch.webp', updated_at = now()
 where id = 'can-you-order-7oh-online-in-canada-right-now-a-2026-legal-and-safety-guide'
   and coalesce(img, '') = '';

update public.blog_posts set img = '/products/powder-7oh-93.webp', updated_at = now()
 where id = 'laboratory-detection-methods-for-7-hydroxymitragynine-in-canada'
   and coalesce(img, '') = '';

update public.blog_posts
   set img = coalesce(
         substring(body from 'src="(https://gqyvpfdxczvzevughqkx\.supabase\.co/storage/v1/object/public/[^"]+)"'),
         substring(body from 'src="(https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/[^"]+)"')
       ),
       updated_at = now()
 where coalesce(img, '') = ''
   and body ~ 'src="https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/';
