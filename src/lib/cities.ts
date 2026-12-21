export interface CityFaq { q: string; a: string; }
export interface CityContent {
  slug: string; name: string; province: string;
  metaTitle: string; metaDescription: string;
  h1: string; intro: string; body: string;
  faq: CityFaq[];
  /** City slugs shown in "Also serving", nearest first. Omitted = the first four other cities. */
  nearby?: string[];
}

// Unique copy per city, from the SEO content package.
//
// The package promised "free shipping on orders over $300" in 13 places and a
// "2 PM EST" cutoff in 10. Neither was true: there is no free-shipping rule
// anywhere in the code, so a $300 order was still charged the carrier rate, and
// dispatch is from British Columbia, so the cutoff is Pacific. Seven entries also
// claimed Saturday dispatch, which contradicts the no-weekend rule stated
// everywhere else. All corrected — don't paste the original copy back in.
export const CITIES: CityContent[] = [
  {
    "slug": "toronto",
    "name": "Toronto",
    "province": "ON",
    "metaTitle": "7OH in Toronto | Order Online, Ships from BC",
    "metaDescription": "Order 7OH tablets for delivery to Toronto and the GTA. Order by 2 PM PT on a business day for same-day dispatch from BC. Research use only.",
    "h1": "Buy 7OH Tablets in Toronto",
    "intro": "7OH tablets for Toronto, pressed from third-party lab-tested powder, shipped directly to your door. Whether you're in the downtown core, North York, Scarborough, or Etobicoke, we deliver premium 7-hydroxymitragynine tablets with same-day processing on orders placed before 2 PM PT.",
    "body": "7OHYea is Canada's trusted source for pure 7OH tablets. The powders our tablets are pressed from are third-party lab tested for potency and purity, so you know what the material is. No fillers, no guesswork. We ship from within Canada, which means no customs delays, no seized packages, and no surprise duties. Toronto customers typically receive orders within 1-2 business days via tracked shipping. Our 30mg tablets are pressed to a precise strength for consistency, so results are reliable from lot to lot. Unlike overseas vendors, we're a Canadian-owned operation with local customer support. Have questions about shipping or product selection? We're here to help, and we understand Canadian regulations. We process and ship Monday to Friday from our Canadian facility, with full tracking provided on every order. Orders are packed and dispatched from British Columbia Monday to Friday, so the same-day cut-off is 2 PM Pacific, which is 5 PM Eastern. Parcels travel by Purolator Express with tracking, and the shipping cost is calculated at checkout from your postal code and shown before you pay.",
    "faq": [
      {
        "q": "How fast is shipping to Toronto?",
        "a": "Most Toronto orders arrive within 1-2 business days. Orders placed before 2 PM PT ship same day."
      },
      {
        "q": "Is 7OH legal in Toronto?",
        "a": "As of our last check, yes: 7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act, the federal law that applies in Toronto as everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources."
      },
      {
        "q": "Do you offer local pickup in Toronto?",
        "a": "We currently ship all orders. No local pickup is available at this time, but delivery is fast within the GTA."
      },
      {
        "q": "What's the difference between 7OH and kratom?",
        "a": "7OH (7-hydroxymitragynine) is a minor alkaloid found in trace amounts in kratom leaf. Our tablets are pressed from isolated 7OH at a defined strength, so the content is consistent from tablet to tablet."
      },
      {
        "q": "Which areas around Toronto do you deliver to?",
        "a": "Every address in the Greater Toronto Area, including Mississauga, Brampton, Markham, Vaughan, Oakville and Scarborough, as well as Hamilton and the rest of Ontario. Orders ship from British Columbia by Purolator Express, and the delivery cost is calculated at checkout from your postal code."
      },
      {
        "q": "How can I pay for an order to Toronto?",
        "a": "At checkout you can pay by credit or debit card (Visa, Mastercard, Amex), Interac e-Transfer, or USDC. Card payment is completed securely after you place the order."
      }
    ],
    "nearby": ["mississauga", "hamilton", "kitchener-waterloo", "london"]
  },
  {
    "slug": "vancouver",
    "name": "Vancouver",
    "province": "BC",
    "metaTitle": "7OH in Vancouver | Ships from BC, Research Use Only",
    "metaDescription": "7OH tablets for Vancouver and the Lower Mainland, dispatched from British Columbia by Purolator Express. No customs. Research use only.",
    "h1": "Buy 7OH Tablets in Vancouver",
    "intro": "7OH tablets for Vancouver, Burnaby, Richmond and the rest of the Lower Mainland. They are pressed in British Columbia from third-party lab-tested powder and dispatched from BC, so your parcel stays in the province and never goes through customs.",
    "body": "7OHYEA is based in British Columbia, so Vancouver and Lower Mainland orders ship from within the province. There is no customs, no duty and no border delay. The 7OH powder our tablets are pressed from goes to a third-party lab for purity and alkaloid testing first. Orders are packed and dispatched Monday to Friday, with a 2 PM Pacific cut-off for same-day dispatch. Parcels travel by Purolator Express with tracking, and the shipping cost is calculated at checkout from your postal code and shown before you pay. Everything we sell is for laboratory and analytical use only, to buyers 19 or older. Not in Vancouver? The same dispatch applies to Surrey, Victoria and every other BC address.",
    "faq": [
      {
        "q": "How long does shipping take to Vancouver?",
        "a": "Orders ship from British Columbia by Purolator Express with tracking, usually in 1 to 2 business days. Orders placed before 2 PM PT ship the same day."
      },
      {
        "q": "Is 7OH legal in British Columbia?",
        "a": "As of our last check, yes: 7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act, the federal law that applies in British Columbia as everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources."
      },
      {
        "q": "Do you ship to other BC cities?",
        "a": "Absolutely. We ship to all BC addresses including Victoria, Kelowna, Kamloops, and everywhere in between."
      },
      {
        "q": "How are your tablets different from kratom powder?",
        "a": "Our tablets contain isolated 7-hydroxymitragynine at a precise 30mg strength. No plant matter, no inconsistent potency, just the active compound."
      },
      {
        "q": "Which Lower Mainland cities do you deliver to?",
        "a": "Every address in the Lower Mainland, including Vancouver, Burnaby, Richmond, North Vancouver, Surrey, Coquitlam and the Fraser Valley. Orders ship from British Columbia by Purolator Express, and the delivery cost is calculated at checkout from your postal code."
      },
      {
        "q": "How can I pay for an order to Vancouver?",
        "a": "At checkout you can pay by credit or debit card (Visa, Mastercard, Amex), Interac e-Transfer, or USDC. Card payment is completed securely after you place the order."
      }
    ],
    "nearby": ["surrey", "victoria"]
  },
  {
    "slug": "montreal",
    "name": "Montreal",
    "province": "QC",
    "metaTitle": "Buy 7OH Tablets in Montreal | Ships from BC",
    "metaDescription": "7OH tablets in 15 to 80 mg for Montreal and Laval. Order by 5 PM Eastern on a business day for same-day dispatch from BC. Tracked. Research use only.",
    "h1": "Buy 7OH Tablets in Montreal",
    "intro": "7OH tablets for Montreal, Laval and the South Shore, pressed in British Columbia from third-party lab-tested powder and shipped to your door with tracking. Order by 5 PM Eastern on a business day and it leaves BC the same day.",
    "body": "Montreal orders ship from our facility in British Columbia, so there are no customs forms, no duties and no border holds on the way to the Plateau, NDG, Rosemont, Verdun or the West Island. Laval, Longueuil and Brossard get the same service. We carry 7-hydroxymitragynine tablets in 15, 30, 50 and 80 mg, two combination tablets that pair 7OH with mitragynine pseudoindoxyl, and 81% pure 7OH powder sold by weight. The 7OH powder is sent to a third-party lab for testing before it is pressed into tablets; the pressed tablets are not tested separately. Every tablet is made to our own formulation at a local facility in BC, and nothing is repackaged from an unknown source. We pack and dispatch Monday to Friday. The same-day cut-off is 2 PM Pacific, which is 5 PM in Montreal, so an order placed after work on a weekday usually still goes out that afternoon. Most Quebec orders arrive in 1 to 2 business days by tracked courier. Delivery times are estimates, not a guarantee. The shipping cost is calculated at checkout from your postal code and shown before you pay. Parcels travel in plain, unmarked packaging with nothing on the outside about what is inside. Our website and support are in English; we are glad to help with any question about an order. Everything we sell is for laboratory and research use only, not for human consumption, and is sold to customers 19 or older.",
    "faq": [
      {
        "q": "How fast is shipping to Montreal?",
        "a": "Most Montreal orders arrive in 1 to 2 business days by tracked courier. Orders placed before 5 PM Eastern (2 PM Pacific) on a business day ship the same day. Delivery times are estimates, not a guarantee."
      },
      {
        "q": "Is 7OH legal in Quebec?",
        "a": "7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act as of December 2026, and that federal law applies in Quebec as it does everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources. This is not legal advice."
      },
      {
        "q": "Do you ship to other Quebec cities?",
        "a": "Yes, to every Quebec address, including Quebec City, Laval, Gatineau, Sherbrooke and Trois-Rivières, by tracked courier."
      },
      {
        "q": "What strengths do you carry?",
        "a": "7OH tablets in 15, 30, 50 and 80 mg, two 7OH and mitragynine pseudoindoxyl combination tablets, and 81% pure 7OH powder sold by weight. Each product page lists its pack sizes and prices."
      },
      {
        "q": "Is the packaging discreet?",
        "a": "Yes. Orders ship in plain, unmarked packaging with no product information on the outside."
      }
    ]
  },
  {
    "slug": "calgary",
    "name": "Calgary",
    "province": "AB",
    "metaTitle": "Buy 7OH Tablets in Calgary | Fast Alberta Shipping",
    "metaDescription": "7OH tablets in 15 to 80 mg for Calgary. Order by 3 PM Mountain on a business day for same-day dispatch from BC; most arrive in 1 to 2 business days.",
    "h1": "Buy 7OH Tablets in Calgary",
    "intro": "7OH tablets for Calgary, pressed in British Columbia from third-party lab-tested powder and shipped with tracking from inside Canada. Order by 3 PM Mountain on a business day and it leaves BC the same day.",
    "body": "Calgary is a short hop from our facility in British Columbia, and orders ship domestically, so there are no customs forms, duties or border holds. We deliver across the city, from the Beltline, Kensington and Inglewood to Bridgeland, Mission and the suburbs, and on to Airdrie, Cochrane, Okotoks and Chestermere. Our range covers 7-hydroxymitragynine tablets in 15, 30, 50 and 80 mg, two combination tablets that pair 7OH with mitragynine pseudoindoxyl, MGM-15 tablets and powder, and 81% pure 7OH powder sold by weight. The 7OH powder is third-party lab-tested before it is pressed; the tablets are pressed from it at a local facility in BC, to our own formulation, and are not tested separately. Nothing is repackaged from an unknown source. We pack and ship Monday to Friday. The same-day cut-off is 2 PM Pacific, which is 3 PM in Calgary. Most Calgary orders arrive in 1 to 2 business days by tracked courier; delivery times are estimates, not a guarantee. The shipping cost is calculated at checkout from your postal code and shown before you pay. Parcels travel in plain, unmarked packaging. You can pay by credit or debit card on a secure payment page, by Interac e-Transfer, or in USDC, all in Canadian dollars. Everything we sell is for laboratory and research use only, not for human consumption, and is sold to customers 19 or older.",
    "faq": [
      {
        "q": "How long does delivery take to Calgary?",
        "a": "Most Calgary orders arrive in 1 to 2 business days by tracked courier. Orders placed before 3 PM Mountain (2 PM Pacific) on a business day ship the same day. Delivery times are estimates, not a guarantee."
      },
      {
        "q": "Is 7OH legal in Alberta?",
        "a": "7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act as of December 2026, and that federal law applies in Alberta as it does everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources. This is not legal advice."
      },
      {
        "q": "Do you also ship to Edmonton and the rest of Alberta?",
        "a": "Yes, to every Alberta address, including Edmonton, Red Deer, Lethbridge and Medicine Hat, with the same tracked shipping."
      },
      {
        "q": "What payment methods do you accept?",
        "a": "Credit or debit card (Visa, Mastercard, Amex) on a secure payment page, Interac e-Transfer, and USDC. All prices are in Canadian dollars."
      },
      {
        "q": "What is your return policy?",
        "a": "Unopened items in their original packaging can be returned within 30 days, less shipping. Opened research materials can't be returned. Damaged or incorrect orders are replaced; contact us within 7 days of delivery."
      }
    ]
  },
  {
    "slug": "ottawa",
    "name": "Ottawa",
    "province": "ON",
    "metaTitle": "Buy 7OH Tablets in Ottawa | Fast Delivery",
    "metaDescription": "7OH tablets in 15 to 80 mg for Ottawa and Gatineau. Order by 5 PM Eastern on a business day for same-day dispatch from BC. Tracked. Research use only.",
    "h1": "Buy 7OH Tablets in Ottawa",
    "intro": "7OH tablets for Ottawa, Gatineau and the National Capital Region, pressed in British Columbia from third-party lab-tested powder. Tracked delivery to Kanata, Orléans, Barrhaven and everywhere in between, with same-day dispatch on orders placed by 5 PM Eastern.",
    "body": "Ottawa orders ship domestically from British Columbia, so there are no customs forms, no duties and no border holds between our facility and your door. We deliver across the National Capital Region: Centretown, the Glebe, Westboro, Vanier, Kanata, Nepean, Barrhaven, Orléans and Manotick on the Ontario side, and Gatineau, Aylmer and Hull on the Quebec side. We carry 7-hydroxymitragynine tablets in 15, 30, 50 and 80 mg, two combination tablets that pair 7OH with mitragynine pseudoindoxyl, MGM-15 tablets and powder, mitragynine, and 81% pure 7OH powder sold by weight. The 7OH, MGM-15 and mitragynine powders are third-party lab-tested before they are pressed. The tablets are pressed from them at a local facility in BC, to our own formulation, and are not tested separately; nothing is repackaged from an unknown source. We pack and ship Monday to Friday. The same-day cut-off is 2 PM Pacific, which is 5 PM in Ottawa, so an order placed on a weekday afternoon usually leaves the same day. Most Ottawa and Gatineau orders arrive in 1 to 2 business days by tracked courier; delivery times are estimates, not a guarantee. The shipping cost is calculated at checkout from your postal code and shown before you pay. Every parcel travels in plain, unmarked packaging. If your lab needs larger quantities, our wholesale page covers volume orders. Everything we sell is for laboratory and research use only, not for human consumption, and is sold to customers 19 or older.",
    "faq": [
      {
        "q": "How fast is delivery to Ottawa?",
        "a": "Most Ottawa orders arrive in 1 to 2 business days by tracked courier. Orders placed before 5 PM Eastern (2 PM Pacific) on a business day ship the same day. Delivery times are estimates, not a guarantee."
      },
      {
        "q": "Is 7OH legal in Ontario?",
        "a": "7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act as of December 2026, and that federal law applies in Ontario and Quebec as it does everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources. This is not legal advice."
      },
      {
        "q": "Do you ship to Gatineau too?",
        "a": "Yes. We ship to every Canadian address, including Gatineau, Aylmer, Hull and the rest of the Quebec side of the National Capital Region."
      },
      {
        "q": "Is 7OH the same as kratom?",
        "a": "No. 7-hydroxymitragynine is one alkaloid associated with the kratom plant, supplied here as pressed tablets and as powder of a stated purity. Kratom leaf is a plant material containing many alkaloids in varying amounts."
      },
      {
        "q": "Can a lab order larger quantities?",
        "a": "Yes. Pack sizes go up to large multiples on each product page, and our wholesale page covers volume orders for labs and institutions."
      }
    ]
  },
  {
    "slug": "edmonton",
    "name": "Edmonton",
    "province": "AB",
    "metaTitle": "Buy 7OH Tablets in Edmonton | Ships from BC",
    "metaDescription": "7OH tablets in 15 to 80 mg for Edmonton and St. Albert. Order by 3 PM Mountain on a business day for same-day dispatch from BC. Research use only.",
    "h1": "Buy 7OH Tablets in Edmonton",
    "intro": "7OH tablets for Edmonton, St. Albert, Sherwood Park and Spruce Grove, pressed in British Columbia from third-party lab-tested powder and shipped with tracking from inside Canada.",
    "body": "Edmonton orders ship domestically from our facility in British Columbia, with tracking to your door and no customs, duties or border holds. We deliver across the metro area, from Downtown, Oliver, Strathcona and Whyte Avenue to Mill Woods, Windermere and Clareview, and out to St. Albert, Sherwood Park, Spruce Grove, Leduc and Fort Saskatchewan. Our range covers 7-hydroxymitragynine tablets in 15, 30, 50 and 80 mg, two combination tablets that pair 7OH with mitragynine pseudoindoxyl, MGM-15 tablets and powder, and 81% pure 7OH powder sold by weight. The 7OH powder is sent to a third-party lab for testing before it is pressed. The tablets are pressed from it at a local facility in BC, to our own formulation, and are not tested separately. We pack and ship Monday to Friday. The same-day cut-off is 2 PM Pacific, which is 3 PM in Edmonton. Most Edmonton orders arrive in 1 to 2 business days by tracked courier, and you can follow the parcel from our facility to your door. Delivery times are estimates, not a guarantee, and a cold snap can add a day. The shipping cost is calculated at checkout from your postal code and shown before you pay. Parcels travel in plain, unmarked packaging. For storage, keep tablets and powder sealed, cool, dry and out of direct light; our blog has a full storage guide for labs. Everything we sell is for laboratory and research use only, not for human consumption, and is sold to customers 19 or older.",
    "faq": [
      {
        "q": "What's the delivery time to Edmonton?",
        "a": "Most Edmonton orders arrive in 1 to 2 business days by tracked courier. Orders placed before 3 PM Mountain (2 PM Pacific) on a business day ship the same day. Delivery times are estimates, not a guarantee."
      },
      {
        "q": "Is 7OH legal in Alberta?",
        "a": "7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act as of December 2026, and that federal law applies in Alberta as it does everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources. This is not legal advice."
      },
      {
        "q": "How should tablets be stored?",
        "a": "Sealed, in a cool, dry place away from direct light and heat. Our blog's storage guide covers containers, desiccants and temperature for lab stock."
      },
      {
        "q": "Can I order in bulk?",
        "a": "Yes. Larger pack sizes are listed on each product page, and our wholesale page covers volume orders for labs and institutions."
      },
      {
        "q": "Do you ship to the rest of Alberta?",
        "a": "Yes, to every Alberta address, including Calgary, Red Deer, Grande Prairie and Fort McMurray."
      }
    ]
  },
  {
    "slug": "winnipeg",
    "name": "Winnipeg",
    "province": "MB",
    "metaTitle": "Buy 7OH Tablets in Winnipeg | Ships from BC",
    "metaDescription": "7OH tablets in 15 to 80 mg for Winnipeg and Manitoba. Order by 4 PM Central on a business day for same-day dispatch from BC. Research use only.",
    "h1": "Buy 7OH Tablets in Winnipeg",
    "intro": "7OH tablets for Winnipeg and all of Manitoba, pressed in British Columbia from third-party lab-tested powder and shipped domestically with tracking. Order by 4 PM Central on a business day and it leaves BC the same day.",
    "body": "Winnipeg orders ship from British Columbia within Canada, so there are no customs forms, duties or border holds on the way. We deliver across the city, from the Exchange District, Osborne Village and St. Boniface to Transcona, St. Vital and Charleswood, and across Manitoba to Brandon, Steinbach, Selkirk, Portage la Prairie and Thompson. Our range covers 7-hydroxymitragynine tablets in 15, 30, 50 and 80 mg, two combination tablets that pair 7OH with mitragynine pseudoindoxyl, MGM-15 tablets and powder, and 81% pure 7OH powder sold by weight. The 7OH powder is sent to a third-party lab for testing before it is pressed. The tablets are then pressed from it at a local facility in BC, to our own formulation, and are not tested separately. Nothing is repackaged from an unknown source. We pack and ship Monday to Friday. The same-day cut-off is 2 PM Pacific, which is 4 PM in Winnipeg. Most Winnipeg orders arrive in 1 to 2 business days by tracked courier; northern Manitoba can take longer. Delivery times are estimates, not a guarantee. The shipping cost is calculated at checkout from your postal code and shown before you pay. Every parcel travels in plain, unmarked packaging with no product information on the outside. You can pay by credit or debit card on a secure payment page, by Interac e-Transfer, or in USDC. Everything we sell is for laboratory and research use only, not for human consumption, and is sold to customers 19 or older.",
    "faq": [
      {
        "q": "How long does shipping take to Winnipeg?",
        "a": "Most Winnipeg orders arrive in 1 to 2 business days by tracked courier. Orders placed before 4 PM Central (2 PM Pacific) on a business day ship the same day. Delivery times are estimates, not a guarantee."
      },
      {
        "q": "Is 7OH legal in Manitoba?",
        "a": "7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act as of December 2026, and that federal law applies in Manitoba as it does everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources. This is not legal advice."
      },
      {
        "q": "What is 7OH?",
        "a": "7-hydroxymitragynine (7-OH) is an alkaloid associated with the kratom plant and studied in published laboratory research. We supply it as pressed tablets and as powder for laboratory and research use only, and we make no claims about effects."
      },
      {
        "q": "Is your packaging discreet?",
        "a": "Yes. All orders ship in plain, unmarked packaging with no product information visible on the outside."
      },
      {
        "q": "Do you ship outside Winnipeg?",
        "a": "Yes, to every Manitoba address, including Brandon, Steinbach, Selkirk, Portage la Prairie and Thompson."
      }
    ]
  },
  {
    "slug": "hamilton",
    "name": "Hamilton",
    "province": "ON",
    "metaTitle": "Buy 7OH Tablets in Hamilton | Fast Ontario Shipping",
    "metaDescription": "7OH tablets in 15 to 80 mg for Hamilton and Burlington. Order by 5 PM Eastern on a business day for same-day dispatch from BC. Research use only.",
    "h1": "Buy 7OH Tablets in Hamilton",
    "intro": "7OH tablets for Hamilton, Burlington and the Golden Horseshoe, pressed in British Columbia from third-party lab-tested powder and shipped with tracking from inside Canada. Most orders arrive in 1 to 2 business days.",
    "body": "Hamilton orders ship domestically from our facility in British Columbia, so there are no customs forms, duties or border holds. We deliver across the city and the surrounding area: the Mountain, Westdale, Locke Street, Stoney Creek, Ancaster, Dundas and Waterdown, and on to Burlington, Grimsby and St. Catharines. Our range covers 7-hydroxymitragynine tablets in 15, 30, 50 and 80 mg, two combination tablets that pair 7OH with mitragynine pseudoindoxyl, MGM-15 tablets and powder, and 81% pure 7OH powder sold by weight. The 7OH, MGM-15 and mitragynine powders go to a third-party lab for testing before they are pressed. The tablets are pressed from those powders at a local facility in BC, to our own formulation, and are not tested separately. Nothing is repackaged from an unknown source. We pack and ship Monday to Friday. The same-day cut-off is 2 PM Pacific, which is 5 PM in Hamilton, so a weekday order placed in the afternoon usually goes out the same day. Most Hamilton orders arrive in 1 to 2 business days by tracked courier; delivery times are estimates, not a guarantee. The shipping cost is calculated at checkout from your postal code and shown before you pay. Parcels travel in plain, unmarked packaging. Our reviews page collects every published review from customers across Canada, with our replies. Everything we sell is for laboratory and research use only, not for human consumption, and is sold to customers 19 or older.",
    "faq": [
      {
        "q": "How fast is shipping to Hamilton?",
        "a": "Most Hamilton orders arrive in 1 to 2 business days by tracked courier. Orders placed before 5 PM Eastern (2 PM Pacific) on a business day ship the same day. Delivery times are estimates, not a guarantee."
      },
      {
        "q": "Is 7OH legal in Ontario?",
        "a": "7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act as of December 2026, and that federal law applies in Ontario as it does everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources. This is not legal advice."
      },
      {
        "q": "Do you ship to Burlington and Niagara?",
        "a": "Yes. We ship to every Ontario address, including Burlington, Grimsby, St. Catharines and Niagara Falls, with the same tracked shipping."
      },
      {
        "q": "How do I know what's in the tablets?",
        "a": "The powders we press from are third-party lab-tested before production, and each tablet is pressed to our own formulation at a local facility in BC. The pressed tablets are not tested separately."
      },
      {
        "q": "Is the packaging discreet?",
        "a": "Yes. Every order ships in plain, unmarked packaging with no product information on the outside."
      }
    ]
  },
  {
    "slug": "mississauga",
    "name": "Mississauga",
    "province": "ON",
    "metaTitle": "Buy 7OH Tablets in Mississauga | Fast Shipping",
    "metaDescription": "7OH tablets in 15 to 80 mg for Mississauga, Brampton and Peel. Order by 5 PM Eastern on a business day for same-day dispatch from BC. Research use only.",
    "h1": "Buy 7OH Tablets in Mississauga",
    "intro": "7OH tablets for Mississauga, Brampton and the rest of Peel Region, pressed in British Columbia from third-party lab-tested powder. Same-day dispatch on orders placed by 5 PM Eastern on a business day, tracked to your door.",
    "body": "Mississauga orders ship domestically from British Columbia, with tracking from our facility to your door and no customs, duties or border holds. We deliver across the city, from Port Credit, Erin Mills and Streetsville to Meadowvale, Malton and City Centre, and across Peel Region to Brampton and Caledon, plus Oakville and Milton next door. Our range covers 7-hydroxymitragynine tablets in 15, 30, 50 and 80 mg, two combination tablets that pair 7OH with mitragynine pseudoindoxyl, MGM-15 tablets and powder, and 81% pure 7OH powder sold by weight. The 7OH powder goes to a third-party lab for testing before it is pressed. The tablets are pressed from it at a local facility in BC, to our own formulation, and are not tested separately; nothing is repackaged from an unknown source. We pack and ship Monday to Friday. The same-day cut-off is 2 PM Pacific, which is 5 PM in Mississauga. Most Peel Region orders arrive in 1 to 2 business days by tracked courier; delivery times are estimates, not a guarantee. The shipping cost is calculated at checkout from your postal code and shown before you pay. Every parcel travels in plain, unmarked packaging. Pack sizes run from single units up to large lab quantities, and each product page lists them with prices. Everything we sell is for laboratory and research use only, not for human consumption, and is sold to customers 19 or older.",
    "faq": [
      {
        "q": "How fast do you deliver to Mississauga?",
        "a": "Most Mississauga orders arrive in 1 to 2 business days by tracked courier. Orders placed before 5 PM Eastern (2 PM Pacific) on a business day ship the same day. Delivery times are estimates, not a guarantee."
      },
      {
        "q": "Is 7OH legal in Ontario?",
        "a": "7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act as of December 2026, and that federal law applies in Ontario as it does everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources. This is not legal advice."
      },
      {
        "q": "Do you deliver to Brampton too?",
        "a": "Yes. We ship to every GTA and Peel Region address, including Brampton, Caledon, Oakville and Milton."
      },
      {
        "q": "How many tablets come in an order?",
        "a": "You choose. Each product page offers pack sizes from a single tablet up to large lab quantities, with the price for each."
      },
      {
        "q": "Are these for human consumption?",
        "a": "No. Our products are supplied for laboratory and research use only and are not for human consumption. We make no claims about effects."
      }
    ]
  },
  {
    "slug": "halifax",
    "name": "Halifax",
    "province": "NS",
    "metaTitle": "Buy 7OH Tablets in Halifax | Atlantic Canada",
    "metaDescription": "7OH tablets in 15 to 80 mg for Halifax and Atlantic Canada. Order by 6 PM Atlantic on a business day for same-day dispatch from BC. Research use only.",
    "h1": "Buy 7OH Tablets in Halifax",
    "intro": "7OH tablets for Halifax, Dartmouth and Atlantic Canada, pressed in British Columbia from third-party lab-tested powder and shipped domestically with tracking. Order by 6 PM Atlantic on a business day and it leaves BC the same day.",
    "body": "Halifax orders ship from British Columbia within Canada, so there are no customs forms, duties or border holds between our facility and the Maritimes. We deliver across the Halifax Regional Municipality, from the North End, South End and Spring Garden to Dartmouth, Bedford, Clayton Park and Cole Harbour, and across Nova Scotia, New Brunswick, Prince Edward Island and Newfoundland and Labrador. Our range covers 7-hydroxymitragynine tablets in 15, 30, 50 and 80 mg, two combination tablets that pair 7OH with mitragynine pseudoindoxyl, MGM-15 tablets and powder, and 81% pure 7OH powder sold by weight. The 7OH powder is third-party lab-tested before it is pressed. The tablets are pressed from it at a local facility in BC, to our own formulation, and are not tested separately. We pack and ship Monday to Friday. The same-day cut-off is 2 PM Pacific, which is 6 PM in Halifax, so most weekday orders go out the day they are placed. Most Halifax orders arrive in 1 to 2 business days by tracked courier, with updates along the way; rural Nova Scotia, PEI and Newfoundland can take longer. Delivery times are estimates, not a guarantee. The shipping cost is calculated at checkout from your postal code and shown before you pay. Parcels travel in plain, unmarked packaging. If an order arrives damaged or incorrect, contact us within 7 days and we will replace it. Everything we sell is for laboratory and research use only, not for human consumption, and is sold to customers 19 or older.",
    "faq": [
      {
        "q": "How long does shipping take to Halifax?",
        "a": "Most Halifax orders arrive in 1 to 2 business days by tracked courier. Orders placed before 6 PM Atlantic (2 PM Pacific) on a business day ship the same day. Delivery times are estimates, not a guarantee."
      },
      {
        "q": "Do you ship to other Atlantic provinces?",
        "a": "Yes, to every address in New Brunswick, Prince Edward Island, Nova Scotia, and Newfoundland and Labrador. Rural and island addresses can take longer."
      },
      {
        "q": "Is 7OH legal in Nova Scotia?",
        "a": "7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act as of December 2026, and that federal law applies in Nova Scotia as it does everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources. This is not legal advice."
      },
      {
        "q": "What if my order arrives damaged?",
        "a": "Every shipment is tracked. Damaged or incorrect orders are replaced; contact us within 7 days of delivery with your order number."
      },
      {
        "q": "What strengths do you carry?",
        "a": "7OH tablets in 15, 30, 50 and 80 mg, two 7OH and mitragynine pseudoindoxyl combination tablets, MGM-15, and 81% pure 7OH powder sold by weight."
      }
    ]
  },
  {
    "slug": "london",
    "name": "London, ON",
    "province": "ON",
    "metaTitle": "Buy 7OH Tablets in London, Ontario | Fast Shipping",
    "metaDescription": "7OH tablets in 15 to 80 mg for London, Ontario and Southwestern Ontario. Order by 5 PM Eastern on a business day for same-day dispatch from BC.",
    "h1": "Buy 7OH Tablets in London, Ontario",
    "intro": "7OH tablets for London, Ontario and Southwestern Ontario, pressed in British Columbia from third-party lab-tested powder and shipped with tracking. Serving London, Woodstock, St. Thomas and the communities around them.",
    "body": "London orders ship domestically from our facility in British Columbia, so there are no customs forms, duties or border holds. We deliver across the city, from Downtown, Old North and Wortley Village to Masonville, Byron and the Western and Fanshawe areas, and across Southwestern Ontario to St. Thomas, Woodstock, Strathroy, Sarnia and Windsor. Our range covers 7-hydroxymitragynine tablets in 15, 30, 50 and 80 mg, two combination tablets that pair 7OH with mitragynine pseudoindoxyl, MGM-15 tablets and powder, and 81% pure 7OH powder sold by weight. The 7OH powder goes to a third-party lab for testing before it is pressed. The tablets are pressed from it at a local facility in BC, to our own formulation, and are not tested separately; nothing is repackaged from an unknown source. We pack and ship Monday to Friday. The same-day cut-off is 2 PM Pacific, which is 5 PM in London. Most London orders arrive in 1 to 2 business days by tracked courier; delivery times are estimates, not a guarantee. The shipping cost is calculated at checkout from your postal code and shown before you pay. Parcels travel in plain, unmarked packaging. Everything we sell is for laboratory and research use only, not for human consumption, and is sold to customers 19 or older.",
    "faq": [
      {
        "q": "How fast is shipping to London, ON?",
        "a": "Most London orders arrive in 1 to 2 business days by tracked courier. Orders placed before 5 PM Eastern (2 PM Pacific) on a business day ship the same day. Delivery times are estimates, not a guarantee."
      },
      {
        "q": "Is 7OH legal in Ontario?",
        "a": "7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act as of December 2026, and that federal law applies in Ontario as it does everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources. This is not legal advice."
      },
      {
        "q": "Do you ship to the rest of Southwestern Ontario?",
        "a": "Yes, to every Ontario address, including St. Thomas, Woodstock, Strathroy, Sarnia, Chatham and Windsor."
      },
      {
        "q": "How is this different from a head shop product?",
        "a": "The powders our tablets are pressed from are third-party lab-tested before production, and the tablets are made to our own formulation at a local facility in BC. Nothing is repackaged from an unknown source."
      },
      {
        "q": "Is the packaging discreet?",
        "a": "Yes. Orders ship in plain, unmarked packaging with no product information on the outside."
      }
    ]
  },
  {
    "slug": "victoria",
    "name": "Victoria",
    "province": "BC",
    "metaTitle": "Buy 7OH Tablets in Victoria, BC | Island Delivery",
    "metaDescription": "7OH tablets in 15 to 80 mg for Victoria and Vancouver Island, shipped from inside BC. Order by 2 PM on a business day for same-day dispatch. Research use only.",
    "h1": "Buy 7OH Tablets in Victoria",
    "intro": "7OH tablets for Victoria and Vancouver Island, pressed in British Columbia from third-party lab-tested powder. Shipped within BC with tracking, and same-day dispatch on orders placed by 2 PM on a business day.",
    "body": "Victoria orders never leave the province: they ship from our facility in British Columbia to the island with tracking, and no customs, duties or border holds. We deliver across Greater Victoria, from Downtown, James Bay, Fernwood and Oak Bay to Saanich, Esquimalt, Langford, Colwood and Sidney, and up-island to Duncan, Nanaimo, Courtenay, Comox, Campbell River and Tofino. Our range covers 7-hydroxymitragynine tablets in 15, 30, 50 and 80 mg, two combination tablets that pair 7OH with mitragynine pseudoindoxyl, MGM-15 tablets and powder, and 81% pure 7OH powder sold by weight. The 7OH powder goes to a third-party lab for testing before it is pressed. The tablets are pressed from it at a local facility in BC, to our own formulation, and are not tested separately; nothing is repackaged from an unknown source. We pack and ship Monday to Friday, and the same-day cut-off is 2 PM, the same clock you are on. Most Victoria orders arrive in 1 to 2 business days by tracked courier; north-island and west-coast addresses can take longer, and ferry schedules can add time. Delivery times are estimates, not a guarantee. The shipping cost is calculated at checkout from your postal code and shown before you pay. Parcels travel in plain, unmarked packaging. Unopened items in their original packaging can be returned within 30 days, less shipping. Everything we sell is for laboratory and research use only, not for human consumption, and is sold to customers 19 or older.",
    "faq": [
      {
        "q": "Does shipping to Victoria take longer because of the island?",
        "a": "Sometimes, a little. Most Victoria orders arrive in 1 to 2 business days by tracked courier; north-island and west-coast addresses can take longer. Delivery times are estimates, not a guarantee."
      },
      {
        "q": "Is 7OH legal in BC?",
        "a": "7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act as of December 2026, and that federal law applies in BC as it does everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources. This is not legal advice."
      },
      {
        "q": "Do you ship to other island communities?",
        "a": "Yes, to every Vancouver Island address, including Nanaimo, Courtenay, Comox, Campbell River and Tofino, and to the Gulf Islands."
      },
      {
        "q": "What's your return policy?",
        "a": "Unopened items in their original packaging can be returned within 30 days, less shipping. Opened research materials can't be returned. Damaged or incorrect orders are replaced; contact us within 7 days of delivery."
      },
      {
        "q": "When is the same-day cut-off?",
        "a": "2 PM Pacific on business days, Monday to Friday. Orders placed after that ship the next business day."
      }
    ]
  },
  {
    "slug": "kitchener-waterloo",
    "name": "Kitchener-Waterloo",
    "province": "ON",
    "metaTitle": "Buy 7OH in Kitchener-Waterloo | Fast Delivery",
    "metaDescription": "7OH tablets in 15 to 80 mg for Kitchener, Waterloo, Cambridge and Guelph. Order by 5 PM Eastern on a business day for same-day dispatch from BC.",
    "h1": "Buy 7OH Tablets in Kitchener-Waterloo",
    "intro": "7OH tablets for Kitchener, Waterloo, Cambridge and Guelph, pressed in British Columbia from third-party lab-tested powder and shipped with tracking. Same-day dispatch on orders placed by 5 PM Eastern on a business day.",
    "body": "Kitchener-Waterloo orders ship domestically from our facility in British Columbia, with tracking to your door and no customs, duties or border holds. We deliver across the Region of Waterloo, from Uptown Waterloo, Downtown Kitchener and the university district to Cambridge, Elmira and New Hamburg, and on to Guelph, Stratford and Woodstock. Our range covers 7-hydroxymitragynine tablets in 15, 30, 50 and 80 mg, two combination tablets that pair 7OH with mitragynine pseudoindoxyl, MGM-15 tablets and powder, and 81% pure 7OH powder sold by weight for labs that prepare their own standards. The 7OH, MGM-15 and mitragynine powders go to a third-party lab for testing before anything is pressed. The tablets are pressed from those powders at a local facility in BC, to our own formulation, and are not tested separately. Nothing is repackaged from an unknown source. We pack and ship Monday to Friday. The same-day cut-off is 2 PM Pacific, which is 5 PM in Kitchener-Waterloo. Most orders to the region arrive in 1 to 2 business days by tracked courier; delivery times are estimates, not a guarantee. The shipping cost is calculated at checkout from your postal code and shown before you pay. Parcels travel in plain, unmarked packaging. We don't give dosing advice: quantities depend on your analytical method and your institution's protocol. Everything we sell is for laboratory and research use only, not for human consumption, and is sold to customers 19 or older.",
    "faq": [
      {
        "q": "How fast do you ship to Kitchener-Waterloo?",
        "a": "Most KW orders arrive in 1 to 2 business days by tracked courier. Orders placed before 5 PM Eastern (2 PM Pacific) on a business day ship the same day. Delivery times are estimates, not a guarantee."
      },
      {
        "q": "Is 7OH legal in Ontario?",
        "a": "7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act as of December 2026, and that federal law applies in Ontario as it does everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources. This is not legal advice."
      },
      {
        "q": "Do you ship to Cambridge and Guelph?",
        "a": "Yes, across the whole Region of Waterloo and to Guelph, Stratford, Woodstock and the surrounding communities."
      },
      {
        "q": "What's in your tablets?",
        "a": "7-hydroxymitragynine at the strength on the label (15, 30, 50 or 80 mg), pressed with the binders needed to hold a tablet together, to our own formulation at a local facility in BC."
      },
      {
        "q": "Do you give dosing advice?",
        "a": "No. Our products are for laboratory and research use only. Quantities depend on your analytical method and your institution's protocol."
      }
    ]
  },
  {
    "slug": "quebec-city",
    "name": "Quebec City",
    "province": "QC",
    "metaTitle": "Buy 7OH Tablets in Quebec City | Ships from BC",
    "metaDescription": "7OH tablets in 15 to 80 mg for Quebec City and Lévis. Order by 5 PM Eastern on a business day for same-day dispatch from BC. Research use only.",
    "h1": "Buy 7OH Tablets in Quebec City",
    "intro": "7OH tablets for Quebec City, Lévis and the Capitale-Nationale, pressed in British Columbia from third-party lab-tested powder. Tracked delivery from inside Canada, with same-day dispatch on orders placed by 5 PM Eastern on a business day.",
    "body": "Quebec City orders ship domestically from British Columbia, with tracking from our facility to your door and no customs, duties or border holds. We deliver across the capital region: Sainte-Foy, Sillery, Beauport, Charlesbourg, Limoilou, Lévis and the rest of the Capitale-Nationale and Chaudière-Appalaches. Our range covers 7-hydroxymitragynine tablets in 15, 30, 50 and 80 mg, combination tablets that pair 7OH with mitragynine pseudoindoxyl, MGM-15 tablets and powder, and 81% pure 7OH powder sold by weight. The 7OH, MGM-15 and mitragynine powders go to a third-party lab for testing before anything is pressed. The tablets are pressed from those powders at a local facility in BC, to our own formulation, and are not tested separately. We pack and ship Monday to Friday. The same-day cut-off is 2 PM Pacific, which is 5 PM in Quebec City. Most orders to the region arrive in 1 to 2 business days; delivery times are estimates, not a guarantee, and winter weather can add a day. Shipping is calculated at checkout from your postal code before you pay, and every parcel travels in plain, unmarked packaging. You can pay by credit or debit card on a secure payment page, by Interac e-Transfer, or in USDC. Our website and support are in English, and we are happy to help with any order question. Everything here is sold for laboratory and research use only, not for human consumption, to customers 19 or older.",
    "faq": [
      {
        "q": "How fast is shipping to Quebec City?",
        "a": "Most Quebec City orders arrive in 1 to 2 business days by tracked courier. Orders placed before 5 PM Eastern on a business day ship the same day. Delivery times are estimates, not a guarantee."
      },
      {
        "q": "Is 7OH legal in Quebec?",
        "a": "7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act as of December 2026, and that federal law applies in Quebec as it does everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources. This is not legal advice."
      },
      {
        "q": "Do you deliver to Lévis and the South Shore?",
        "a": "Yes. We ship to every Quebec address, including Lévis, Saint-Augustin-de-Desmaures, L'Ancienne-Lorette and the surrounding communities."
      },
      {
        "q": "Do you have French customer support?",
        "a": "Our support is in English. Product pages, pack sizes and checkout are laid out clearly, and we are glad to answer any question about an order."
      },
      {
        "q": "Are the tablets lab-tested?",
        "a": "The powders are. The 7OH, MGM-15 and mitragynine powders go to a third-party lab before they are pressed; the pressed tablets are not tested separately."
      }
    ]
  },
  {
    "slug": "surrey",
    "name": "Surrey",
    "province": "BC",
    "metaTitle": "Buy 7OH Tablets in Surrey, BC | Fast Delivery",
    "metaDescription": "7OH tablets in 15 to 80 mg for Surrey, Langley and the Fraser Valley, shipped from inside BC. Order by 2 PM on a business day for same-day dispatch.",
    "h1": "Buy 7OH Tablets in Surrey",
    "intro": "7OH tablets for Surrey, Langley, Abbotsford and the Fraser Valley, pressed in British Columbia from third-party lab-tested powder and shipped within BC with tracking. Order by 2 PM on a business day and it ships the same day.",
    "body": "Surrey orders never leave the province: they ship from our facility in British Columbia with tracking, and no customs, duties or border holds. We deliver across all six Surrey town centres, Whalley, Guildford, Fleetwood, Newton, Cloverdale and South Surrey, and through the Fraser Valley to White Rock, Delta, Langley, Abbotsford, Mission, Maple Ridge and Chilliwack. Our range covers 7-hydroxymitragynine tablets in 15, 30, 50 and 80 mg, two combination tablets that pair 7OH with mitragynine pseudoindoxyl, MGM-15 tablets and powder, and 81% pure 7OH powder sold by weight. The 7OH powder is sent to a third-party lab for testing before it is pressed. The tablets are pressed from it at a local facility in BC, to our own formulation, and are not tested separately; nothing is repackaged from an unknown source. We pack and ship Monday to Friday, and the same-day cut-off is 2 PM, on your own clock. Most Surrey and Fraser Valley orders arrive in 1 to 2 business days by tracked courier; delivery times are estimates, not a guarantee. The shipping cost is calculated at checkout from your postal code and shown before you pay. Every parcel travels in plain, unmarked packaging. Labs that need larger quantities can use our wholesale page for volume orders. Everything we sell is for laboratory and research use only, not for human consumption, and is sold to customers 19 or older.",
    "faq": [
      {
        "q": "How fast is delivery to Surrey?",
        "a": "Most Surrey orders arrive in 1 to 2 business days by tracked courier. Orders placed before 2 PM Pacific on a business day ship the same day. Delivery times are estimates, not a guarantee."
      },
      {
        "q": "Is 7OH legal in BC?",
        "a": "7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act as of December 2026, and that federal law applies in BC as it does everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources. This is not legal advice."
      },
      {
        "q": "Do you deliver to Langley and Abbotsford?",
        "a": "Yes, to every Fraser Valley and Lower Mainland address, including White Rock, Delta, Langley, Abbotsford, Mission and Chilliwack."
      },
      {
        "q": "Is 7OH the same as kratom extract?",
        "a": "No. 7-hydroxymitragynine is one alkaloid associated with kratom. A kratom extract contains many alkaloids in varying amounts; our tablets are pressed to a stated strength of 7OH."
      },
      {
        "q": "Do you offer bulk orders for the Fraser Valley?",
        "a": "Yes. Larger pack sizes are on each product page, and our wholesale page covers volume orders for labs and institutions."
      }
    ]
  }
];

export const CITY_SLUGS = CITIES.map(c => c.slug);
export function getCity(slug: string): CityContent | undefined {
  return CITIES.find(c => c.slug === slug);
}
