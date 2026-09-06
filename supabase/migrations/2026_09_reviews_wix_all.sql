-- All 135 published reviews from the old Wix store, 2026-09-06.
--
-- Read the header of this file before changing anything in it. Every number
-- below was measured against the captured data, not estimated.
--
-- WHERE IT CAME FROM. scripts/wix-reviews-dashboard.js captured the JSON the
-- Wix dashboard fetches underneath its reviews table, and
-- scripts/wix-review-products.js read the Product column off the rendered
-- table. Wix keys a review to an internal product UUID with no name attached,
-- so the two were joined on name + title + body: 135 of 135 matched, none
-- ambiguous, all 20 products resolved.
--
-- 🔴 THE GUARD IS A ONE-DAY WINDOW, NOT AN EXACT created_at, and that is the
-- most important thing here. 71 of these reviews are already in the database
-- from the earlier per-product batches, which read their dates off the
-- STOREFRONT widget. The dashboard renders in a different timezone, so five
-- of them differ by exactly one day — Say on blue-razz-30 and wild-berry-50,
-- Euphoric Momma on cherry-30, Patrick Bateman on wild-berry-50, Alli on
-- mojito-15. An exact-date guard, which is what CLAUDE.md prescribes and what
-- every earlier file uses, would have inserted those five a second time.
--
-- Replayed against the rows already in the migrations: the window skips 70
-- and inserts 65. It cannot merge two genuine reviews — no two reviews here
-- share a product and a reviewer within two days, and the only real repeat,
-- PJ on lime-30, is 55 days apart.
--
-- ⚠️ ONE EXISTING ROW HAS NO COUNTERPART: Samuel Boileau on cherry-30, from
-- 2026_08_reviews_cherry.sql. It is not in Wix's published list any more.
-- Nothing here matches it, so it is left exactly as it is — this file only
-- ever inserts.
--
-- DATES ARE THE DISPLAYED DATE, not the true timestamp, deliberately. The
-- capture carries a full ISO createdDate for every review — so the year
-- guessing that put two earlier batches twelve months out cannot happen here
-- — but storing it would put every one of these rows an hour or so away from
-- the 71 already stored, and the guard above depends on them agreeing.
--
-- verified IS PER REVIEW (13 of the 135 are not verified), read from Wix's own
-- flag rather than the badge on screen. It is a claim about a real purchase.
--
-- helpful_count is Wix's own foundHelpful, non-zero on 105 of them.
--
-- The Wix title is folded in as the first sentence, matching every earlier
-- batch — reviews has no title column. The rule was checked by replaying it
-- over the 71 rows already imported and comparing byte for byte.
--
-- RATINGS: 124 five-star, nine four, one two, one one. The critical ones are
-- included on purpose.
--
-- Text is dollar-quoted and unaltered. Typos, emoji, accents and curly
-- apostrophes are the reviewers' own.
--
-- ⚠️ PHOTOS ARE NOT IN THIS FILE. 16 reviews carry 19 customer photos. They
-- have to be uploaded to the review-images bucket first, and are attached by a
-- separate migration — a URL written before its object exists renders a broken
-- image on the page whose job is to look trustworthy.
--
-- Safe to run twice.

begin;

insert into public.reviews
  (product_id, name, rating, comment, approved, featured, verified,
   helpful_count, owner_reply, owner_reply_at, created_at)
select v.product_id, v.name, v.rating, v.comment, true, false, v.verified,
       v.helpful_count, v.owner_reply, v.owner_reply_at, v.created_at
