-- ============================================================
-- 7OHYEA — Supabase Schema
-- Safe to re-run: uses IF NOT EXISTS and drops policies before recreating
-- ============================================================

-- Orders table
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  name TEXT,
  address JSONB DEFAULT '{}',
  items JSONB NOT NULL DEFAULT '[]',
  subtotal NUMERIC(10,2) NOT NULL,
  shipping NUMERIC(10,2) DEFAULT 0,
  total NUMERIC(10,2) NOT NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('card', 'etransfer', 'crypto')),
  payment_status TEXT DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'failed', 'refunded')),
  fulfillment_status TEXT DEFAULT 'unfulfilled' CHECK (fulfillment_status IN ('unfulfilled', 'fulfilled', 'cancelled')),
  -- Vestigial Stripe columns. Stripe is gone, but 2026_07_checkout_integrity.sql
  -- builds a unique index on stripe_session_id, so a fresh install still needs
  -- these to exist for the migration chain to apply cleanly.
  stripe_session_id TEXT,
  stripe_payment_intent TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_full_access" ON public.orders;
CREATE POLICY "service_full_access" ON public.orders
  TO service_role USING (true) WITH CHECK (true);

-- Contact inquiries
CREATE TABLE IF NOT EXISTS public.inquiries (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  type TEXT DEFAULT 'contact' CHECK (type IN ('contact', 'wholesale', 'partner')),
  name TEXT,
  email TEXT NOT NULL,
  subject TEXT,
  message TEXT NOT NULL,
  read BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.inquiries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_full_access" ON public.inquiries;
CREATE POLICY "service_full_access" ON public.inquiries
  TO service_role USING (true) WITH CHECK (true);

-- Function to update updated_at automatically
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS on_orders_updated ON public.orders;
CREATE TRIGGER on_orders_updated
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ================================================================
-- CMS TABLES
-- ================================================================

CREATE TABLE IF NOT EXISTS public.products (
  id          text PRIMARY KEY,
  name        text NOT NULL,
  sub         text,
  cat         text NOT NULL DEFAULT 'tab7oh',
  strength    text NOT NULL DEFAULT 's30',
  tone        text DEFAULT 't1',
  price       numeric(10,2) NOT NULL,
  compare_at  numeric(10,2),
  count       text,
  mg          text,
  purity      text DEFAULT 'Lab-tested',
  form        text DEFAULT 'Pressed tablet',
  rating      numeric(3,1) DEFAULT 4.9,
  reviews     int DEFAULT 0,
  badge       text,
  blurb       text,
  use_note    text DEFAULT 'Analytical & research use only',
  serving     text DEFAULT 'Not for human consumption',
  img         text,
  active      boolean DEFAULT true,
  sort_order  int DEFAULT 0,
  created_at  timestamptz DEFAULT now(),
  updated_at  timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.blog_posts (
  id          text PRIMARY KEY,
  title       text NOT NULL,
  cat         text,
  read_time   text,
  date_label  text,
  tone        text DEFAULT 't1',
  excerpt     text,
  body        text,
  img         text,
  featured    boolean DEFAULT false,
  published   boolean DEFAULT false,
  sort_order  int DEFAULT 0,
  created_at  timestamptz DEFAULT now(),
  updated_at  timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.site_content (
  key         text PRIMARY KEY,
  value       text,
  updated_at  timestamptz DEFAULT now()
);

ALTER TABLE public.products     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_posts   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_content ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_full_access"        ON public.products;
DROP POLICY IF EXISTS "public read active products" ON public.products;
CREATE POLICY "service_full_access"        ON public.products TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "public read active products" ON public.products FOR SELECT USING (active = true);

DROP POLICY IF EXISTS "service_full_access"         ON public.blog_posts;
DROP POLICY IF EXISTS "public read published posts"  ON public.blog_posts;
CREATE POLICY "service_full_access"         ON public.blog_posts TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "public read published posts"  ON public.blog_posts FOR SELECT USING (published = true);

DROP POLICY IF EXISTS "service_full_access"      ON public.site_content;
DROP POLICY IF EXISTS "public read site content" ON public.site_content;
CREATE POLICY "service_full_access"      ON public.site_content TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "public read site content" ON public.site_content FOR SELECT USING (true);

-- ================================================================
-- SEED DATA – Products (all 13)
-- ================================================================
INSERT INTO public.products (id, name, sub, cat, strength, tone, price, compare_at, count, mg, purity, form, rating, reviews, badge, blurb, use_note, serving, img, active, sort_order) VALUES
  ('berry-cherry-15','15 mg 7OH Tablet — Berry Cherry','Lowest strength · flavored','tab7oh','s15','t6',3,3.5,'Single tablet · 15 mg 7OH','15 mg','Lab-tested','Pressed tablet',4.9,0,'On sale','A calibrated 15 mg 7-hydroxymitragynine reference tablet in a Berry Cherry profile. Research-grade and lab-tested for consistent, reproducible alkaloid content batch to batch.','Analytical & research use only','Not for human consumption','/products/berry-cherry-15.webp',true,1),
  ('grape-15','15 mg 7OH Tablet — Grape','Lowest strength · flavored','tab7oh','s15','t3',3,3.5,'Single tablet · 15 mg 7OH','15 mg','Lab-tested','Pressed tablet',4.8,0,'On sale','A calibrated 15 mg 7OH reference tablet in a Grape profile. Lab-tested for purity and consistent strength, made for controlled study workflows.','Analytical & research use only','Not for human consumption','/products/grape-15.webp',true,2),
  ('blue-razz-30','30 mg 7OH Tablet — Blue Raspberry','Mid strength · flavored','tab7oh','s30','t2',6,7,'Single tablet · 30 mg 7OH','30 mg','Lab-tested','Pressed tablet',4.9,0,'10% off','Our 30 mg 7OH reference tablet in a Blue Raspberry profile. Calibrated strength and verified purity for reproducible analytical work.','Analytical & research use only','Not for human consumption','/products/blue-razz-30.webp',true,3),
  ('strawberry-lime-30','30 mg 7OH Tablet — Strawberry Lime','Mid strength · flavored','tab7oh','s30','t1',6,7,'Single tablet · 30 mg 7OH','30 mg','Lab-tested','Pressed tablet',4.8,0,'On sale','A 30 mg 7OH reference tablet in a Strawberry Lime profile. Lab-tested, consistent, and made for controlled research environments.','Analytical & research use only','Not for human consumption','/products/strawberry-lime-30.webp',true,4),
  ('lime-30','30 mg 7OH Tablet — Lime','Mid strength · flavored','tab7oh','s30','t4',6,7,'Single tablet · 30 mg 7OH','30 mg','Lab-tested','Pressed tablet',4.7,0,'On sale','A 30 mg 7OH reference tablet in a Lime profile. Standardized strength and verified alkaloid content for reproducible study results.','Analytical & research use only','Not for human consumption','/products/lime-30.webp',true,5),
  ('orange-50','50 mg 7OH Tablet — Orange','Highest strength · flavored','tab7oh','s50','t5',9,10,'Single tablet · 50 mg 7OH','50 mg','Lab-tested','Pressed tablet',4.8,0,'Highest strength','Our highest-strength 50 mg 7OH reference tablet in an Orange profile. Calibrated for protocols that require a larger, consistent reference dose.','Analytical & research use only','Not for human consumption','/products/orange-50.webp',true,6),
  ('fruit-punch-50','50 mg 7OH Tablet — Fruit Punch','Highest strength · flavored','tab7oh','s50','t6',9,10,'Single tablet · 50 mg 7OH','50 mg','Lab-tested','Pressed tablet',4.8,0,'Highest strength','A 50 mg 7OH reference tablet in a Fruit Punch profile. Verified purity and reproducible strength for demanding analytical workflows.','Analytical & research use only','Not for human consumption','/products/fruit-punch-50.webp',true,7),
  ('lemon-mit-100','100 mg Mitragynine Tablet — Lemon','Mitragynine reference · flavored','mit','pure','t4',2.4,3.5,'Single tablet · 100 mg mitragynine','100 mg','Lab-tested','Pressed tablet',4.7,0,'On sale','A 100 mg mitragynine extract reference tablet in a Lemon profile. Lab-tested for consistent mitragynine content in comparative studies.','Analytical & research use only','Not for human consumption','/products/lemon-mit-100.webp',true,8),
  ('mit-fullspectrum-43','43% Mitragynine "Full Spectrum" Powder','Full-spectrum reference material','mit','pure','t3',6.75,null,'Sold per gram','43% MIT','Lab-tested','Loose powder',4.8,0,'New','A 43% mitragynine full-spectrum powder for method development and comparative analysis. Domestic, lab-verified reference material.','Analytical & research use only','Not for human consumption','/products/mit-fullspectrum-43.webp',true,9),
  ('mit-95','95% Mitragynine Powder','High-purity reference material','mit','pure','t2',13.5,null,'Sold per gram','95% MIT','Lab-tested','Loose powder',4.9,0,null,'A 95% pure mitragynine powder for analytical reference and method validation. Rigorously tested for purity and consistency.','Analytical & research use only','Not for human consumption','/products/mit-95.webp',true,10),
  ('powder-7oh-77','77% Pure 7OH Powder','7OH reference material','powder','pure','t1',50,null,'Sold per gram','77% 7OH','Lab-tested','Loose powder',4.8,0,null,'A 77% pure 7-hydroxymitragynine powder for laboratory reference and analytical study. Verified purity, shipped domestically from BC.','Analytical & research use only','Not for human consumption','/products/powder-7oh-77.webp',true,11),
  ('powder-7oh-83','83% Pure 7OH Powder','7OH reference material','powder','pure','t5',55,null,'Sold per gram','83% 7OH','Lab-tested','Loose powder',4.8,0,null,'An 83% pure 7OH powder for reproducible analytical reference work. Independently tested for purity and alkaloid content.','Analytical & research use only','Not for human consumption','/products/powder-7oh-83.webp',true,12),
  ('powder-7oh-93','93% Pure 7OH Powder','Highest-purity 7OH reference','powder','pure','t6',65,null,'Sold per gram','93% 7OH','Lab-tested','Loose powder',4.9,0,'Highest purity','Our highest-purity 93% 7OH powder, for analytical reference requiring the most consistent and reproducible material. Lab-verified, made in Canada.','Analytical & research use only','Not for human consumption','/products/powder-7oh-93.webp',true,13)
ON CONFLICT (id) DO NOTHING;

-- ================================================================
-- SEED DATA – Blog Posts (6 articles)
-- ================================================================
INSERT INTO public.blog_posts (id, title, cat, read_time, date_label, tone, excerpt, body, featured, published, sort_order) VALUES
  (
    'what-is-7oh',
    'What is 7-hydroxymitragynine, really?',
    'Science', '6 min', 'May 2026', 't1',
    'The alkaloid behind the name 7OHYEA — what it is, how it differs from raw leaf, and why potency demands more care, not less.',
    $body$<p>You've probably seen "7OH" on labels and in forum threads, usually wrapped in either hype or fear. The truth is more ordinary, and more useful: <strong>7-hydroxymitragynine is one of the alkaloids that occurs naturally in the kratom leaf</strong> — present in small amounts, and considerably more active than the leaf's primary compound, mitragynine.</p><h2>It's a minor alkaloid by quantity, a major one by effect</h2><p>Raw kratom leaf is mostly mitragynine, with 7-hydroxymitragynine making up a fraction of a percent. But potency and quantity aren't the same thing. A little 7OH goes a long way, which is exactly why concentrated tablets deserve more respect — not less — than a scoop of powder.</p><blockquote>The more potent the format, the smaller your starting step should be. Potency is a reason to slow down, never to speed up.</blockquote><h2>Why we standardize and test every batch</h2><p>Because 7OH is so active, small variations matter. That's the entire reason we produce in a controlled facility and put each batch through an independent lab: so the number on the label is the number in the tablet. When you can see the alkaloid content, you can make a real decision instead of a hopeful guess.</p><ul><li><strong>Known content</strong> — every batch is quantified before it ships.</li><li><strong>No spiking</strong> — we don't lace products with mystery additives.</li><li><strong>Matched paperwork</strong> — the COA you read is the batch you receive.</li></ul><h2>What this means for how you use it</h2><p>If you're coming from raw leaf, do not assume your usual amount translates. Start at the lowest available step, wait a full 45 minutes, and judge from there. Keep rest days. Don't combine it with alcohol or other sedatives.</p><div class="callout"><strong>Not medical advice.</strong> This article is general information, not a recommendation. 7OH products are sold for laboratory and research use and aren't approved to treat any condition.</div>$body$,
    true, true, 1
  ),
  ('start-low','Start low, go slow: a beginner''s first week','Responsible use','5 min','May 2026','t4','A practical, no-hype walkthrough of finding your floor before your ceiling.','<p>This article is coming soon. Check back for the full piece, or subscribe to our newsletter to be notified when new articles go live.</p><div class="callout"><strong>Research use only.</strong> Content on this site is for informational purposes and does not constitute medical advice.</div>',false,true,2),
  ('read-coa','How to actually read a certificate of analysis','Transparency','4 min','Apr 2026','t3','Alkaloid percentages, heavy-metal limits, microbial screens — decoded line by line.','<p>This article is coming soon. Check back for the full piece, or subscribe to our newsletter to be notified when new articles go live.</p><div class="callout"><strong>Research use only.</strong> Content on this site is for informational purposes and does not constitute medical advice.</div>',false,true,3),
  ('kratom-sleep','7OH, rest, and recovery: what people report','Wellness','5 min','Apr 2026','t5','Why some reach for a low evening dose — and the honest limits of what we can claim.','<p>This article is coming soon. Check back for the full piece, or subscribe to our newsletter to be notified when new articles go live.</p><div class="callout"><strong>Research use only.</strong> Content on this site is for informational purposes and does not constitute medical advice.</div>',false,true,4),
  ('tolerance','Tolerance and rest days, explained','Responsible use','4 min','Mar 2026','t6','How tolerance builds, why daily use backfires, and how rotation keeps your baseline honest.','<p>This article is coming soon. Check back for the full piece, or subscribe to our newsletter to be notified when new articles go live.</p><div class="callout"><strong>Research use only.</strong> Content on this site is for informational purposes and does not constitute medical advice.</div>',false,true,5),
  ('storage','Storing botanicals so they actually last','Practical','3 min','Mar 2026','t2','Light, heat, and humidity are the enemies of alkaloid content. Here''s the simple fix.','<p>This article is coming soon. Check back for the full piece, or subscribe to our newsletter to be notified when new articles go live.</p><div class="callout"><strong>Research use only.</strong> Content on this site is for informational purposes and does not constitute medical advice.</div>',false,true,6)
ON CONFLICT (id) DO NOTHING;

-- ================================================================
-- SEED DATA – Site Content
-- ================================================================
INSERT INTO public.site_content (key, value) VALUES
  ('home_eyebrow',   'Lab-tested · ships from Nanaimo, BC'),
  ('home_headline',  'Research-grade 7OH — calibrated for serious study.'),
  ('home_subtext',   'Consistent alkaloid content, independent lab reports, and domestic shipping. 7-hydroxymitragynine reference material made for researchers who care about reproducibility.'),
  ('about_headline', 'We exist because lab-grade consistency matters.'),
  ('about_body_1',   'Imprecise reference material produces imprecise results. We started 7OHYEA to solve the consistency problem — not to sell hype, not to chase volume, but to make it possible to work with 7-hydroxymitragynine without wondering if batch two will behave like batch one.'),
  ('about_body_2',   'Every product leaves our Nanaimo facility with an independent certificate of analysis attached. The alkaloid content on the label is the alkaloid content in the tablet. That sounds like the floor, not the ceiling — and it is. It''s just a floor most of the category never clears.'),
  ('about_body_3',   'We ship domestically, test independently, and keep the catalog small enough to keep it honest. Research use only, always.')
ON CONFLICT (key) DO NOTHING;
