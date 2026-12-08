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
    "metaTitle": "Buy 7OH Tablets in Toronto | Fast Canadian Shipping",
    "metaDescription": "Order premium 7OH tablets with fast delivery to Toronto. Canadian-owned, tested material. Same-day processing for GTA orders. Shop today.",
    "h1": "Buy 7OH Tablets in Toronto",
    "intro": "Toronto's largest selection of 7OH tablets pressed from tested powders, shipped directly to your door. Whether you're in the downtown core, North York, Scarborough, or Etobicoke, we deliver premium 7-hydroxymitragynine tablets with same-day processing on orders placed before 2 PM PT.",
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
        "a": "7OH (7-hydroxymitragynine) is the primary active alkaloid in kratom, isolated and concentrated into precise tablet form for consistent strength from tablet to tablet."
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
    "metaTitle": "Buy 7OH Tablets in Vancouver | Tested Material, Canadian-Owned",
    "metaDescription": "Premium 7OH tablets shipped fast to Vancouver & the Lower Mainland. Tested material, no customs. Order from Canada's trusted 7OH source.",
    "h1": "Buy 7OH Tablets in Vancouver",
    "intro": "Vancouver's go-to source for premium 7OH tablets. We ship directly across the Lower Mainland, from downtown Vancouver to Burnaby, Richmond, and beyond. No customs, no delays, just pure 7-hydroxymitragynine, pressed from tested material delivered to your door.",
    "body": "7OHYea serves hundreds of customers across British Columbia, with Vancouver being our largest West Coast market. Our tablets are manufactured and shipped within Canada, eliminating the border headaches that plague international kratom vendors. Every tablet is pressed from third-party tested powder. Our 30mg tablets are the gold standard for consistent 7OH strength, and a cleaner reference material than raw kratom powder. Vancouver orders ship with full tracking and typically arrive within 2-3 business days. We know BC customers value transparency, which is why the 7OH powder our tablets are pressed from goes to a third-party lab for testing first. Shipping is calculated at checkout across all of BC. We ship Monday to Friday, and our Canadian support team is available to answer any questions about products or your order status. Orders are packed and dispatched from British Columbia Monday to Friday, with a 2 PM Pacific cut-off for same-day dispatch. Parcels travel by Purolator Express with tracking, and the shipping cost is calculated at checkout from your postal code and shown before you pay.",
    "faq": [
      {
        "q": "How long does shipping take to Vancouver?",
        "a": "Vancouver and Lower Mainland orders typically arrive in 2-3 business days with full tracking."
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
    "metaTitle": "Buy 7OH Tablets in Montreal | Livraison Rapide au Canada",
    "metaDescription": "Order premium 7OH tablets in Montreal. Canadian-owned, tested material, fast domestic shipping. No customs delays. Shop",
    "h1": "Buy 7OH Tablets in Montreal",
    "intro": "Montreal's trusted source for premium 7OH tablets. Fast domestic shipping across Quebec with no customs, no duties, and no delays. Whether you're in the Plateau, NDG, Laval, or the South Shore, we deliver 7-hydroxymitragynine pressed from tested material right to you.",
    "body": "7OHYea proudly serves the Montreal market with the same premium tablets, pressed from third-party tested powders, trusted by customers across Canada. Our products ship from within the country, so there's zero risk of customs seizure or international shipping complications. Each 30mg tablet is pressed to a precise strength and third-party verified. No fillers, no mystery ingredients. Quebec orders typically arrive within 2-3 business days with full tracking. We ship Monday to Friday anywhere in Quebec. Our website and customer support are available in English. For our francophone customers: all product and handling information is clearly presented, and we're happy to help with any questions about your order.",
    "faq": [
      {
        "q": "How fast is shipping to Montreal?",
        "a": "Montreal orders typically arrive in 2-3 business days via tracked shipping."
      },
      {
        "q": "Is 7OH legal in Quebec?",
        "a": "As of our last check, yes: 7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act, the federal law that applies in Quebec as everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources."
      },
      {
        "q": "Do you ship to other Quebec cities?",
        "a": "Yes, we ship to all Quebec addresses including Quebec City, Laval, Gatineau, Sherbrooke, and Trois-Rivières."
      },
      {
        "q": "What strength are your tablets?",
        "a": "Each tablet is formulated to 30mg of 7-hydroxymitragynine, pressed from powder that is third-party tested for alkaloid content before production."
      }
    ]
  },
  {
    "slug": "calgary",
    "name": "Calgary",
    "province": "AB",
    "metaTitle": "Buy 7OH Tablets in Calgary | Fast Alberta Shipping",
    "metaDescription": "Premium 7OH tablets delivered fast to Calgary. Canadian-owned, tested material, no customs. Alberta's trusted 7-hydroxymitragynine source.",
    "h1": "Buy 7OH Tablets in Calgary",
    "intro": "Calgary's source for premium 7OH tablets. Pressed from tested powders, precisely formulated, and shipped fast from within Canada. Whether you're in the Beltline, Kensington, or anywhere across Calgary, get 7-hydroxymitragynine delivered without the hassle of international orders.",
    "body": "Albertans know the frustration of ordering from international sources: customs holds, long waits, uncertain quality. 7OHYea eliminates all of that. We're Canadian-owned, ship domestically, and have the powders we press from tested through independent labs. Our 30mg 7OH tablets deliver consistent, reliable results. Each tablet is pressed to a precise strength so you never have to guess potency like you would with raw kratom powder or unverified imports. Calgary orders ship with full tracking and typically arrive within 2-4 business days. We process orders Monday to Friday, and orders placed before 2 PM PT go out the same day. Join hundreds of Alberta customers who've made the switch to 7OH pressed from tested material. Shipping is calculated at checkout, and our Canadian support team is always available to help.",
    "faq": [
      {
        "q": "How long does delivery take to Calgary?",
        "a": "Calgary orders typically arrive within 2-4 business days via tracked domestic shipping."
      },
      {
        "q": "Is 7OH legal in Alberta?",
        "a": "As of our last check, yes: 7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act, the federal law that applies in Alberta as everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources."
      },
      {
        "q": "Do you also ship to Edmonton?",
        "a": "Yes! We ship to all Alberta addresses. Edmonton customers can expect similar delivery times."
      },
      {
        "q": "What payment methods do you accept?",
        "a": "We accept e-transfer and major payment methods. All transactions are in Canadian dollars."
      }
    ]
  },
  {
    "slug": "ottawa",
    "name": "Ottawa",
    "province": "ON",
    "metaTitle": "Buy 7OH Tablets in Ottawa | Canadian Source, Fast Delivery",
    "metaDescription": "Premium 7OH tablets shipped fast to Ottawa & Gatineau. Tested material, precise 30mg formulation. Canada's trusted 7-hydroxymitragynine source.",
    "h1": "Buy 7OH Tablets in Ottawa",
    "intro": "Premium 7OH tablets for Ottawa and the National Capital Region. Fast tracked shipping to Ottawa, Gatineau, Kanata, Orléans, and Barrhaven. Canadian-owned, pressed from third-party tested powders.",
    "body": "Living in the capital doesn't mean you need to order from overseas. 7OHYea ships premium 7-hydroxymitragynine tablets from within Canada, so you get fast delivery without customs complications. Our 30mg tablets are the result of rigorous quality control. Independent lab testing on the powder we press from confirms its purity and potency. We're not just another vendor making claims without evidence. Ottawa and Gatineau customers typically receive orders within 1-2 business days, making us one of the fastest domestic options for lab-grade 7OH in the NCR. Whether you're in Centretown, the Glebe, or out in Kanata, expect tracked shipping, discrete packaging, and responsive Canadian customer support.",
    "faq": [
      {
        "q": "How fast is delivery to Ottawa?",
        "a": "Ottawa orders typically arrive in 1-2 business days. We're one of the fastest options for the NCR."
      },
      {
        "q": "Do you ship to Gatineau too?",
        "a": "Yes, we ship to all Canadian addresses including Gatineau and the entire Quebec side of the NCR."
      },
      {
        "q": "Is this the same as kratom?",
        "a": "7OH is the isolated active alkaloid from kratom, delivered in a precise tablet form. More consistent than raw plant material."
      }
    ]
  },
  {
    "slug": "edmonton",
    "name": "Edmonton",
    "province": "AB",
    "metaTitle": "7OH Tablets Edmonton | Tested Material, Ships Fast",
    "metaDescription": "Order premium 7OH tablets in Edmonton. Pure 7-hydroxymitragynine, pressed from tested material, domestic shipping. Alberta's trusted source.",
    "h1": "Buy 7OH Tablets in Edmonton",
    "intro": "Edmonton's reliable source for 7OH tablets pressed from tested powders. Shipped from within Canada, no customs hassles. Get premium 7-hydroxymitragynine delivered across Edmonton, St. Albert, Sherwood Park, and Spruce Grove.",
    "body": "7OHYea has become Edmonton's preferred 7OH supplier because we do things right: independent lab testing, precise strengths, and fast Canadian shipping. No importing from sketchy overseas sources. Our 30mg tablets are pressed to our own formulation and specifications at a facility in British Columbia. You deserve to know what's in the material. Edmonton customers receive orders within 2-4 business days. All shipments include tracking so you can follow your package from our facility to your front door. We serve the entire Edmonton metro area and greater Alberta. Shipping is calculated at checkout, and we're always available if you have questions about products or orders.",
    "faq": [
      {
        "q": "What's the delivery time to Edmonton?",
        "a": "Edmonton orders typically arrive within 2-4 business days with full tracking."
      },
      {
        "q": "Is 7OH legal in Edmonton?",
        "a": "As of our last check, yes: 7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act, the federal law that applies in Edmonton as everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources."
      },
      {
        "q": "How should I store my tablets?",
        "a": "Store in a cool, dry place away from direct sunlight. Our tablets have a long shelf life when stored properly."
      },
      {
        "q": "Can I order in bulk?",
        "a": "Yes, we offer bulk pricing. Contact us directly for orders above our standard quantities."
      }
    ]
  },
  {
    "slug": "winnipeg",
    "name": "Winnipeg",
    "province": "MB",
    "metaTitle": "Buy 7OH Tablets in Winnipeg | Canadian-Owned, Tested Material",
    "metaDescription": "Premium 7OH tablets shipped to Winnipeg. Domestic Canadian shipping, tested material, 30mg precise formulation. Order from .",
    "h1": "Buy 7OH Tablets in Winnipeg",
    "intro": "Winnipeg's source for pure, 7OH tablets pressed from tested powders. Shipped domestically across Manitoba with full tracking. No international shipping risks, no customs, just premium 7-hydroxymitragynine from a trusted Canadian source.",
    "body": "Manitoba customers shouldn't have to gamble on international vendors. 7OHYea ships from within Canada, guaranteeing your package arrives safely and on time. No border seizures, no uncertain quality. The powder our tablets are pressed from is tested by independent Canadian labs before production. Every 30mg tablet is formulated from material verified for purity and potency. We believe in radical transparency about what's in our products. Winnipeg orders ship with tracked domestic service and typically arrive within 2-3 business days. Located in the center of the country, Manitoba gets reliable delivery times year-round. We serve all of Manitoba: Winnipeg, Brandon, Steinbach, Thompson, and everywhere in between. Shipping is calculated at checkout.",
    "faq": [
      {
        "q": "How long does shipping take to Winnipeg?",
        "a": "Winnipeg orders typically arrive in 2-3 business days with full tracking."
      },
      {
        "q": "Is 7OH legal in Manitoba?",
        "a": "As of our last check, yes: 7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act, the federal law that applies in Manitoba as everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources."
      },
      {
        "q": "What is 7OH used for?",
        "a": "7-hydroxymitragynine is a naturally occurring alkaloid. Customers use it as an alternative to traditional kratom products for its potency and consistency."
      },
      {
        "q": "Is your packaging discreet?",
        "a": "Yes. All orders ship in plain, unmarked packaging with no product information visible on the exterior."
      }
    ]
  },
  {
    "slug": "hamilton",
    "name": "Hamilton",
    "province": "ON",
    "metaTitle": "Buy 7OH Tablets in Hamilton | Next-Day Ontario Shipping",
    "metaDescription": "7OH tablets delivered fast to Hamilton, ON. Canadian-owned, tested material, precise 30mg strength. Order today from .",
    "h1": "Buy 7OH Tablets in Hamilton",
    "intro": "Hamilton's fastest route to premium 7OH tablets. As part of the Greater Hamilton Area, you benefit from lightning-fast Ontario shipping, often arriving next business day. Pressed from tested powders, precisely formulated, Canadian-owned.",
    "body": "Hamilton sits in the sweet spot for our shipping network. Orders placed before 2 PM PT frequently arrive the next business day. No other 7OH source can match that speed with our quality standards. Every tablet is formulated to 30mg of 7-hydroxymitragynine. The powder it is pressed from is independently tested for purity, potency and contaminants so you can focus on your work rather than worrying about product quality. We serve all of Hamilton and the surrounding area: the Mountain, Dundas, Ancaster, Stoney Creek, Burlington. Same fast shipping, same premium product. 7OHYea is building a reputation across Ontario for reliability and transparency. Join the growing Hamilton customer base who trust us for their 7OH supply.",
    "faq": [
      {
        "q": "How fast is shipping to Hamilton?",
        "a": "Hamilton often receives next-day delivery. Most orders arrive within 1-2 business days."
      },
      {
        "q": "Is this legal in Ontario?",
        "a": "As of our last check, yes: 7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act, the federal law that applies in Ontario as everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources."
      },
      {
        "q": "Do you ship to Burlington and surrounding areas?",
        "a": "Yes, we ship to all Ontario addresses with the same fast delivery times."
      },
      {
        "q": "How do I know your product is legit?",
        "a": "The powders we press from are third-party tested for potency, purity and heavy metals. The pressed tablets are not separately tested."
      }
    ]
  },
  {
    "slug": "mississauga",
    "name": "Mississauga",
    "province": "ON",
    "metaTitle": "Buy 7OH Tablets in Mississauga | Same-Day Processing",
    "metaDescription": "Premium 7OH tablets delivered to Mississauga & the GTA. Tested material, 30mg precise formulation, Canadian-owned. Fast tracked shipping.",
    "h1": "Buy 7OH Tablets in Mississauga",
    "intro": "Mississauga and the GTA's trusted source for premium 7OH tablets. Same-day order processing, fast tracked delivery, and tested input material. Whether you're in Port Credit, Erin Mills, or Streetsville, we deliver.",
    "body": "As part of the Greater Toronto Area, Mississauga customers enjoy some of our fastest shipping times. Orders placed before 2 PM PT ship the same day, with most Mississauga deliveries arriving next business day. 7OHYea's 30mg tablets are the standard Mississauga customers have come to rely on. Consistent strength means consistent results, backed by independent lab verification on every single batch we sell. We serve the entire Peel Region: Mississauga, Brampton, Caledon. Same premium product, same fast shipping, same Canadian customer support. Stop wondering about product quality from unknown international vendors. Our reviews are real, and our repeat customer rate speaks for itself.",
    "faq": [
      {
        "q": "How fast do you deliver to Mississauga?",
        "a": "Most Mississauga orders arrive next business day. Same-day processing on orders before 2 PM PT."
      },
      {
        "q": "Do you deliver to Brampton too?",
        "a": "Yes, we ship to all GTA and Peel Region addresses with equally fast delivery."
      },
      {
        "q": "How many tablets come in an order?",
        "a": "We offer multiple pack sizes. Check our shop page for current options and pricing."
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
    "metaTitle": "Buy 7OH Tablets in Halifax | Atlantic Canada's 7OH Source",
    "metaDescription": "Premium 7OH tablets shipped to Halifax & Atlantic Canada. Tested material, domestic shipping, no customs. Order from .",
    "h1": "Buy 7OH Tablets in Halifax",
    "intro": "Halifax and Atlantic Canada's trusted 7OH source. Premium tablets, pressed from tested powders, shipped domestically with full tracking. No customs risk, no international headaches, just pure 7-hydroxymitragynine delivered to the Maritimes.",
    "body": "Atlantic Canadians have historically been underserved by online vendors. 7OHYea changes that with reliable domestic shipping to Halifax, Dartmouth, and across Nova Scotia. Our 30mg tablets are the same product trusted by customers from coast to coast, pressed from third-party tested powder. Independent testing of that material ensures every tablet meets our standards for purity and potency. Halifax orders ship with full tracking and typically arrive within 3-4 business days. We ship Monday to Friday and provide updates at every shipping milestone. Shipping is calculated at checkout, including to all Maritime provinces. We also serve New Brunswick, PEI, and Newfoundland with the same quality and care.",
    "faq": [
      {
        "q": "How long does shipping take to Halifax?",
        "a": "Halifax orders typically arrive in 3-4 business days via tracked domestic shipping."
      },
      {
        "q": "Do you ship to other Maritime provinces?",
        "a": "Yes! We ship to all of New Brunswick, PEI, Nova Scotia, and Newfoundland & Labrador."
      },
      {
        "q": "Is 7OH legal in Nova Scotia?",
        "a": "As of our last check, yes: 7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act, the federal law that applies in Nova Scotia as everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources."
      },
      {
        "q": "What if my package is lost?",
        "a": "All shipments are tracked. If a package is confirmed lost, we reship at no cost."
      }
    ]
  },
  {
    "slug": "london",
    "name": "London, ON",
    "province": "ON",
    "metaTitle": "Buy 7OH Tablets in London, Ontario | Fast Shipping",
    "metaDescription": "Premium 7OH tablets shipped fast to London, ON. Canadian-owned, tested material. 1-2 day Ontario delivery. Shop",
    "h1": "Buy 7OH Tablets in London, Ontario",
    "intro": "London, Ontario's trusted source for premium 7OH tablets. Fast Ontario shipping, tested input material, and consistent 30mg formulation. Serving London, Woodstock, St. Thomas, and all of Southwestern Ontario.",
    "body": "Southwestern Ontario doesn't get left behind with 7OHYea. London customers enjoy the same fast Ontario shipping as the GTA, with most orders arriving in 1-2 business days. Our 30mg tablets are pressed from third-party lab tested powder. Whether you're a student at Western, a working professional, or anyone looking for reliable 7OH, we deliver quality you can trust. All orders ship tracked, with same-day processing on orders placed before 2 PM PT. Shipping across Ontario is calculated at checkout. We serve the entire London CMA and surrounding communities. Same product that's trusted across Canada, same Canadian customer support, delivered right to your Southwestern Ontario address.",
    "faq": [
      {
        "q": "How fast is shipping to London, ON?",
        "a": "London orders typically arrive in 1-2 business days via tracked Ontario shipping."
      },
      {
        "q": "Is 7OH legal in Ontario?",
        "a": "As of our last check, yes: 7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act, the federal law that applies in Ontario as everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources."
      },
      {
        "q": "Do you offer student discounts?",
        "a": "We offer competitive pricing. Shipping is calculated from your address at checkout and shown before you pay. Check our site for current promotions."
      },
      {
        "q": "How is this different from what I'd find at a head shop?",
        "a": "The material our tablets are pressed from is independently lab-tested. Tablets are made to our own formulation and specifications at a facility in BC, and nothing is repackaged from an unknown source."
      }
    ]
  },
  {
    "slug": "victoria",
    "name": "Victoria",
    "province": "BC",
    "metaTitle": "Buy 7OH Tablets in Victoria, BC | Island Delivery",
    "metaDescription": "Premium 7OH tablets shipped to Victoria & Vancouver Island. Canadian source, tested material. No customs, fast domestic delivery.",
    "h1": "Buy 7OH Tablets in Victoria",
    "intro": "Victoria and Vancouver Island's source for premium 7OH tablets. Pressed from tested powders, shipped domestically, delivered to your door. No ferry-related delays with our reliable BC shipping network.",
    "body": "Island living shouldn't mean limited access to quality products. 7OHYea ships to Victoria and all of Vancouver Island with tracked domestic delivery, typically arriving within 3-4 business days. Victoria has one of BC's most quality-conscious communities, and our customers appreciate our commitment to transparency. The powders we press from are third-party lab-tested, and every tablet is formulated to 30mg of 7-hydroxymitragynine. We serve Victoria, Courtenay, Duncan, and everywhere on the island. Canadian-owned, Canadian-shipped, with support that actually understands your needs. Shipping is calculated at checkout to all BC addresses, including island destinations.",
    "faq": [
      {
        "q": "Does shipping to Victoria take longer because of the island?",
        "a": "Slightly. Victoria orders typically arrive in 3-4 business days, but all shipments are tracked."
      },
      {
        "q": "Is 7OH legal in BC?",
        "a": "As of our last check, yes: 7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act, the federal law that applies in BC as everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources."
      },
      {
        "q": "Do you ship to other island communities?",
        "a": "Yes, we deliver to all Vancouver Island addresses including Courtenay, Comox, and Tofino."
      },
      {
        "q": "What's your return policy?",
        "a": "Unopened products can be returned within 30 days for a full refund. Contact our support team to initiate."
      }
    ]
  },
  {
    "slug": "kitchener-waterloo",
    "name": "Kitchener-Waterloo",
    "province": "ON",
    "metaTitle": "Buy 7OH Tablets in Kitchener-Waterloo | Fast Ontario Delivery",
    "metaDescription": "7OH tablets shipped fast to Kitchener, Waterloo & Cambridge. Pressed from tested powders, precise formulation, Canadian-owned. Shop today.",
    "h1": "Buy 7OH Tablets in Kitchener-Waterloo",
    "intro": "Kitchener-Waterloo's source for premium 7OH tablets. Fast Ontario shipping to KW, Cambridge, Guelph, and the entire tri-cities region. Tested material, precise formulation, Canadian support.",
    "body": "The KW region is one of our fastest-growing markets in Ontario, and it's not hard to see why. Fast domestic shipping (1-2 days), tablets pressed from third-party tested powders, and a Canadian company that actually answers questions. Our 30mg 7OH tablets are manufactured to consistent standards. The powder they are pressed from is third-party tested before production. Whether you're in Uptown Waterloo, Downtown Kitchener, or out in Cambridge, you're getting the same premium product trusted across Canada. We serve the entire Region of Waterloo and beyond: Kitchener, Waterloo, Cambridge, Guelph, Stratford. All with tracked shipping and rates calculated at checkout. Tech-savvy KW customers appreciate our straightforward approach: no hype, just tested material and consistent products.",
    "faq": [
      {
        "q": "How fast do you ship to Kitchener-Waterloo?",
        "a": "KW orders typically arrive in 1-2 business days. Same-day processing before 2 PM PT."
      },
      {
        "q": "Do you ship to Cambridge and Guelph?",
        "a": "Yes, we deliver across the entire tri-cities region and surrounding communities."
      },
      {
        "q": "What's in your tablets?",
        "a": "7-hydroxymitragynine formulated at 30mg per tablet. No fillers, binders only as needed for tablet integrity."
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
    "metaTitle": "Buy 7OH Tablets in Quebec City | Livraison Rapide",
    "metaDescription": "Premium 7OH tablets shipped to Quebec City. Canadian-owned, tested material, fast domestic delivery. No customs. Shop",
    "h1": "Buy 7OH Tablets in Quebec City",
    "intro": "Quebec City's source for premium 7OH tablets. Pressed from tested powders, shipped from within Canada, with tracked delivery to the capital region. Serving Sainte-Foy, Lévis, Beauport, and all of the Capitale-Nationale.",
    "body": "7OHYea serves the Quebec City market with the same premium quality trusted across the country. Our tablets ship domestically, no customs, no delays, and arrive with full tracking. Every 30mg tablet is pressed from powder verified by independent laboratories. We maintain the highest standards for purity and potency because our customers deserve certainty about what they're buying. Quebec City orders typically arrive within 2-3 business days. We ship Monday to Friday with same-day processing on orders placed before 2 PM PT. As a Canadian company, we understand the Quebec market. Reliable products, honest communication, and consistent quality. Shipping is calculated at checkout to all Quebec addresses.",
    "faq": [
      {
        "q": "How fast is shipping to Quebec City?",
        "a": "Quebec City orders typically arrive in 2-3 business days via tracked domestic shipping."
      },
      {
        "q": "Is 7OH legal in Quebec?",
        "a": "As of our last check, yes: 7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act, the federal law that applies in Quebec as everywhere in Canada. That is not Health Canada approval, and we sell it for laboratory and research use only. Our legality page has the details and sources."
      },
      {
        "q": "Do you have French customer support?",
        "a": "Our primary support is in English, but all product information and ordering is clearly presented for all customers."
      },
      {
        "q": "What makes 7OHYea different from other vendors?",
        "a": "Third-party lab testing on the powders we press from, Canadian-owned operations, and domestic shipping."
      }
    ]
  },
  {
    "slug": "surrey",
    "name": "Surrey",
    "province": "BC",
    "metaTitle": "Buy 7OH Tablets in Surrey, BC | Fast Lower Mainland Delivery",
    "metaDescription": "Premium 7OH tablets shipped to Surrey & the Fraser Valley. Canadian-owned, tested material, no customs. Order from today.",
    "h1": "Buy 7OH Tablets in Surrey",
    "intro": "Surrey and the Fraser Valley's source for premium 7OH tablets. Pressed from tested powders, domestically shipped, and trusted by hundreds of BC customers. Serving Surrey, Langley, Abbotsford, and the entire Lower Mainland.",
    "body": "As BC's second-largest city, Surrey deserves a reliable local-shipping 7OH supplier. 7OHYea delivers 7-hydroxymitragynine tablets pressed from tested material without the risks of cross-border ordering. Our 30mg tablets are precisely formulated from independently tested powder. No mystery products, nothing repackaged from an unknown source. Surrey and Lower Mainland orders typically arrive within 2-3 business days via tracked shipping. We process orders Monday to Friday, with same-day dispatch on orders before 2 PM PT. We serve the entire Fraser Valley corridor: Surrey, Langley, Abbotsford, Chilliwack, Mission. Shipping on BC orders is calculated at checkout.",
    "faq": [
      {
        "q": "How fast is delivery to Surrey?",
        "a": "Surrey orders typically arrive in 2-3 business days with tracked shipping."
      },
      {
        "q": "Do you deliver to Langley and Abbotsford?",
        "a": "Yes, we ship to all Fraser Valley and Lower Mainland addresses."
      },
      {
        "q": "Is 7OH the same as kratom extract?",
        "a": "7OH is the primary active alkaloid in kratom, but our tablets contain pure isolated compound at a precise strength, unlike variable kratom extracts."
      },
      {
        "q": "Do you offer bulk orders for the Fraser Valley?",
        "a": "Yes, contact us for bulk pricing on larger orders. Same material and the same specifications, at volume pricing."
      }
    ]
  }
];

export const CITY_SLUGS = CITIES.map(c => c.slug);
export function getCity(slug: string): CityContent | undefined {
  return CITIES.find(c => c.slug === slug);
}