from (values
  -- lime-30 — 22 reviews, avg 4.91  (Wix: 30mg 7OH tablet - Lime)
  ('lime-30', 'Adam Schumacher', 5::numeric,
   $rv$Flavour. Amazing flavour$rv$,
   true, 1, null::text, null::timestamptz, '2026-06-16'::timestamptz),
  ('lime-30', 'Izak', 5::numeric,
   $rv$Very solid. These are good quality they taste quite good to not too bitter, and is for sure real 7oh I’m quite happy with the cost and quality.$rv$,
   true, 2, null::text, null::timestamptz, '2026-04-09'::timestamptz),
  ('lime-30', 'luc lavoie', 5::numeric,
   $rv$the best place. i try to find something to improve at this website.i find nothing.Best place if you want the best costomer service possible.I do not need another place to furfill my need.Thanks$rv$,
   true, 3, $rv$Thanks Luc! Appreciate your business$rv$, '2026-03-07'::timestamptz, '2026-03-07'::timestamptz),
  ('lime-30', 'M.L.', 5::numeric,
   $rv$The best. Great product, extremely quick and easy to deal with. Thank you as always!$rv$,
   true, 3, $rv$Thanks for your business!$rv$, '2026-03-07'::timestamptz, '2026-03-04'::timestamptz),
  ('lime-30', 'PJ', 5::numeric,
   $rv$Customer review. This is a real review, no BS I Have a lot of pain from doing my job and this product works. The customer service is very good and highly recommend 7OHyea!$rv$,
   true, 3, $rv$Thanks PJ, appreciate all your business!$rv$, '2026-03-07'::timestamptz, '2026-03-03'::timestamptz),
  ('lime-30', 'Void', 5::numeric,
   $rv$quality product. Great tabs! I've only ordered a few times but i think these will be my go to tabs. Still have a few other tabs to try so maybe that will change but you really can't go wrong ordering these. price, quality and effects of the tabs are all really good.$rv$,
   true, 3, null::text, null::timestamptz, '2026-02-18'::timestamptz),
  ('lime-30', 'Joel R', 5::numeric,
   $rv$Quality Product as Always. I've purchased from 7ohyea a few times and it's definitely the best place I've ordered from! Prices are fair, quality is amazing and they are super quick to ship the order (same day all 3 times I've ordered)! Looking forward to my next purchase, keep up the great work!$rv$,
   true, 2, $rv$Really appreciate the review and thanks for your business Joel :)$rv$, '2026-02-18'::timestamptz, '2026-02-18'::timestamptz),
  ('lime-30', 'Js', 5::numeric,
   $rv$Best ones I've tried. These guys are great. Get my delivery across the country in less than 24 hours. Great service and awesome products$rv$,
   true, 1, $rv$Really appreciate your business and the review!$rv$, '2026-02-06'::timestamptz, '2026-02-06'::timestamptz),
  ('lime-30', 'Tyler', 5::numeric,
   $rv$Great vendor. All of the products are consistent and top notch, and the customer service is exceptional - fast, attentive, and easy to get a hold of.$rv$,
   true, 1, $rv$Thanks for your business and the review Tyler!$rv$, '2026-02-05'::timestamptz, '2026-02-03'::timestamptz),
  ('lime-30', 'Jesse D', 5::numeric,
   $rv$Top notch service and top notch supplier. Great product, great customer service, fast delivery no bullshit. Highly recommend$rv$,
   true, 1, $rv$Thanks for your feedback and business Jesse!$rv$, '2026-02-05'::timestamptz, '2026-01-29'::timestamptz),
  ('lime-30', 'PJ', 5::numeric,
   $rv$7OHyea! First I will say that the customer service is awesome. They’re very helpful and knowledgeable. The product is good & clean, absolutely no issues or complaints. 👍👍$rv$,
   true, 2, $rv$Appreciate the review PJ, thanks for your business!$rv$, '2026-01-07'::timestamptz, '2026-01-07'::timestamptz),
  ('lime-30', 'Rich', 5::numeric,
   $rv$Legit. Great product with excellent customer service. It arrived in just one day, and the reasonable price means I don’t have to spend a fortune buying from the U.S.$rv$,
   true, 4, $rv$Appreciate the review! Thanks for your business. Glad you don't have to buy from the US anymore$rv$, '2026-01-03'::timestamptz, '2026-01-03'::timestamptz),
  ('lime-30', 'Big D', 5::numeric,
   $rv$Best 7 vendor in Canada. Handsdown the best supplier in Canada with the most responsive customer I've seen both for US ans CAN vendors. Also taste isn't bad, actually better than other I've goûtent with actual flavor that tasted like médecine.$rv$,
   true, 3, $rv$Appreciate the review! Thanks for your business$rv$, '2026-01-02'::timestamptz, '2026-01-02'::timestamptz),
  ('lime-30', 'Norrister R', 5::numeric,
   $rv$Excellent. High quality, fast shipping and exactly as described. Recommended.$rv$,
   true, 4, $rv$Appreciate the review! Thanks for your business$rv$, '2026-01-02'::timestamptz, '2026-01-02'::timestamptz),
  ('lime-30', 'Brad', 5::numeric,
   $rv$Very warm. One of my favourite products so far, looking forward to more$rv$,
   true, 4, $rv$Appreciate the review Brad!$rv$, '2025-12-17'::timestamptz, '2025-12-17'::timestamptz),
  ('lime-30', 'Jmath', 5::numeric,
   $rv$Good stuff. Great quality clean and well formed$rv$,
   true, 3, $rv$Thanks for your review! Much appreciated$rv$, '2025-11-27'::timestamptz, '2025-11-27'::timestamptz),
  ('lime-30', 'Brent', 5::numeric,
   $rv$Very strong stuff. I ordered a couple 30mg tabs last week and they showed up fairly quick. Be very careful with these if you’re new or just trying it for the first time. I broke 1 30mg in half and took 15mg to start, and I’m confident that had I taken the whole thing I most likely would have overdosed. I weigh around 190lbs and I think 1/4 tab or around 5mg would be the ideal and safest place to start. I would actually recommend that they offer this product in a 5mg version. I will be buying more! Thanks$rv$,
   true, 6, null::text, null::timestamptz, '2025-11-19'::timestamptz),
  ('lime-30', 'Fernando ruiz', 4::numeric,
   $rv$Very good. This product is very good, it has strength and it doesn’t make you fell hangover after the stimulant effect , it’s very relaxing$rv$,
   true, 3, $rv$Thanks for the review Fernando!$rv$, '2025-11-13'::timestamptz, '2025-11-13'::timestamptz),
  ('lime-30', 'Jesse James', 5::numeric,
   $rv$Top tier product and service. Great company, very reliable, responsive, respectful. Product is very good, potent, consistent. Highly recommended$rv$,
   true, 3, $rv$Thanks for the review Jesse! Happy to hear you're liking the new product$rv$, '2025-11-12'::timestamptz, '2025-11-12'::timestamptz),
  ('lime-30', 'Tom', 5::numeric,
   $rv$Quick arrival. Great product. Order shipped Friday and arrived Monday morning. Discreet and quick! Top notch product to boot.$rv$,
   true, 4, $rv$Hey Tom, thanks for the review! Glad to hear you're happy with our new tablets$rv$, '2025-11-11'::timestamptz, '2025-11-11'::timestamptz),
  ('lime-30', 'Michelle', 5::numeric,
   $rv$So far so good. Just ordered, got a email verifying shipping , price was good. Will update with quality and how long the shipping takes once I receive ! Looking forward to having a Canadian vendor finally !!!$rv$,
   false, 5, null::text, null::timestamptz, '2025-11-08'::timestamptz),
  ('lime-30', 'DM', 4::numeric,
   $rv$Good 7oh product. Fast shipping! The tablets were good quality, nice minty taste. My only complaint is they felt like they are slightly under dosed, probably closer to 20mg in each tablet (I have experience dosing with pure 7oh powder). Overall satisfied with my order and happy to have a Canadian 7oh vendor.$rv$,
   true, 8, $rv$Hey Dane, appreciate the honest review. We are doing our best to provide accurately dosed tablets at the lowest prices. Try our current tablets, they are from a new supplier and are 3rd party lab tested for potency.$rv$, '2025-11-08'::timestamptz, '2025-10-28'::timestamptz),

  -- powder-7oh-93 — 20 reviews, avg 5.00  (Wix: 93% pure 7OH powder)
  ('powder-7oh-93', 'Tdawg', 5::numeric,
   $rv$Awesome test results! Always arrives quickly never been more then 3 business days and the product is outstanding purity every time, mg scale heavily recommended for how potent this stuff is!$rv$,
   true, 0, null::text, null::timestamptz, '2026-07-14'::timestamptz),
  ('powder-7oh-93', 'Jordan', 5::numeric,
   $rv$Consistently great product. Product is very consistent and is absolutely great everytime.$rv$,
   true, 0, null::text, null::timestamptz, '2026-07-12'::timestamptz),
  ('powder-7oh-93', 'Tay', 5::numeric,
   $rv$This is some dope dope. This stuff Is basically just legal smack. It makes me nod out but also somehow gives me energy at the same time. The main difference between 7oh and street down is that you can’t overdose in the same way due to it being less strong on the receptors responsible for respiratory depression but instead causes the body to safely eject it before getting to the point of becoming dangerous; making this stuff way safer than traditional opiates in my experience. All you need is a key bump and your set.$rv$,
   true, 1, null::text, null::timestamptz, '2026-07-06'::timestamptz),
  ('powder-7oh-93', 'Sheamus Pearson', 5::numeric,
   $rv$Great stuff. Everything is amazing quality very consistent and great shipping and very fast response if emailing them and I think the warnings are a must great site great ppl good shit$rv$,
   true, 2, $rv$Thanks for taking the time to leave a review, much appreciated!$rv$, '2026-06-27'::timestamptz, '2026-06-27'::timestamptz),
  ('powder-7oh-93', 'Ron Stoesigar', 5::numeric,
   $rv$Good product. Extremely effective for pain management$rv$,
   true, 2, $rv$Thanks for your business Ron!$rv$, '2026-06-16'::timestamptz, '2026-06-16'::timestamptz),
  ('powder-7oh-93', 'Matt Murphy', 5::numeric,
   $rv$Great. A little too great if you’re picking up what I’m laying down. Be responsible with it and it’s really great on a weekend morning with coffee.$rv$,
   false, 4, null::text, null::timestamptz, '2026-05-13'::timestamptz),
  ('powder-7oh-93', 'Samuel', 5::numeric,
   $rv$Excellent products! Very good product from what I’ve experienced so far looking like will be my future go to Vendor for now on for sure. Also wanted to mention for people with chronic pain all there products work very well. This one especially!$rv$,
   true, 1, $rv$Thanks for the review, hope to keep doing business with you!$rv$, '2026-05-01'::timestamptz, '2026-05-01'::timestamptz),
  ('powder-7oh-93', 'Noah', 5::numeric,
   $rv$93% Powder. as good as the last time i ordered! price is reasonable, effects hit well and overall just a good experience and helps with my chronic pain. can't go wrong ordering from here.$rv$,
   true, 3, null::text, null::timestamptz, '2026-03-13'::timestamptz),
  ('powder-7oh-93', 'Niko', 5::numeric,
   $rv$Good Stuff. Quickly becoming my #1 source. Shipping was nice and fast and product is flawless in all aspects. I'll be ordering more soon.$rv$,
   true, 3, $rv$Thanks for taking the time to leave a review Niko, glad you're liking the product!$rv$, '2026-03-07'::timestamptz, '2026-03-06'::timestamptz),
  ('powder-7oh-93', 'TeaTime', 5::numeric,
   $rv$Thumbs up. Good stuff. This gram was from the orange-ish batch of 92%, not the current lighter colour one I can't speak for yet. If their quality is the similar, then it is an effective product, 5 stars. Also, the shipping was very fast and received within 24hours of ordering. I'll be making more purchases.$rv$,
   true, 3, null::text, null::timestamptz, '2026-02-22'::timestamptz),
  ('powder-7oh-93', 'Ilya', 5::numeric,
   $rv$Great Product. Good quality product with fast shipping from a helpful company. Always a pleasure to do business.$rv$,
   true, 2, null::text, null::timestamptz, '2026-02-20'::timestamptz),
  ('powder-7oh-93', 'Morgan', 5::numeric,
   $rv$Fantastic - EDITED TO ADD TAN POWDER. I just wanted to edit and add that I've now tried both the yellow and tan powders, and I'm equally impressed with both. Potency is very similar and good value for the money. Also, customer service is excellent, making transactions friendly and easy. Original Review: Great product and great customer service. Shipped quickly and packaged well. Quality product at a good price. Will be ordering again as soon as it's back in stock.$rv$,
   true, 3, $rv$Thanks Morgan, glad you're liking the product!$rv$, '2026-02-17'::timestamptz, '2026-02-17'::timestamptz),
  ('powder-7oh-93', 'Yerooo', 5::numeric,
   $rv$So glad i found this. Tired of having to wait months to get powder shipped from the states You are a lifesaver And its high quality$rv$,
   true, 4, $rv$Glad you found us! Thanks for the review$rv$, '2026-02-17'::timestamptz, '2026-02-16'::timestamptz),
  ('powder-7oh-93', 'ali007', 5::numeric,
   $rv$7oh pow. I have been searching relentlessly, trying to find some of this powder but all of them are American ones which do not ship to Canada. To my shock I found out about this site on reddit and was absolutely ecstatic. I am happy to hear that you will be looking for more suppliers as well and possibly bring the costs down. I definitely want to be a regular customer. Once i get my order and test it, I will submit a new review.$rv$,
   true, 1, $rv$Thank you for your business, glad you found us!$rv$, '2026-02-05'::timestamptz, '2026-01-28'::timestamptz),
  ('powder-7oh-93', 'L ketterer', 5::numeric,
   $rv$7 oh powder. Absolutely fantastic. Decent price . Only Canadian vendor that even comes close to competing with American sites . Some of the best powder I have had$rv$,
   true, 5, $rv$Thanks for your business! Glad to hear you're liking it. We are working on finding new suppliers to bring costs down even more in the future$rv$, '2026-01-11'::timestamptz, '2026-01-11'::timestamptz),
  ('powder-7oh-93', 'Sam', 5::numeric,
   $rv$Great pow. Best powder available in Canada$rv$,
   true, 4, $rv$Appreciate the review Sam, thanks for your business!$rv$, '2026-01-07'::timestamptz, '2026-01-05'::timestamptz),
  ('powder-7oh-93', 'J', 5::numeric,
   $rv$Strong. I am very familiar with powder and have ordered lots of different percentages and types, this was the strongest I've found so far and I needed half the amount that I usually take per dose, so keep in mind that you may want to cut the dose down with how strong this powder$rv$,
   true, 6, $rv$Thank you for the feedback J, appreciate your business!$rv$, '2026-01-07'::timestamptz, '2026-01-04'::timestamptz),
  ('powder-7oh-93', 'Tom', 5::numeric,
   $rv$Stellar vendor. Great product backed up by a super communicative vendor who goes the extra mile. The first shipment of powder was packed loose and being such a fine powder made it a real challenge to even extract product from packaging.. after some feedback he promptly changed the way its packed (in tiny little jars) now and even threw some extra powder on subsequent order for free. Issues of any kind are dealt with immediately.. I'd give 4 thumbs up if I could!$rv$,
   true, 9, $rv$Appreciate the feedback and the review Tom! Things are always improving here based on customer feedback$rv$, '2025-11-29'::timestamptz, '2025-11-29'::timestamptz),
  ('powder-7oh-93', 'DM', 5::numeric,
   $rv$Great quality. Excellent quality and prompt shipping. Thank you!$rv$,
   true, 2, $rv$Thanks for your review! Glad to hear you're happy with the product$rv$, '2025-11-18'::timestamptz, '2025-11-18'::timestamptz),
  ('powder-7oh-93', 'Jesse James', 5::numeric,
   $rv$Great product and company. Very reliable, communicative and dependable company. Great product, uniform, potent, pure. Highly recommended$rv$,
   false, 4, $rv$Thanks for the review Jesse! Happy to hear you're liking the new product$rv$, '2025-11-12'::timestamptz, '2025-11-12'::timestamptz),

  -- blue-razz-30 — 14 reviews, avg 4.93  (Wix: 30mg 7OH tablet - Blue Raspberry V2)
  ('blue-razz-30', 'AJ', 5::numeric,
   $rv$First time buy. I’ve used kratom many times in the past, and was curious about 7oh. Was recommended 7ohyea. Shipping was extremely quick and efficient, and product was on par. I am def going to order again and you should too if you’re on the fence.$rv$,
   true, 0, $rv$Thank you for giving us a try!!! Appreciate that you took the time to leave a nice review :)$rv$, '2026-09-06'::timestamptz, '2026-09-05'::timestamptz),
  ('blue-razz-30', 'Say', 5::numeric,
   $rv$Crazy fast shipping. I've tried alot of different tabs on this site and these are the best by far. I still cant get over how fast this sh*t gets across the country with puraltor. It shows up to my door in Ontario in like 18 hours everytime never once had an issue .$rv$,
   true, 1, null::text, null::timestamptz, '2026-08-15'::timestamptz),
  ('blue-razz-30', 'Nolan', 5::numeric,
   $rv$A+++. Normally I’m pretty apprehensive with trying new vendors but, I’m so glad i did!!! Amazing product and amazing customer service!! Big thanks to the 7ohyea team!$rv$,
   true, 0, $rv$Thanks for giving us a try! Glad to hear we did not disappoint$rv$, '2026-08-05'::timestamptz, '2026-07-30'::timestamptz),
  ('blue-razz-30', 'Ryan', 5::numeric,
   $rv$Worth it. Def worth the price quick and discreet shipping too flavour wasnt the greatest just kinda sweet with slightly bitterness but over all effects were what was expected$rv$,
   true, 0, null::text, null::timestamptz, '2026-07-17'::timestamptz),
  ('blue-razz-30', 'Shaun', 5::numeric,
   $rv$Amazing product/service. The customer service, quality and shipping times have beat all other vendors! Will be returning!$rv$,
   true, 1, $rv$Big thanks for the nice review, appreciate your business Shaun!$rv$, '2026-07-24'::timestamptz, '2026-07-15'::timestamptz),
  ('blue-razz-30', 'Lewis', 5::numeric,
   $rv$Lab Reviews are great. Can’t beat the customer service and products offered for testing!$rv$,
   true, 0, null::text, null::timestamptz, '2026-07-15'::timestamptz),
  ('blue-razz-30', '30mg blue rasp', 5::numeric,
   $rv$Great product. Definately will buy again$rv$,
   true, 0, $rv$Thanks for leaving a review! Appreciate your business$rv$, '2026-07-03'::timestamptz, '2026-07-03'::timestamptz),
  ('blue-razz-30', 'Kayla R.', 5::numeric,
   $rv$Great product. I was ordering from another site previously, but decided to try 7ohyea. I suffer from chronic regional pain syndrome and chronic neuropathy after a failed spine surgery, and these provide the prefect relief needed. The owner/staff are very responsive, and helpful! The product is superb and the pricing is amazing. The taste isnt that bad at all honestly 🤣 . Highly recommended, and I will be a returning customer.$rv$,
   true, 2, $rv$Appreciate the review and thanks for trying us out!$rv$, '2026-07-03'::timestamptz, '2026-07-03'::timestamptz),
  ('blue-razz-30', 'J man', 5::numeric,
   $rv$Solid vendor. Placed my first order, it’s always nervous when you trying a new vendor but sometimes U have to take risk in life. Got my pack in 5 business days. Got everything I ordered cant wait to use these in my “science experiments” thx 70hyea !!$rv$,
   true, 1, $rv$Thanks for taking the time to leave a review, much appreciated!$rv$, '2026-06-27'::timestamptz, '2026-06-20'::timestamptz),
  ('blue-razz-30', 'Adam Schumacher', 5::numeric,
   $rv$Great value. Taste well and work well 😀$rv$,
   true, 1, null::text, null::timestamptz, '2026-06-16'::timestamptz),
  ('blue-razz-30', 'Absternak', 4::numeric,
   $rv$Legit and safe but lacking identification information. There is a major lack of info about 7OH site legitimacy in Canada which was worrisome as you don't know what you're getting or even if you're going to get it - the most info was about this site so I went for it. Thankfully, I can say that it is safe (which is most important), the shipping was extremely fast, customer service was excellent and the product is good. The only negative is the complete lack of any identification information - not even the strength. Rectify that -> 5/5!$rv$,
   true, 2, null::text, null::timestamptz, '2026-06-06'::timestamptz),
  ('blue-razz-30', 'Logie', 5::numeric,
   $rv$Balance. The perfect balance. I cannot say anymore than that. Top quality top feels.$rv$,
   true, 0, $rv$Thanks for your review! Glad you're liking them$rv$, '2026-04-29'::timestamptz, '2026-04-29'::timestamptz),
  ('blue-razz-30', 'Funkyfrugalmom', 5::numeric,
   $rv$All The Fuzzy Feels. I love how these tabs give the kick in looking for in the day followed by the pain relief I need at night. I am so happy to have found an affordable supplier. The taste isn’t bad at all but I only split them in half and take with water as they are still gonna taste like you expect regardless. Quality is awesome and I would highly recommend.$rv$,
   true, 0, $rv$Really appreciate you taking the time to leave a review! Glad you are happy with the product and thanks for your business :)$rv$, '2026-04-28'::timestamptz, '2026-04-28'::timestamptz),
  ('blue-razz-30', 'Tom', 5::numeric,
   $rv$Best 7oh seller in the Country. Don't wan't to sound corny or anything, but I know quite a bit about "7oh" products in general, in extraction/transformation/distribution, you name it and Im telling y'all, you will not get a better bang for your buck anywhere else(don't try to tell me "yes when i buy 2000 tabs for this unknown site i get em for 1 a pop", I know that. 10/10 Listing, products and 11/10 for the service, that's how you make lasting buisness. Hope you stay for a long time bro.$rv$,
   true, 8, $rv$Thanks Tom, really appreciate you taking the time to leave a review. Glad you're enjoying the product!$rv$, '2026-03-11'::timestamptz, '2026-03-11'::timestamptz),

  -- berry-cherry-15 — 11 reviews, avg 4.82  (Wix: 15mg 7OH tablet - Berry Cherry)
  ('berry-cherry-15', 'MoJo', 5::numeric,
   $rv$Great quality. Very impressed with this product. Great for headaches when Tylenol just isn’t enough$rv$,
   true, 0, null::text, null::timestamptz, '2026-07-14'::timestamptz),
  ('berry-cherry-15', 'Megs', 5::numeric,
   $rv$Very berry. Great product, agree with the recommendations in starting slow. As someone who is experienced with the plants where this comes from it's no joke. Tastes great as well!$rv$,
   true, 0, null::text, null::timestamptz, '2026-06-20'::timestamptz),
  ('berry-cherry-15', 'Joel R', 5::numeric,
   $rv$High Quality. Every order I've made is high quality and always the correct amount, this one is no exception! Best place to get 7oh in Canada$rv$,
   true, 1, $rv$Appreciate the kind words Joel, thanks for your business!$rv$, '2026-06-16'::timestamptz, '2026-06-16'::timestamptz),
  ('berry-cherry-15', 'Adam Schumacher', 5::numeric,
   $rv$Value. Great value for the taste and strong effect$rv$,
   true, 1, null::text, null::timestamptz, '2026-06-16'::timestamptz),
  ('berry-cherry-15', 'Vena', 4::numeric,
   $rv$good on the go. These taste fine and do pack a punch. They are perfect for when one needs a quick and easy dose.$rv$,
   true, 1, null::text, null::timestamptz, '2026-06-13'::timestamptz),
  ('berry-cherry-15', 'Gruau', 4::numeric,
   $rv$Great, barely no bitterness. Great for beginners and they taste amazing. Good price too$rv$,
   true, 0, null::text, null::timestamptz, '2026-06-12'::timestamptz),
  ('berry-cherry-15', 'Anonymous', 5::numeric,
   $rv$Really helps. Very effective pain management and very good quality and service$rv$,
   true, 0, null::text, null::timestamptz, '2026-06-10'::timestamptz),
  ('berry-cherry-15', 'YxngHackey', 5::numeric,
   $rv$Amazing and impressed. The amount of pain I have is insane and it hurts so bad and idt I would of made it much longer with these doctors that won’t help me get any relief it’s torture but these tablet help big time I love them they may not take it all away but my pain level goes from 8/10 to an amazing 2/10 - 3/10 these really saved me they also make me very relaxed and the keep my spirits high and my brain clear! Thank you so much for helping me 7ohyea$rv$,
   true, 2, $rv$Thanks for leaving a review, very happy that these are helping you!$rv$, '2026-05-22'::timestamptz, '2026-05-21'::timestamptz),
  ('berry-cherry-15', 'JH Avy', 5::numeric,
   $rv$Nice for a first time. First time trying 7OH, got 10 of these. had 1 and a half, and man was it nice. Relaxed, skin numbed, solid body buzz, no anxiety and pain in joints gone. Sensational stuff. Next time I'll be grabbing the 30's. Great Canadian source.$rv$,
   true, 5, null::text, null::timestamptz, '2026-05-16'::timestamptz),
  ('berry-cherry-15', 'Funky Frugal Mom', 5::numeric,
   $rv$Great Product. I love these so much it’s like a boost of energy and warm fuzzy feeling throughout the day. I have tried every other brand and have written my comparison on my blog, feel free to check it out here: https://www.funkyfrugalmommy.com/2025/12/what-is-kratom-and-does-it-work.html?m=1$rv$,
   true, 5, null::text, null::timestamptz, '2026-04-28'::timestamptz),
  ('berry-cherry-15', 'Riv', 5::numeric,
   $rv$Good stuff as always. Ordered from you a couple times now and so far so good. Only source I currently know and I’m not disappointed. These 93% tablets are HQ and taste great. This stuff is so good for waking up in the morning (mood and energy boost), nice to take with friends, working out, post workout , makes cardio effortless, pain.. It’s a life enhancer but try not to take it everyday like I do. Sometimes I get super irritable on it I stash em into an empty vitamin bottle 💯 Keep some in my wallet as well.$rv$,
   true, 3, $rv$Thanks for taking the time to write a review! Appreciate your business and glad you're enjoying the product$rv$, '2026-04-24'::timestamptz, '2026-04-24'::timestamptz),

  -- fruit-punch-50 — 9 reviews, avg 4.89  (Wix: 50mg 7OH tablet - Fruit Punch)
  ('fruit-punch-50', 'A-a-ron', 5::numeric,
   $rv$Keep up the good work. I have tried tablets from a few different manufacturers, and this is by far my favourite. The quality is consistent time after time and they taste great along with the reliable strength. The quick shipping and fast response to email is a bonus on a great product.$rv$,
   true, 1, $rv$Thanks for taking the time to leave a review, really appreciate your business!$rv$, '2026-06-27'::timestamptz, '2026-06-03'::timestamptz),
  ('fruit-punch-50', 'G.B', 5::numeric,
   $rv$Great and legit. I was scared first to buy im an anxous person but then i caved in and boy i dont regret it these taste really good no bitterness whatsoever which most buisness in 7oh world do and great price if only it could go down i bit it would be my preferd site$rv$,
   true, 2, $rv$Glad to hear you're liking them! Thanks for shopping with us$rv$, '2026-04-10'::timestamptz, '2026-04-10'::timestamptz),
  ('fruit-punch-50', 'Lo De Marco', 4::numeric,
   $rv$Great potency - made me a bit dizzy the morn after. As a daily (heavy, lt's be honest) user of K leaf i was curious about this and used only maybe a tenth of a tablet at a time, to a max of a third of a tablet over a few hours. Effects were good, worthwhile, and only drawback was compared to leaf i def felt a little dizzy and weird the next day. As we all know, these botanicals are not without their dangers and i am all ears to people who have weaned off of them (or opiates proper) - harm reduction is what it is!$rv$,
   true, 6, null::text, null::timestamptz, '2026-02-28'::timestamptz),
  ('fruit-punch-50', 'Steve', 5::numeric,
   $rv$The Real Deal. I’ve ordered from 7ohyeah multiple times now. Each time the orders have been correct, the product is excellent quality, and with Express shipping it arrives the next day for me. Canadian prices are high everywhere, but 7ohyea is the least expensive option that I’ve found, and the quality is better than the more expensive vendors out there right now. I’m very happy with my experience with 7ohyea, and I will definitely order again!$rv$,
   true, 4, $rv$Thank you for your business and feedback Steve!$rv$, '2026-02-11'::timestamptz, '2026-02-11'::timestamptz),
  ('fruit-punch-50', 'Fernando', 5::numeric,
   $rv$Good. I have to say this is good 7, high potency and it last for long time , good to have a better sleep too , I would recommend this product a 100%$rv$,
   true, 1, $rv$Glad you're liking it, thanks for your business!$rv$, '2026-02-11'::timestamptz, '2026-02-09'::timestamptz),
  ('fruit-punch-50', 'Sam', 5::numeric,
   $rv$Good Stuff. Taste is not as good as the 30s but great product overall. Fantastic service, by far the most responsive vendor I've dealt with in the US and Canada.$rv$,
   true, 3, null::text, null::timestamptz, '2026-01-17'::timestamptz),
  ('fruit-punch-50', 'L ketterer', 5::numeric,
   $rv$50 mg tabs. These tabs smacked all of them have so far . Besides the unlfavored 30s . They were still ok$rv$,
   true, 3, null::text, null::timestamptz, '2026-01-11'::timestamptz),
  ('fruit-punch-50', 'Michele', 5::numeric,
   $rv$Great! Super product, amazing service all around. You’ve earned a loyal customer. Thank you, 7OHyea!$rv$,
   false, 2, $rv$Thanks Michele! We appreciate your support$rv$, '2025-11-20'::timestamptz, '2025-11-20'::timestamptz),
  ('fruit-punch-50', 'DJ', 5::numeric,
   $rv$Great product, great company. 10/10 product, very consistent, and effective. Very reliable, responsive company. Highly recommended$rv$,
   false, 6, $rv$Appreciate the review DJ!$rv$, '2025-11-13'::timestamptz, '2025-11-13'::timestamptz),

  -- powder-7oh-83 — 8 reviews, avg 5.00  (Wix: 83% pure 7OH powder)
  ('powder-7oh-83', 'Megs', 5::numeric,
   $rv$Excellent. So I highly agree with following the recommendations in dosage. I am quite experienced in kratom. Start off with small doses! As someone who has taken kratom for a long time, this concentrated form of what comes from the plant is highly potent. Excellent quality.$rv$,
   true, 2, $rv$Yes, we agree. Thanks for taking the time to leave a review!$rv$, '2026-06-27'::timestamptz, '2026-06-20'::timestamptz),
  ('powder-7oh-83', 'Adam Schumacher', 5::numeric,
   $rv$Best powder. Best powder and website in Canada without a doubt, high quality and the products are described very well so you know what your getting before buying. Thanks again guys 😃$rv$,
   true, 3, null::text, null::timestamptz, '2026-06-18'::timestamptz),
  ('powder-7oh-83', 'Jared', 5::numeric,
   $rv$Sweet spot. Hard to describe not exactly sure why but this 83 powder is my favourite out of the extracts. Just as fast and potent but a bit "warmer" (?) than 90-something I tried a while ago. Love the variety available here, it helps determine what exactly works best given everyone metabolizes things a bit differently.$rv$,
   true, 3, null::text, null::timestamptz, '2026-06-09'::timestamptz),
  ('powder-7oh-83', 'Xnllla', 5::numeric,
   $rv$my go-to. always my go-to. Great product, just like all others. For those with high tolerance and proper tools, this can be a great option, as it is significantly cheaper per mg. I buy it to make personalized capsules, where I can decide my own parameters such as flavour and dosage to fit my routine.$rv$,
   true, 3, null::text, null::timestamptz, '2026-05-14'::timestamptz),
  ('powder-7oh-83', 'void', 5::numeric,
   $rv$perfect. ive tried 5 different powders from here now and i think this one's my fav. the price is fair and the quality is great. and as a bonus, when you're scooping the powder to weigh it before dosing it barely sticks to the scooper so you dont lose any. updated review july 30 2026: got to try the new batch and it is just as great as the old one. still my favourite powder of all time out of any vendor.$rv$,
   true, 4, null::text, null::timestamptz, '2026-05-04'::timestamptz),
  ('powder-7oh-83', 'Samuel', 5::numeric,
   $rv$Good powders this one and the 93% are my favourites forsure. very good quality and also customer service! Great for being trust worthy and giving what you order which makes me wanna get them more customers that use 7-oh as well Looking forward to future business! Really just depends on your pain levels and what works for you and looking for. There 93% and this one are my favourites forsure.$rv$,
   true, 3, $rv$Really appreciate your business Samuel, nice to talk to to you!$rv$, '2026-05-06'::timestamptz, '2026-05-01'::timestamptz),
  ('powder-7oh-83', 'Gill', 5::numeric,
   $rv$My favourite powder. It's subtle but the effect is there: just enough secondary alkaloids to contribute to a broader spectrum effect, and there's no noticeable loss of potency with the overall effect when it comes to this and the 90%+ powders in my experience. I've tried them all and personally this is my favourite powder. And one just cannot go wrong with this vendor! Generous and they've fantastic, very responsive customer service, and will take the time required to answer your questions.$rv$,
   true, 7, null::text, null::timestamptz, '2026-04-21'::timestamptz),
  ('powder-7oh-83', 'Rather not say', 5::numeric,
   $rv$Great product. Great product fast shipping and good customer service. Will be ordering again$rv$,
   true, 3, null::text, null::timestamptz, '2026-04-19'::timestamptz),

  -- powder-7oh-81 — 7 reviews, avg 5.00  (Wix: 81% pure 7OH powder)
  ('powder-7oh-81', 'Sheamus Pearson', 5::numeric,
   $rv$Issues fixed. Smelled like solvent let it sit out for day totally fine still hits great issue fixed thank you for reaching out super fast. Bought 5 grams never had any problems but this jar i just got smells strongly of solvent still great powder just little concerning other powders never had any smell like this$rv$,
   true, 0, $rv$Solvent test came back very low on this batch, see the COA posted. Some solvents leave a stronger smell than others especially on a fresh batch. It will fade over time. The previous 77% powder was the same and we sold a lot of it, zero complaints on effects. This does not mean the powder contains unsafe solvent levels. We don't notice any excessive solvent taste either$rv$, '2026-08-22'::timestamptz, '2026-08-22'::timestamptz),
  ('powder-7oh-81', 'Void', 5::numeric,
   $rv$Best bang for your buck. Tried out the new batch and it's great! less bitter, slightly more potent and for the same price as the old batch! price per mg wise this is the best deal on the site i believe. Def would recommend, especially if the only thing that put you off of the old batch was the bitterness because it's barely bitter imo. Thank you 7ohyea for keeping your prices reasonable <3$rv$,
   true, 4, $rv$Agreed, much better than the last batch! Appreciate all your business!!$rv$, '2026-08-05'::timestamptz, '2026-08-01'::timestamptz),
  ('powder-7oh-81', 'Nathaniel', 5::numeric,
   $rv$Great Products & Service. Not one complaint. Great service when concerns arise. Personable & Professional. 5 Stars ⭐️$rv$,
   true, 0, $rv$Thanks man! Always a pleasure doing business with you$rv$, '2026-08-05'::timestamptz, '2026-08-01'::timestamptz),
  ('powder-7oh-81', 'cal', 5::numeric,
   $rv$great professional lab grade powder. pretty quick shipping! i was a bit skeptical at first because there’s an overwhelmingly amount of good reviews on various platforms, just to find out they are all just honest and true! haven’t tested it yet but it’s well packaged and you can tell the powder is professional grade by its consistency, good stuff keep it up!$rv$,
   true, 3, $rv$Thanks for taking the time to leave a review, much appreciated! Yes the reviews are legit, we don't delete anything here$rv$, '2026-06-27'::timestamptz, '2026-06-24'::timestamptz),
  ('powder-7oh-81', 'Vena', 5::numeric,
   $rv$Amazing all around. Vendor first: these guys are dialed in. Fast communication, smooth ordering, and ridiculously quick Purolator shipping. That always sets a great tone. As for the 77, yes, it's bitter—but that bitterness feels like part of its character. What stood out was how full and rounded it felt. It has a warmth and depth that makes it feel complete. Great product, great service, great experience. ⭐ ⭐ ⭐ ⭐ ⭐$rv$,
   true, 3, $rv$Really appreciate you taking the time to leave a nice review, thanks for your business!$rv$, '2026-06-16'::timestamptz, '2026-06-13'::timestamptz),
  ('powder-7oh-81', 'Gill', 5::numeric,
   $rv$Great Powder. I understand that some find this powder to be more bitter than the others. While that may be true, I don't believe it's really that bad, and the fact that it's 77 is great for me personally as I enjoy the feeling of the secondary alkaloids. It's rounder. Warmer. IMO. Also believe the broader spectrum nature of this 77 powder makes it effective for quite some time without tolerance to effects. Finally must say this vendor is top-shelf. They work closely with you and give fast responses.$rv$,
   true, 2, null::text, null::timestamptz, '2026-05-15'::timestamptz),
  ('powder-7oh-81', 'nina', 5::numeric,
   $rv$best in the game for canada. I can't tell you how many times 7ohyea has saved me from running out. They have like unbelievably fast shipping with Purolator it gets to me the next day. The product is always topnotch. if you're on the fence, just give it a try. Best customer service out there to :)$rv$,
   true, 3, $rv$Glad to hear that, thanks for your business!$rv$, '2026-05-13'::timestamptz, '2026-05-08'::timestamptz),

  -- fullspectrum-lemonade-15 — 6 reviews, avg 4.33  (Wix: 15mg 7OH "Full Spectrum" tablet - Strawberry Lemonade)
  ('fullspectrum-lemonade-15', 'Lahey', 5::numeric,
   $rv$Exceptional. This product is exactly as described and works very well for my mental health and pain relief needs. The customer service is friendly, honest and professional.$rv$,
   true, 0, null::text, null::timestamptz, '2026-05-02'::timestamptz),
  ('fullspectrum-lemonade-15', 'FunkyFrugalMom', 5::numeric,
   $rv$Amazing Quality. These tabs are the perfect blend to give you that warm fuzzy feeling. The energy you need during the day followed by the pain relief you are looking for at night as well. Will be a customer for life, the prices are fantastic and the flavour is better than most.$rv$,
   true, 1, $rv$Really appreciate you taking the time to leave a review! Glad you are happy with the product and thanks for your business :) Get these while they last!$rv$, '2026-04-28'::timestamptz, '2026-04-28'::timestamptz),
  ('fullspectrum-lemonade-15', 'J', 5::numeric,
   $rv$Pretty good quality and value. Ive orderd from this site for awhile other than the 55mg ones i got awhile ago that were super chalky tasting wirh little to no flavour ive had no complaints this one surprised me because youre forsure getting a great value the extra alkaloid content amplifys eveeything i find a lot more relaxing it’s something other vendors ans producers should consider we see the same issues wirh weed theres no other cannabinoids in the bud to influence the high so most strains just give you a generic stoned$rv$,
   true, 1, null::text, null::timestamptz, '2026-04-22'::timestamptz),
  ('fullspectrum-lemonade-15', 'Adam S', 5::numeric,
   $rv$Good quality, good company they reply fast about any shipping issues etc... would definely recommend this product$rv$,
   true, 4, null::text, null::timestamptz, '2026-04-08'::timestamptz),
  ('fullspectrum-lemonade-15', 'V', 1::numeric,
   $rv$Not good. Not that great pretty disappointed$rv$,
   true, 0, $rv$Sorry to hear that, keep in mind these are more bitter than our other tabs due to the high secondary alkaloid content. They are one of our most popular tabs though$rv$, '2026-04-07'::timestamptz, '2026-04-06'::timestamptz),
  ('fullspectrum-lemonade-15', 'Noah', 5::numeric,
   $rv$Freebie. Got a few of these as a freebie in my latest order. They're good and the extra alkaloids make the experience better. I think they're also a good pickup to lower tolerance since the MIT and other alkaloids will make it last longer before you have to redose. decent price as well although i prefer powder over tabs. tabs are nice if you're out and about and can't measure your powder though. would recommend. only downside is if taste bothers you a lot but i don't have a problem with the bitterness.$rv$,
   false, 3, $rv$Glad to hear you're liking them! These are very popular$rv$, '2026-04-07'::timestamptz, '2026-03-30'::timestamptz),

  -- cherry-30 — 5 reviews, avg 5.00  (Wix: 30mg MGM-15 tablet - Cherry)
  ('cherry-30', 'Samuel', 5::numeric,
   $rv$Great quality! Accidentally deleted first review ahah wanted to say great vendor if your thinking about trying them out!$rv$,
   true, 0, null::text, null::timestamptz, '2026-08-20'::timestamptz),
  ('cherry-30', 'John', 5::numeric,
   $rv$You guys are doing gods work. I appreciate how consistent you mail out your products. And even more appreciate the complete open honesty of the risks involved with these substances. There seems to be someone with some dignity behind this website. And for that, thank you!! Friend$rv$,
   true, 3, null::text, null::timestamptz, '2026-08-14'::timestamptz),
  ('cherry-30', 'Bill Nye', 5::numeric,
   $rv$First time trying MGM-15. Haven’t took 7-OH in a while so I have zero tolerance. I ordered some 7-OH along with MGM-15. Just took 7.5mg 7-OH with 7.5mg MGM-15. Should have took em separately or a lower dose of both because now I’m a bit nauseated just lying down on the couch. If I only took 7.5mg 7-OH I’d have completed my workout already. MGM-15 is a full agonist so I feel the respiratory depression and nausea like when I tried dillies. Everyone reacts different, some don’t get nausea easily. Just always start low$rv$,
   true, 1, null::text, null::timestamptz, '2026-08-14'::timestamptz),
  ('cherry-30', 'Euphoric Momma', 5::numeric,
   $rv$Absolutely what I was hoping for! I am completely impressed with the quality of the MGM tabs. These tabs are basically like taking an opioid, the pain relief is unbeatable, the energy and happy mood is simply perfect. I would highly recommend to anyone suffering from chronic pain. Wait to go guys, amazing product!$rv$,
   true, 2, null::text, null::timestamptz, '2026-08-14'::timestamptz),
  ('cherry-30', 'Trav', 5::numeric,
   $rv$Solid tabs. Took 1 30 and I’m feeling great while writing this. Thanks to the folks at 7ohyeah. Will be ordering again$rv$,
   true, 3, $rv$Thanks for taking the time to leave a review Trav!$rv$, '2026-08-05'::timestamptz, '2026-08-05'::timestamptz),

  -- fullspectrum-mint-15 — 5 reviews, avg 4.60  (Wix: 15mg 7OH / 40mg Mitragynine "Full Spectrum" tablet - Mint)
  ('fullspectrum-mint-15', 'Kyle. K', 4::numeric,
   $rv$Holy Mint! The tablets are quite large and the mint flavor is VERY strong. More importantly, they were pretty awesome and worked great!! Always happy with the products from 7Ohyea!$rv$,
   true, 0, $rv$Yes, those were the previous version, try these new ones that are regular size and are a little less minty :) Appreciate the review, glad they worked well for you!$rv$, '2026-08-12'::timestamptz, '2026-08-12'::timestamptz),
  ('fullspectrum-mint-15', 'Nadia', 5::numeric,
   $rv$Too good. Took half and fought the urge to sleep. Beautiful euphoric feeling. It's really strong so start low and take 1/2 hr to kick in for me.$rv$,
   true, 0, $rv$Appreciate the nice review, thanks Nadia!$rv$, '2026-07-24'::timestamptz, '2026-07-17'::timestamptz),
  ('fullspectrum-mint-15', 'Alvin S.', 4::numeric,
   $rv$Pretty good. Feels stronger than the plain. Naturally.$rv$,
   true, 0, null::text, null::timestamptz, '2026-07-14'::timestamptz),
  ('fullspectrum-mint-15', 'Sheamus Pearson', 5::numeric,
   $rv$Awesome love the mix. Love the full spectrum wit the 7 n the new pill shape fixed all my problems so another banger product just need mgm, c9 and pusdo$rv$,
   true, 1, null::text, null::timestamptz, '2026-07-04'::timestamptz),
  ('fullspectrum-mint-15', 'Tom', 5::numeric,
   $rv$Great addition. These are very delightful. The proportions of this blend are spot on. A great new addition to the lineup and the mint is a nice change from all the artifical flavors. Great value and only downside is the size is a bit bulky.$rv$,
   false, 3, $rv$Thanks for leaving a review Tom! Check out this latest batch, they are the same size as all our other tabs now$rv$, '2026-07-03'::timestamptz, '2026-07-02'::timestamptz),

  -- wild-berry-50 — 4 reviews, avg 4.25  (Wix: 50mg 7OH tablet - Wild Berry)
  ('wild-berry-50', 'Aidan', 5::numeric,
   $rv$Awesome. Effects and strength exactly as expected, was able easily split the tab to take half doses. Great product, good communication, and fast shipping$rv$,
   false, 0, $rv$Thanks for taking the time to leave a review!$rv$, '2026-09-04'::timestamptz, '2026-09-04'::timestamptz),
  ('wild-berry-50', 'Haywire', 5::numeric,
   $rv$Waaabamm. Feel dandy bobandy$rv$,
   false, 0, $rv$You're welcome :)$rv$, '2026-09-06'::timestamptz, '2026-09-02'::timestamptz),
  ('wild-berry-50', 'Say', 2::numeric,
   $rv$Feel like 30's. These are weak I bought them so I could get 2 doses outta every tab but I end up eating the 2nd half 30 minutes later cuz they aren't doing much. They feel like 30's straight up. The shipping is crazy quick ill give u that but no chance id get these again 💯$rv$,
   true, 0, $rv$Hmmm that's odd, these are made with 7oh powder from the same supplier as the 30mg tabs you get from us and they are dosed correctly. No other complaints on these so far. Sounds like maybe a tolerance issue or something, no idea. Maybe you respond differently to the new batch of powder$rv$, '2026-08-15'::timestamptz, '2026-08-15'::timestamptz),
  ('wild-berry-50', 'Patrick Bateman', 5::numeric,
   $rv$Excellent quality and Effects. I really enjoyed this guys products. Everything is dosed properly, wide variety of flavors. and insanely fast shipping, I'm talking not even a full 24 hours had passed and I received the package. Thank you guys$rv$,
   true, 2, $rv$Appreciate the review, glad you're liking these!$rv$, '2026-08-14'::timestamptz, '2026-08-13'::timestamptz),

  -- orange-50 — 4 reviews, avg 5.00  (Wix: 50mg 7OH tablet - Orange)
  ('orange-50', '7-ohnonymous', 5::numeric,
   $rv$Best Vendor in Canada. 7ohyea is an amazing vendor. Everything on this site is top notch , including these tabs which are very potent. My first time ordering I was very nervous because of other sketchy vendors but 7ohyea is extremely professional in every aspect and the most reliable vendor out there. Just place your order and don't stress.$rv$,
   true, 4, $rv$Really appreciate the review! Thanks for your business$rv$, '2026-07-01'::timestamptz, '2026-07-01'::timestamptz),
  ('orange-50', 'Mark', 5::numeric,
   $rv$The BEST. Top-notch service for this company, let’s just say they went above and beyond to get my order through! Great taste great strength and great purity on these ones, as an avid user from the states I’ve been needing a company like this to exist up here in Canada, and these guys are definitely it! 7 OH YEAH THATS RIGHT!!$rv$,
   false, 2, $rv$Thanks for taking the time to leave a review Mark, happy to do business with you!$rv$, '2026-07-01'::timestamptz, '2026-06-28'::timestamptz),
  ('orange-50', 'Dave S.', 5::numeric,
   $rv$Lovely tabs. Very strong, great euphoria that has legs.$rv$,
   true, 1, $rv$Thanks for the review Dave!$rv$, '2026-06-16'::timestamptz, '2026-06-12'::timestamptz),
  ('orange-50', 'Samuel', 5::numeric,
   $rv$Great choice. Very nice! Good effects with the 93% 7-oh and taste can’t go wrong if wanting good quality tablets$rv$,
   false, 1, null::text, null::timestamptz, '2026-06-10'::timestamptz),

  -- lemon-mit-100 — 4 reviews, avg 5.00  (Wix: 100mg Mitragynine tablet - Lemon)
  ('lemon-mit-100', 'Noah', 5::numeric,
   $rv$Received as a bonus. I got these on top of my recent order of 83% powder. decided to try it out last night, as well as today and i'm a fan! like Adam said, they're great when added with 7oh. imo i could see this helping with lowering tolerance if you struggle with that. i'll be using my remaining tabs as a boost to the powder and buying more soon. using only half a tab (50mg) and 20-30mg of 7-oh seems to be the sweet spot for me. for reference my avg dose is ~35-40mg of pure 7-oh ( 40-50mg of 83% powder)$rv$,
   false, 1, $rv$Thanks for the review, glad you are liking them!$rv$, '2026-06-27'::timestamptz, '2026-06-19'::timestamptz),
  ('lemon-mit-100', 'Adam Schumacher', 5::numeric,
   $rv$Smooth effects. Great balanced effect especially when you just use a little 7oh as well$rv$,
   true, 3, null::text, null::timestamptz, '2026-06-16'::timestamptz),
  ('lemon-mit-100', 'Markus', 5::numeric,
   $rv$Nice. Really smooth synergistic effects when combined with 7-OH. Still experimenting but these tabs make it easy to pair with different dose ratios.$rv$,
   true, 2, null::text, null::timestamptz, '2026-06-10'::timestamptz),
  ('lemon-mit-100', 'Thad', 5::numeric,
   $rv$Game Changer. Ha! These tablets are fantastic. Honestly can't find a single thing wrong with 'em. Having the equivalent mitragynine of my daily fat pile of powder in a well-pressed, scored, and mildly flavoured lemony tablet and a half? The convenience is wild. Something I'd been wishing we could get for a long time. Vendor is kind, support is lightning-fast and there are several options for shipping. This is where I'll be making return purchases. 5/5 easy.$rv$,
   true, 4, null::text, null::timestamptz, '2026-06-09'::timestamptz),

  -- strawberry-lime-30 — 3 reviews, avg 5.00  (Wix: 30mg 7OH tablet - Strawberry Lime)
  ('strawberry-lime-30', 'John', 5::numeric,
   $rv$Enjoyable. Enjoyable but easy does it$rv$,
   true, 0, null::text, null::timestamptz, '2026-07-04'::timestamptz),
  ('strawberry-lime-30', 'Adam Schumacher', 5::numeric,
   $rv$Amazing. This flavor basically hides all the bitterness of the 7oh if that's something that bothers you than this is perfect$rv$,
   true, 1, null::text, null::timestamptz, '2026-06-18'::timestamptz),
  ('strawberry-lime-30', 'Xnllla', 5::numeric,
   $rv$By far my favourite 7oh product, perfect flavour and effect balance. Tablets are sweet with a secondary tang to it. I find, products from 83% powder produce longest lasting effect compared to other powders. Peak effect within 30 minutes, lasts for 2-3 hours, and then slowly fades but still provides a lingering receptors coverage for the last 3 hours. Absolutely a rebuy. No other seller can match 7ohyea's prices. Top notch quality. Consistently great products. The seller is extremely responsive$rv$,
   true, 2, null::text, null::timestamptz, '2026-05-14'::timestamptz),

  -- grape-15 — 3 reviews, avg 5.00  (Wix: 15mg 7OH tablet - Grape)
  ('grape-15', 'Frank', 5::numeric,
   $rv$15mg grape. Ordered at 3:30 on a Friday and they actually got it package and shipped before end of day Amazing vendor with excellent service, by far the most on point guys to order from was blown away they could actually ship that before end of day$rv$,
   true, 0, $rv$Thanks for leaving a review! Yes we do our best to get everything shipped out the same day if possible$rv$, '2026-06-27'::timestamptz, '2026-06-21'::timestamptz),
  ('grape-15', 'Adam Schumacher', 5::numeric,
   $rv$Great flavour. Great flavour and works!$rv$,
   true, 1, null::text, null::timestamptz, '2026-06-16'::timestamptz),
  ('grape-15', 'Steve Menard', 5::numeric,
   $rv$Best option in Canada. I bought from 7ohyea for my 3rd time now and every time I'm more than satisfied. The products are quality and hit the spot. Relatively cheap prices. Carefully packaged and orders are processed so quickly I get my order the next day or in 2 days with purolator even on the east coast. Also the pills (15-30mg ) taste really good.$rv$,
   true, 2, null::text, null::timestamptz, '2026-06-04'::timestamptz),

  -- powder-7oh-fullspectrum-65 — 3 reviews, avg 4.67  (Wix: 65% pure 7OH "Full Spectrum" powder)
  ('powder-7oh-fullspectrum-65', 'void', 5::numeric,
   $rv$fire. really wish i bought more when it was still around. it was really good, plus the extra alkaloids in it made it last longer imo. great price too!$rv$,
   true, 0, null::text, null::timestamptz, '2026-04-26'::timestamptz),
  ('powder-7oh-fullspectrum-65', 'Tom', 4::numeric,
   $rv$above average. Product was as described. I really appreciate this company and how the deliver great products to customers in a timely manner. I will continue to do business with 7ohyea! for years to come.$rv$,
   true, 0, null::text, null::timestamptz, '2026-04-20'::timestamptz),
  ('powder-7oh-fullspectrum-65', 'Adam S', 5::numeric,
   $rv$Is what is says it is. It is what is says it is which is awesome. Works well, comes in a container so the powder doesn't get everywhere and is easy to dose.$rv$,
   true, 6, $rv$Appreciate the review Adam, glad you like it!$rv$, '2026-03-10'::timestamptz, '2026-03-08'::timestamptz),

  -- mojito-15 — 2 reviews, avg 5.00  (Wix: 15mg 7OH tablet - Mojito (Mint/Lime))
  ('mojito-15', 'Alli', 5::numeric,
   $rv$Amazing product. I found this site a couple of days ago and after reading many reviews, I decided to order a few tabs to see if they helped my pain. I actually woke up with a migraine today and normally nothing gets rid of them. NOTHING. These were delivered this morning and I'm astonished how well they work. I will absolutely be back.$rv$,
   true, 0, null::text, null::timestamptz, '2026-08-13'::timestamptz),
  ('mojito-15', 'Michele', 5::numeric,
   $rv$This is my favourite! The 15mg mojito is my favourite tablet. I live with chronic pain and migraines. It’s just the right strength to numb the pain so I can carry on with my day. My orders are always delivered within a couple of days 😊$rv$,
   true, 1, $rv$Thanks for your review! It's a favorite here too :)$rv$, '2026-07-24'::timestamptz, '2026-07-24'::timestamptz),

  -- powder-mit-fullspectrum-43 — 2 reviews, avg 5.00  (Wix: 43% pure Mitragynine "Full Spectrum" powder)
  ('powder-mit-fullspectrum-43', 'Sheamus Pearson', 5::numeric,
   $rv$Love this even wit 7 tolerance. This is great full spectrum and a true full spectrum extract even wit my 7oh tolly this still gives strong effects at 50-100mg has long legs and the effects are just like plain leaf but stronger if you enjoy kratoms more muscle relaxant or dissociative properties you’ll love this hope this helps a little also helps keep 7oh tolly down by less redosing needed$rv$,
   true, 0, $rv$Glad you're liking it, thanks for the review!$rv$, '2026-07-02'::timestamptz, '2026-07-02'::timestamptz),
  ('powder-mit-fullspectrum-43', 'Adam Schumacher', 5::numeric,
   $rv$Great value. Awesome product, taste is a little bitter but the relaxing effect that has a nice balance of pain relief and mood boosting effects. Overall this is a great product and the pros of this defiantly outway the taste.$rv$,
   true, 2, $rv$Yes, we agree! Thanks for leaving a review!$rv$, '2026-06-27'::timestamptz, '2026-06-20'::timestamptz),

  -- mixed-berry-30 — 2 reviews, avg 5.00  (Wix: 30mg 7OH tablet - Mixed Berry)
  ('mixed-berry-30', 'V', 5::numeric,
   $rv$Perfect for me. I have Ankylosing Spondylitis and I am in pain every day. Those have been helpful when I ran out of my medication. They help with the pain and I don't need to take a lot to feel the effects. Definitely will order more. Shipping is fast normally the next day and prices are good.$rv$,
   true, 3, $rv$Thank you for leaving a review! Glad to hear it's working for you$rv$, '2026-03-16'::timestamptz, '2026-03-16'::timestamptz),
  ('mixed-berry-30', 'A.J', 5::numeric,
   $rv$Great product. Great product - clean, consistent, potent. A great company, very reliable, quick shipping. Highly recommended!$rv$,
   false, 2, null::text, null::timestamptz, '2025-12-21'::timestamptz),

  -- powder-7oh-90 — 1 review, avg 5.00  (Wix: 90% pure 7OH powder)
  ('powder-7oh-90', 'Adam Schumacher', 5::numeric,
   $rv$Fast hitting. Great quality as usual this one is fast hitting.$rv$,
   true, 3, null::text, null::timestamptz, '2026-04-09'::timestamptz)

) as v(product_id, name, rating, comment, verified, helpful_count,
       owner_reply, owner_reply_at, created_at)
where not exists (
  select 1 from public.reviews r
   where r.product_id = v.product_id
     and lower(trim(r.name)) = lower(trim(v.name))
     and r.created_at >= v.created_at - interval '1 day'
     and r.created_at <  v.created_at + interval '2 days'
);

do $$
declare n int; p int;
begin
  select count(*), count(distinct product_id) into n, p from public.reviews;
  raise notice 'reviews now: % across % products', n, p;
  -- 135, not 136. The live database also holds Samuel Boileau on cherry-30,
  -- who is no longer in Wix and is not in this file — but a FRESH project
  -- replaying the migrations has only these 135, and that replay is the
  -- documented recovery path. An assertion of 136 rolled it back. Caught by
  -- running this file against an empty scratch database, not by reading it.
  if n < 135 then
    raise exception 'Expected at least 135 reviews, found %. Rolling back.', n;
  end if;
end $$;

commit;
