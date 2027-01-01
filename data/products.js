/* Golf Sim Tracker — verified product & retailer pricing data.
 * Prices checked Jan 1, 2027 (ET). Every price and URL below was read from the
 * retailer's own page or store listing during the launch research pass.
 * Fields:
 *   price      current price in USD (for "from" prices, the lowest listed price)
 *   was        retailer's own crossed-out / regular / list price, or null
 *   from       true when the retailer lists the price as "From" (configurable kits)
 *   stock      "in" | "out" | "eol" | "discontinued"
 *   source     "page" (product page opened) | "listing" (retailer collection/category/store listing)
 *   lanes      which hubs show the product: "sim" (Lane 1) and/or "range" (Lane 2)
 */
(function (root) {
  const CHECKED = "2027-01-01";
  const CHECKED_LABEL = "Jan 1, 2027";

  const retailers = {
    ros: { id: "ros", name: "Rain or Shine Golf", short: "Rain or Shine", home: "https://rainorshinegolf.com/" },
    pb: { id: "pb", name: "PlayBetter", short: "PlayBetter", home: "https://www.playbetter.com/" },
    carls: { id: "carls", name: "Carl's Place", short: "Carl's Place", home: "https://www.carlofet.com/" },
    sig: { id: "sig", name: "Shop Indoor Golf", short: "Shop Indoor Golf", home: "https://shopindoorgolf.com/" },
    bushnell: { id: "bushnell", name: "Bushnell Golf", short: "Bushnell", home: "https://www.bushnellgolf.com/" },
    amazon: { id: "amazon", name: "Amazon", short: "Amazon", home: "https://www.amazon.com/" }
  };

  const categories = {
    "launch-monitor": "Launch Monitors",
    "studio-package": "Studio Packages",
    "enclosure": "Enclosures & Impact Screens",
    "mat": "Hitting Mats",
    "projector": "Projectors",
    "portable-lm": "Portable Launch Monitors",
    "rangefinder": "Laser Rangefinders",
    "wearable": "Wearable Golf Tech (GPS Watches & Shot Trackers)",
    "gps": "Golf GPS Handhelds",
    "practice": "Practice Gear"
  };

  const o = (retailer, price, was, url, extra) => Object.assign({ retailer, price, was: was || null, url, stock: "in", source: "page" }, extra || {});

  const products = [
    {
      slug: "skytrak-st-max", name: "SkyTrak ST MAX", brand: "SkyTrak", image: "https://cdn.shopify.com/s/files/1/1422/0784/files/STMAX-launch-monitor_2_09152892-40a0-48d7-8c53-8d222d4d1399.jpg?v=1768414888", lanes: ["sim"], category: "launch-monitor", detail: true, flagship: true,
      summary: "SkyTrak's current launch monitor and the successor PlayBetter points SkyTrak+ shoppers to. Shop Indoor Golf has it at $1,595, $1,400 below its $2,995 regular price; Rain or Shine and PlayBetter list it at $1,695, and Carl's Place at $1,995.",
      notes: [
        "Shop Indoor Golf lists a New Year's SkyTrak Sale at $1,595. Rain or Shine and PlayBetter list the ST MAX at $1,695 (was $2,995).",
        "Rain or Shine lists a free 1 year of Foresight Course Play with the ST Max (listed as a $300+ value).",
        "Shop Indoor Golf lists SkyTrak memberships from $99.99/yr for practice and courses.",
        "Carl's Place lists the ST MAX at $1,995 with no discount shown."
      ],
      offers: [
        o("ros", 1695, 2995, "https://rainorshinegolf.com/products/skytrak-stmax-golf-launch-monitor"),
        o("pb", 1695, 2995, "https://www.playbetter.com/products/skytrak-st-max-golf-launch-monitor-simulator"),
        o("sig", 1595, 2995, "https://shopindoorgolf.com/products/skytrak-plus-launch-monitor", { note: "Listed at this address under the heading \"SkyTrak ST MAX Launch Monitor\"." }),
        o("carls", 1995, null, "https://shop.carlofet.com/skytrak-max-launch-monitor-and-golf-simulator", { source: "listing" })
      ]
    },
    {
      slug: "skytrak-plus", name: "SkyTrak Plus (ST+)", brand: "SkyTrak", image: "https://cdn.shopify.com/s/files/1/1422/0784/files/rain-or-shine-golf-skytrak-launch-monitor-golf-simulator-portable-launch-monitor-30433532870729-199745.png?v=1751976648", lanes: ["sim"], category: "launch-monitor", detail: false,
      summary: "The previous SkyTrak generation. Still in stock at Rain or Shine for $1,995; PlayBetter lists it as out of stock.",
      notes: [
        "Rain or Shine: \"In stock. Ships from Charlotte, NC.\" Dual-tracking (radar plus photometric cameras), indoor and outdoor use.",
        "PlayBetter: \"SkyTrak+ is officially out of stock\" and recommends the ST MAX."
      ],
      offers: [
        o("ros", 1995, 2995, "https://rainorshinegolf.com/products/skytrak-plus-launch-monitor"),
        o("pb", 1195, 2495, "https://www.playbetter.com/products/skytrak-plus-golf-launch-monitor-simulator", { stock: "out", note: "Out of stock." })
      ]
    },
    {
      slug: "uneekor-eye-mini", name: "Uneekor EYE MINI", brand: "Uneekor", image: "https://cdn.shopify.com/s/files/1/1422/0784/files/eye_mini_outdoors.jpg?v=1754647803", lanes: ["sim"], category: "launch-monitor", detail: true, flagship: true,
      summary: "Uneekor's portable launch monitor. Rain or Shine has it at $2,499 against a $4,500 regular price, while PlayBetter lists it at $4,500 and out of stock.",
      notes: [
        "Rain or Shine describes the EYE MINI as portable, with Wi-Fi, indoor and outdoor use, and full putting analysis.",
        "PlayBetter lists the EYE MINI at $4,500 with no discount shown, and it is out of stock."
      ],
      offers: [
        o("ros", 2499, 4500, "https://rainorshinegolf.com/products/uneekor-eye-mini-launch-monitor"),
        o("pb", 4500, null, "https://www.playbetter.com/products/uneekor-eye-mini-launch-monitor", { stock: "out", note: "Out of stock." })
      ]
    },
    {
      slug: "uneekor-eye-mini-lite", name: "Uneekor EYE MINI LITE", brand: "Uneekor", image: "https://cdn.shopify.com/s/files/1/0245/2363/6832/files/Eye-Mini-Lite-1.jpg?v=1756663271", lanes: ["sim"], category: "launch-monitor", detail: true, flagship: true,
      summary: "Uneekor's indoor launch monitor at $1,999 at Rain or Shine, Shop Indoor Golf and Carl's Place. PlayBetter lists it at its $2,750 regular price.",
      notes: [
        "Indoor only; connects to a Windows PC over Ethernet (no Wi-Fi). 19 data points and Dimple Optix (Rain or Shine).",
        "The included Player package covers all 19 data points at no ongoing cost; third-party software such as GSPro, E6 or TGC 2019 needs a Pro membership or above (Rain or Shine).",
        "PlayBetter lists Uneekor subscriptions: Player $0 (included), Pro $199/yr, Champion $399/yr, Ultimate $599/yr."
      ],
      offers: [
        o("pb", 2750, null, "https://www.playbetter.com/products/uneekor-eye-mini-lite-golf-launch-monitor"),
        o("ros", 1999, 2749, "https://rainorshinegolf.com/products/uneekor-eye-mini-lite"),
        o("sig", 1999, null, "https://shopindoorgolf.com/products/uneekor-eye-mini-lite-launch-monitor"),
        o("carls", 1999, null, "https://shop.carlofet.com/uneekor-eye-mini-lite", { source: "listing" })
      ]
    },
    {
      slug: "uneekor-eye-mini-core", name: "Uneekor EYE MINI CORE", brand: "Uneekor", image: "https://shop.carlofet.com/media/catalog/product/u/n/uneekor-eye-mini-core-hero.jpg", lanes: ["sim"], category: "launch-monitor", detail: false,
      summary: "Uneekor's lower-priced EYE MINI model: $999 at Carl's Place.",
      notes: ["Amazon listing: dual infrared cameras, 15 ball data points, indoor, PC required."],
      offers: [
        o("carls", 999, null, "https://shop.carlofet.com/uneekor-eye-mini-core", { source: "listing" }),
        o("amazon", 1249, null, "https://www.amazon.com/dp/B0FPHVNCQ7", { note: "Ships from Amazon, sold by Uneekor." })
      ]
    },
    {
      slug: "garmin-approach-r50", name: "Garmin Approach R50", brand: "Garmin", image: "https://cdn.shopify.com/s/files/1/1422/0784/files/Garmin_r50.webp?v=1747681347", lanes: ["sim"], category: "launch-monitor", detail: true, flagship: true,
      summary: "Garmin's all-in-one launch monitor and simulator. $4,999.99 at Rain or Shine Golf, PlayBetter, Shop Indoor Golf and Carl's Place, with no discount shown.",
      notes: [
        "Rain or Shine lists the standalone Garmin Approach R50 at $4,999.99 with no discount shown.",
        "Rain or Shine: an active Garmin Golf membership ($100/year) is required for Home Tee Hero's 43,000+ courses; practice mode, shot data and impact video work without a subscription.",
        "PlayBetter lists the Garmin Golf Premium subscription at $9.99/month or $99.99/year."
      ],
      offers: [
        o("ros", 4999.99, null, "https://rainorshinegolf.com/products/garmin-r50-launch-monitor-and-golf-simulator"),
        o("pb", 4999.99, null, "https://www.playbetter.com/products/garmin-approach-r50-golf-launch-monitor-simulator"),
        o("sig", 4999.99, null, "https://shopindoorgolf.com/products/garmin-approach-r50-launch-monitor-golf-simulator"),
        o("carls", 4999.99, null, "https://shop.carlofet.com/garmin-approach-r50")
      ]
    },
    {
      slug: "bushnell-launch-pro", name: "Bushnell Launch Pro (Circle B Edition)", brand: "Bushnell", image: "https://cdn.shopify.com/s/files/1/0245/2363/6832/files/bushnell-launch-pro-circle-b.jpg?v=1765206921", lanes: ["sim"], category: "launch-monitor", detail: true, flagship: true,
      summary: "Bushnell's three-camera launch monitor, indoor and outdoor. $2,495 at Bushnell and PlayBetter, down from $2,999.99.",
      notes: [
        "Bushnell describes the Circle B Edition Launch Pro as indoor/outdoor with club and ball data from 3 cameras.",
        "Bushnell lists Foresight+ software tiers: a free tier, Silver $199/yr and Gold $599/yr; GSPro ($250/year) requires an active Gold membership.",
        "Shop Indoor Golf lists an older Bushnell Launch Pro version as \"Out of Stock - End of Life\".",
        "The Amazon listing is titled \"Bushnell Golf Launch Pro Ball Data Launch Monitor\"."
      ],
      offers: [
        o("bushnell", 2495, 2999.99, "https://www.bushnellgolf.com/products/launch-pro"),
        o("pb", 2495, 2999.99, "https://www.playbetter.com/products/bushnell-launch-pro-launch-monitor", { stock: "out", note: "Out of stock. PlayBetter: \"$500 off Bushnell Launch Pro\" while promo inventory lasts." }),
        o("amazon", null, null, "https://www.amazon.com/dp/B0CL2LM6Z2", { note: "No featured offer price shown by Amazon on Dec 29, 2026. Other sellers may have offers. Listing title: Bushnell Golf Launch Pro Ball Data Launch Monitor." }),
        o("ros", 2999, null, "https://rainorshinegolf.com/products/bushnell-launch-pro-launch-monitor"),
        o("sig", 2999.99, 3499.99, "https://shopindoorgolf.com/products/bushnell-launch-pro", { stock: "eol", note: "Out of Stock - End of Life (older version)." })
      ]
    },
    {
      slug: "foresight-gc3", name: "Foresight Sports GC3", brand: "Foresight Sports", image: "https://cdn.shopify.com/s/files/1/0245/2363/6832/files/Foresight-GC3-10.jpg?v=1765242448", lanes: ["sim"], category: "launch-monitor", detail: true, flagship: true,
      summary: "Foresight's portable photometric launch monitor. $3,999 at four retailers, $3,000 below the $6,999 regular price.",
      notes: [
        "Shop Indoor Golf: \"Holiday Sale Save $3,000 on the GC3\", with a limited-time offer of 1 year of Foresight+ Silver + Course Pass.",
        "Shop Indoor Golf lists Foresight+ tiers: Free, Silver $199/yr, Gold $599/yr; Course Pass $295/yr and Course Pass Pro $595/yr require Silver or higher."
      ],
      offers: [
        o("pb", 3999, 6999, "https://www.playbetter.com/products/foresight-gc3-golf-launch-monitor-simulator-with-link-enabled-technology"),
        o("sig", 3999, 6999, "https://shopindoorgolf.com/products/foresight-sports-gc3-launch-monitor"),
        o("ros", 3999, 6999, "https://rainorshinegolf.com/products/foresight-gc3-launch-monitor"),
        o("carls", 3999, null, "https://shop.carlofet.com/foresight-sports-gc3-launch-monitor", { source: "listing" })
      ]
    },
    {
      slug: "flightscope-mevo-gen2", name: "FlightScope Mevo Gen2", brand: "FlightScope", image: "https://cdn.shopify.com/s/files/1/1422/0784/files/mevo2-2.jpg?v=1753815548", lanes: ["sim", "range"], category: "launch-monitor", detail: true, flagship: true,
      // Optional search snippet overrides. Tokens are filled from verified offers at generation time.
      seoTitle: "FlightScope Mevo Gen 2 Sale: Price & Deals from {bestPrice}",
      seoDescription: "Mevo Gen 2 sale: compare FlightScope prices at {retailerCount} retailers. Best verified price {bestPrice} at {bestRetailer}, down from {wasPrice}. Checked {checked}.",
      summary: "FlightScope's current Mevo launch monitor, $1,149 (was $1,299) at Rain or Shine, Shop Indoor Golf and Carl's Place.",
      notes: [
        "Shop Indoor Golf: Fusion Tracking combines 3D Doppler radar with image processing; rechargeable battery.",
        "Shop Indoor Golf says the Mevo Gen2 replaced the Mevo Plus.",
        "Shop Indoor Golf lists optional one-time add-ons: Pro Package $699 (regular $1,000) and Face Impact Location $350 (regular $499)."
      ],
      offers: [
        o("ros", 1149, 1299, "https://rainorshinegolf.com/products/flightscope-mevo-2-launch-monitor"),
        o("sig", 1149, 1299, "https://shopindoorgolf.com/products/flightscope-mevo-gen-2-launch-monitor"),
        o("carls", 1149, 1299, "https://shop.carlofet.com/flightscope-mevo-gen2")
      ]
    },
    {
      slug: "flightscope-mevo-plus", name: "FlightScope Mevo+", brand: "FlightScope", image: "https://cdn.shopify.com/s/files/1/2031/8247/files/mevo-plus-angled.jpg?v=1761238994", lanes: ["sim", "range"], category: "launch-monitor", detail: false,
      summary: "The previous Mevo generation, still listed by Shop Indoor Golf at $1,099.",
      notes: ["Shop Indoor Golf: Doppler-based, ships in 1-3 business days; includes an E6 special license (12 courses)."],
      offers: [
        o("sig", 1099, null, "https://shopindoorgolf.com/products/flightscope-mevo-plus-launch-monitor")
      ]
    },
    {
      slug: "garmin-approach-r10", name: "Garmin Approach R10", brand: "Garmin", image: "https://cdn.shopify.com/s/files/1/1422/0784/files/R10bluebackground.jpg?v=1774616190", lanes: ["sim", "range"], category: "portable-lm", detail: false,
      summary: "Garmin's portable radar launch monitor, $499.99 at Rain or Shine, PlayBetter, Shop Indoor Golf and Carl's Place.",
      notes: ["Amazon listing: up to 10 hours battery life; indoor or driving range use."],
      offers: [
        o("ros", 499.99, null, "https://rainorshinegolf.com/products/garmin-r10-golf-launch-monitor"),
        o("pb", 499.99, null, "https://www.playbetter.com/products/garmin-approach-r10-portable-launch-monitor-simulator"),
        o("sig", 499.99, null, "https://shopindoorgolf.com/products/garmin-r10-launch-monitor", { source: "listing" }),
        o("carls", 499.99, null, "https://shop.carlofet.com/garmin-approach-r10", { source: "listing" }),
        o("amazon", 499.99, null, "https://www.amazon.com/dp/B095QX1FSR", { note: "Featured offer sold by Amazon.com. A second offer on the page is $429.00, sold by Esquared Trading." })
      ]
    },
    {
      slug: "rapsodo-mlm2pro", name: "Rapsodo MLM2PRO", brand: "Rapsodo", image: "https://cdn.shopify.com/s/files/1/2031/8247/files/mlm2pro-launch-monitor-2.jpg?v=1773672696", lanes: ["sim", "range"], category: "portable-lm", detail: true, flagship: true,
      summary: "Rapsodo's mobile launch monitor and simulator, $549.99 at four retailers.",
      notes: [
        "PlayBetter lists a Premium Membership at $199.99 annually after a free 21-day trial, for simulated rounds and third-party software compatibility (E6 Connect, Awesome Golf).",
        "Amazon listing is sold by Rapsodo and ships from Amazon."
      ],
      offers: [
        o("pb", 549.99, 699.99, "https://www.playbetter.com/products/rapsodo-mlm-2-pro-golf-launch-monitor-simulator"),
        o("sig", 549.99, 699.99, "https://shopindoorgolf.com/products/rapsodo-mlm2pro-mobile-launch-monitor-golf-simulator", { source: "listing" }),
        o("ros", 549.99, 599.99, "https://rainorshinegolf.com/products/rapsodo-mlm2pro-launch-monitor-simulator"),
        o("carls", 549.99, null, "https://shop.carlofet.com/rapsodo-mlm2pro-launch-monitor"),
        o("amazon", 549.98, 699.99, "https://www.amazon.com/dp/B0HHP8RVJJ", { note: "Listing includes 3 premium RPT balls." })
      ]
    },
    {
      slug: "rapsodo-mlm2xpro", name: "Rapsodo MLM2XPRO (2026 Model)", brand: "Rapsodo", image: "https://cdn.shopify.com/s/files/1/2031/8247/files/mlm2xpro-front-view.jpg?v=1792003993", lanes: ["sim", "range"], category: "portable-lm", detail: false,
      summary: "Rapsodo's 2026 model, $899.99 at PlayBetter, Shop Indoor Golf and Carl's Place.",
      notes: ["Shop Indoor Golf lists it as a hybrid (Doppler and photometric) unit that sits behind the golfer."],
      offers: [
        o("pb", 899.99, null, "https://www.playbetter.com/products/rapsodo-mlm2xpro-golf-launch-monitor-simulator", { source: "listing" }),
        o("sig", 899.99, null, "https://shopindoorgolf.com/products/rapsodo-mlm2xpro-golf-launch-monitor", { source: "listing" }),
        o("carls", 899.99, null, "https://shop.carlofet.com/rapsodo-mlm2xpro-launch-monitor", { source: "listing" })
      ]
    },
    {
      slug: "garmin-r50-sig-diy-studio-package", name: "Garmin Approach R50 SIG DIY Golf Simulator Studio Package", brand: "Garmin", image: "https://cdn.shopify.com/s/files/1/2031/8247/files/r50-sig10-5x5.jpg?v=1757706229", lanes: ["sim"], category: "studio-package", detail: false,
      summary: "Shop Indoor Golf's DIY studio package built around the R50.",
      notes: ["Shop Indoor Golf: \"Holiday Sale Save $1,000 on R50 packages\". Hitting mat is optional, from $549.99."],
      offers: [o("sig", 4974.99, 6559.97, "https://shopindoorgolf.com/products/garmin-approach-r50-sig-diy-golf-simulator-studio-package")]
    },
    {
      slug: "garmin-r50-playbetter-simstudio-essentials", name: "Garmin Approach R50 PlayBetter SimStudio Essentials Package", brand: "Garmin", image: "https://cdn.shopify.com/s/files/1/0245/2363/6832/files/approach-r50-essentials-studio10.jpg?v=1795812205", lanes: ["sim"], category: "studio-package", detail: false,
      summary: "PlayBetter studio package with impact screen, enclosure, hitting mat and projector.",
      notes: [],
      offers: [o("pb", 6494.99, 8494.99, "https://www.playbetter.com/products/garmin-approach-r50-home-golf-simulator-essentials-studio-package")]
    },
    {
      slug: "garmin-r50-swingbay", name: "Garmin Approach R50 SwingBay", brand: "Garmin", image: "https://cdn.shopify.com/s/files/1/1422/0784/files/SwingBay_Garmin_R50_Ceiling_Projector_2.webp?v=1756215622", lanes: ["sim"], category: "studio-package", detail: false,
      summary: "Rain or Shine's SwingBay simulator package with the R50.",
      notes: [],
      offers: [o("ros", 7998.99, 10525, "https://rainorshinegolf.com/collections/golf-simulator-packages", { from: true, source: "listing" })]
    },
    {
      slug: "garmin-r10-sig-diy-studio-package", name: "Garmin Approach R10 SIG DIY Golf Simulator Studio Package", brand: "Garmin", image: "https://cdn.shopify.com/s/files/1/2031/8247/files/Garmin_Approach_R10_SIG12_5x5_Gallery2_1_b9a742b6-6144-4ac8-ae49-918ff22dc072.jpg?v=1794435141", lanes: ["sim"], category: "studio-package", detail: false,
      summary: "Shop Indoor Golf's DIY studio package built around the R10.",
      notes: [],
      offers: [o("sig", 1449.98, 3299.97, "https://shopindoorgolf.com/products/garmin-approach-r10-sig-diy-golf-simulator-studio-package", { source: "listing" })]
    },
    {
      slug: "rapsodo-mlm2pro-sig-diy-studio-package", name: "Rapsodo MLM2PRO SIG DIY Golf Simulator Studio Package", brand: "Rapsodo", image: "https://cdn.shopify.com/s/files/1/2031/8247/files/mlm2pro-sig10-5x5.jpg?v=1773672361", lanes: ["sim"], category: "studio-package", detail: false,
      summary: "Shop Indoor Golf's DIY studio package built around the MLM2PRO.",
      notes: [],
      offers: [o("sig", 1499.98, 3349.97, "https://shopindoorgolf.com/products/rapsodo-mlm2pro-sig-diy-golf-simulator-studio-package", { source: "listing" })]
    },
    {
      slug: "bushnell-launch-pro-sig-diy-studio-package", name: "Bushnell Launch Pro SIG DIY Golf Simulator Studio Package", brand: "Bushnell", image: "https://cdn.shopify.com/s/files/1/2031/8247/files/BushnellLaunchProSIG10GolfSimulatorPackageWith5x5Mat.jpg?v=1718234967", lanes: ["sim"], category: "studio-package", detail: false,
      summary: "Shop Indoor Golf's DIY studio package built around the Bushnell Launch Pro.",
      notes: [],
      offers: [o("sig", 3049.98, 5799.97, "https://shopindoorgolf.com/products/bushnell-launch-pro-sig-diy-golf-simulator-studio-package", { source: "listing" })]
    },
    {
      slug: "eye-mini-lite-home-package-carls", name: "EYE MINI Lite Home Golf Simulator Package", brand: "Uneekor", image: "https://shop.carlofet.com/media/catalog/product/e/y/eye-mini-lite-bundle-crop.jpg", lanes: ["sim"], category: "studio-package", detail: false,
      summary: "Carl's Place home simulator package built around the EYE MINI LITE.",
      notes: [],
      offers: [o("carls", 6855.90, null, "https://shop.carlofet.com/eye-mini-lite-golf-simulator-package", { from: true, source: "listing" })]
    },
    {
      slug: "skytrak-st-max-swingbay", name: "SkyTrak ST Max SwingBay", brand: "SkyTrak", image: "https://cdn.shopify.com/s/files/1/1422/0784/files/ST_Max_Swingbay.jpg?v=1768412107", lanes: ["sim"], category: "studio-package", detail: false,
      summary: "Rain or Shine's SwingBay simulator package with the ST Max.",
      notes: [],
      offers: [o("ros", 5349, null, "https://rainorshinegolf.com/collections/skytrak", { from: true, source: "listing" })]
    },
    {
      slug: "carls-diy-enclosure-kit", name: "Carl's DIY Golf Enclosure Kit with Impact Screen", brand: "Carl's Place", image: "https://cdn.shopify.com/s/files/1/1422/0784/files/DIYgarage.jpg?v=1749850118", lanes: ["sim"], category: "enclosure", detail: false,
      summary: "Carl's Place DIY enclosure kit with impact screen, from $999.95.",
      notes: [],
      offers: [
        o("carls", 999.95, null, "https://shop.carlofet.com/diy-golf-simulator-enclosure-kit-with-impact-screen", { from: true }),
        o("ros", 999.95, null, "https://rainorshinegolf.com/products/carls-place-diy-golf-simulator-enclosure-kit", { source: "listing", note: "Listed by Rain or Shine as \"Carl's Place DIY Kit\"." })
      ]
    },
    {
      slug: "carls-pro-enclosure-kit", name: "Carl's Pro Golf Simulator Enclosure Kit with Impact Screen", brand: "Carl's Place", image: "https://cdn.shopify.com/s/files/1/1422/0784/files/PROInUse.jpg?v=1749850121", lanes: ["sim"], category: "enclosure", detail: false,
      summary: "Carl's Place Pro enclosure kit with impact screen, from $3,409.95.",
      notes: [],
      offers: [
        o("carls", 3409.95, null, "https://shop.carlofet.com/pro-golf-enclosure-with-impact-screen", { from: true }),
        o("ros", 3409.95, null, "https://rainorshinegolf.com/products/carls-place-pro-diy-golf-enclosure-kit", { source: "listing", note: "Listed by Rain or Shine as \"Carl's Place Pro Enclosure Kit\"." })
      ]
    },
    {
      slug: "sig10-enclosure", name: "SIG10 Golf Simulator Enclosure", brand: "SIGPRO", image: "https://cdn.shopify.com/s/files/1/2031/8247/files/SIG10golfsimulatorenclosurefromtheindoorgolfshop.jpg?v=1763148679", lanes: ["sim"], category: "enclosure", detail: false,
      summary: "Shop Indoor Golf's SIG10 enclosure, $1,499.99 (was $1,999.99).",
      notes: [],
      offers: [o("sig", 1499.99, 1999.99, "https://shopindoorgolf.com/products/sig10-golf-simulator-enclosure")]
    },
    {
      slug: "sig8-enclosure", name: "SIG8 Golf Simulator Enclosure", brand: "SIGPRO", image: "https://cdn.shopify.com/s/files/1/2031/8247/files/sig8-enclosure-st-max.jpg?v=1792718512", lanes: ["sim"], category: "enclosure", detail: false,
      summary: "Shop Indoor Golf's SIG8 enclosure, $1,349.99 (was $1,799.99).",
      notes: [],
      offers: [o("sig", 1349.99, 1799.99, "https://shopindoorgolf.com/products/sig8-golf-simulator-enclosure", { source: "listing" })]
    },
    {
      slug: "sig12-enclosure", name: "SIG12 Golf Simulator Enclosure", brand: "SIGPRO", image: "https://cdn.shopify.com/s/files/1/2031/8247/files/eye-xo2-sig12-subfloor-leveling-kit.jpg?v=1787692256", lanes: ["sim"], category: "enclosure", detail: false,
      summary: "Shop Indoor Golf's SIG12 enclosure, $1,874.99 (was $2,499.99).",
      notes: [],
      offers: [o("sig", 1874.99, 2499.99, "https://shopindoorgolf.com/products/sig12-golf-simulator-enclosure", { source: "listing" })]
    },
    {
      slug: "sigpro-premium-impact-screen", name: "SIGPRO Premium Golf Simulator Impact Screen", brand: "SIGPRO", image: "https://cdn.shopify.com/s/files/1/2031/8247/files/SIG10GolfSimulatorEnclosureWith4x10SoftyHittingMat.jpg?v=1763148679", lanes: ["sim"], category: "enclosure", detail: false,
      summary: "Shop Indoor Golf impact screen, $419.99 (compare-at $979.99).",
      notes: [],
      offers: [o("sig", 419.99, 979.99, "https://shopindoorgolf.com/products/golf-simulator-screen-premium", { source: "listing" })]
    },
    {
      slug: "carls-premium-impact-screen", name: "Carl's Place Premium Sim Screen", brand: "Carl's Place", image: "https://cdn.shopify.com/s/files/1/1422/0784/files/PremiumScreen2_b91ae1a2-8d8e-4405-9fef-4cb275d8da56.jpg?v=1749850132", lanes: ["sim"], category: "enclosure", detail: false,
      summary: "Carl's Place Premium impact screen, $439.95 at Rain or Shine.",
      notes: [],
      offers: [o("ros", 439.95, null, "https://rainorshinegolf.com/products/carls-place-premium-golf-simulator-impact-screen", { source: "listing" })]
    },
    {
      slug: "carls-hotshot-mat-system", name: "Carl's HotShot Golf Mat System", brand: "Carl's Place", image: "https://cdn.shopify.com/s/files/1/0245/2363/6832/files/Carl_s-HotShot-Golf-Mat-4x9.jpg?v=1740989040", lanes: ["sim"], category: "mat", detail: false,
      summary: "Carl's Place HotShot hitting mat system, from $499.95.",
      notes: [],
      offers: [
        o("carls", 499.95, null, "https://shop.carlofet.com/carls-hotshot-golf-mat-system", { from: true }),
        o("pb", 499.95, null, "https://www.playbetter.com/products/carls-place-hotshot-golf-hitting-mat-systems", { source: "listing" })
      ]
    },
    {
      slug: "sigpro-3d-5x5-mat", name: "SIGPRO 3D 5'x5' Golf Mat", brand: "SIGPRO", image: "https://cdn.shopify.com/s/files/1/2031/8247/files/1_4c6a96e4-5b30-4d16-9556-7cc60022bff6.jpg?v=1728332199", lanes: ["sim"], category: "mat", detail: false,
      summary: "Shop Indoor Golf 5'x5' hitting mat, $529.99.",
      notes: [],
      offers: [o("sig", 529.99, null, "https://shopindoorgolf.com/products/sig-3d-golf-mat", { source: "listing" })]
    },
    {
      slug: "sigpro-softy-4x7-mat", name: "SIGPRO Softy 4' x 7' Golf Mat", brand: "SIGPRO", image: "https://cdn.shopify.com/s/files/1/2031/8247/files/softy-4x7-st-max-sig10.jpg?v=1793194805", lanes: ["sim"], category: "mat", detail: false,
      summary: "Shop Indoor Golf Softy hitting mat, $999.99.",
      notes: [],
      offers: [o("sig", 999.99, null, "https://shopindoorgolf.com/products/sigpro-4-x-7-golf-mat", { source: "listing" })]
    },
    {
      slug: "playbetter-simstudio-5x5-mat", name: "PlayBetter SimStudio 5x5 Golf Hitting Mat", brand: "PlayBetter", image: "https://cdn.shopify.com/s/files/1/0245/2363/6832/files/PlayBetter-SimStudio-Return-Net-1.jpg?v=1695234314", lanes: ["sim"], category: "mat", detail: false,
      summary: "PlayBetter's own 5x5 hitting mat, $599.99.",
      notes: [],
      offers: [o("pb", 599.99, null, "https://www.playbetter.com/products/playbetter-simstudio-golf-hitting-mat", { source: "listing" })]
    },
    {
      slug: "benq-ak700st", name: "BenQ AK700ST 4K Short Throw Laser Projector", brand: "BenQ", image: "https://cdn.shopify.com/s/files/1/1422/0784/files/ak700st-gallery1.webp?v=1745332123", lanes: ["sim"], category: "projector", detail: false,
      summary: "BenQ 4K short-throw laser projector for golf simulators. $2,899 at four golf retailers; $2,777.42 on Amazon.",
      notes: ["PlayBetter lists it as a 4000-lumen 4K short throw laser golf simulator projector.", "Amazon page notes the price includes a $58.27 Amazon discount."],
      offers: [
        o("amazon", 2777.42, null, "https://www.amazon.com/dp/B0D67J9HBF"),
        o("ros", 2899, 2999, "https://rainorshinegolf.com/products/benq-ak700st-4k-golf-simulator-projector", { source: "listing" }),
        o("carls", 2899, null, "https://shop.carlofet.com/benq-ak700st-golf-simulator-projector"),
        o("pb", 2899, null, "https://www.playbetter.com/products/benq-ak700st-golf-simulator-projector"),
        o("sig", 2899, null, "https://shopindoorgolf.com/products/benq-ak700st-4k-laser-golf-simulator-projector", { source: "listing" })
      ]
    },
    {
      slug: "benq-tk710sti", name: "BenQ TK710STi 4K Golf Simulator Projector", brand: "BenQ", image: "https://cdn.shopify.com/s/files/1/0245/2363/6832/files/BenQ-TK710STi-Golf-Simulator-Projector-1.jpg?v=1757346804", lanes: ["sim"], category: "projector", detail: false,
      summary: "BenQ 4K short-throw projector, $2,199.",
      notes: [],
      offers: [
        o("pb", 2199, null, "https://www.playbetter.com/products/benq-tk710sti-golf-simulator-projector", { source: "listing" }),
        o("ros", 2199, 2399, "https://rainorshinegolf.com/collections/projectors", { source: "listing" })
      ]
    },
    {
      slug: "benq-ah700st", name: "BenQ AH700ST Golf Simulator Projector", brand: "BenQ", image: "https://cdn.shopify.com/s/files/1/1422/0784/files/ah700st-3.webp?v=1745332148", lanes: ["sim"], category: "projector", detail: false,
      summary: "BenQ projector listed by Rain or Shine at $2,299 (was $2,499).",
      notes: ["Shop Indoor Golf lists the AH700ST as 1080p, 4,000 lumens."],
      offers: [o("ros", 2299, 2499, "https://rainorshinegolf.com/collections/projectors", { source: "listing" })]
    },
    {
      slug: "bushnell-pro-x3-plus-link", name: "Bushnell Pro X3+ LINK", brand: "Bushnell", image: "https://cdn.shopify.com/s/files/1/0245/2363/6832/files/Bushnell-Pro-X3_-Link-1.jpg?v=1737694416", lanes: ["range"], category: "rangefinder", detail: true, flagship: true,
      summary: "Bushnell's flagship laser rangefinder, $499.99 (was $599.99) at Bushnell, PlayBetter and Shop Indoor Golf.",
      notes: ["Shop Indoor Golf lists: locking Slope-Switch, PinSeeker with Visual JOLT, LINK launch monitor pairing, wind speed and direction, temperature and altitude."],
      offers: [
        o("bushnell", 499.99, 599.99, "https://www.bushnellgolf.com/products/laser-rangefinders/pro-x3-plus-link"),
        o("pb", 499.99, 599.99, "https://www.playbetter.com/products/bushnell-pro-x3-plus-golf-laser-rangefinder"),
        o("sig", 499.99, 599.99, "https://shopindoorgolf.com/products/bushnell-pro-x3-link-laser-rangefinder")
      ]
    },
    {
      slug: "bushnell-tour-v7-shift", name: "Bushnell Tour V7 Shift", brand: "Bushnell", image: "https://cdn.shopify.com/s/files/1/0245/2363/6832/files/bushnell-tour-v7-shift-laser-rangefinder-1.jpg?v=1772037203", lanes: ["range"], category: "rangefinder", detail: false,
      summary: "Bushnell Tour Series rangefinder with slope, listed at $324.99 (was $399.99) at PlayBetter but currently out of stock.",
      notes: ["PlayBetter describes slope compensation, PinSeeker Visual JOLT, magnetic mount and LINK-enabled club recommendations."],
      offers: [o("pb", 324.99, 399.99, "https://www.playbetter.com/products/bushnell-tour-v7-shift-golf-laser-rangefinder", { stock: "out", note: "Out of stock." })]
    },
    {
      slug: "bushnell-tour-v6-shift", name: "Bushnell Tour V6 Shift", brand: "Bushnell", image: "https://cdn.shopify.com/s/files/1/2031/8247/files/Bushnell-tour-v6-shift.jpg?v=1701294425", lanes: ["range"], category: "rangefinder", detail: false,
      // Optional search snippet overrides. Tokens are filled from verified offers at generation time.
      seoTitle: "Bushnell Tour V6 Shift Price & Deals | From {bestPrice}",
      seoDescription: "Bushnell Tour V6 Shift price check: best verified price {bestPrice} at {bestRetailer}. Bushnell lists this rangefinder as discontinued. Checked {checked}.",
      summary: "Previous Tour Series model. Bushnell marks it discontinued; Amazon still lists it.",
      notes: ["Bushnell's product page says \"This product is discontinued.\"", "Amazon shows $399.99 with only 1 left, and also shows \"$299.00 with 25 percent savings\"."],
      offers: [
        o("amazon", 399.99, null, "https://www.amazon.com/Bushnell-Golf-Tour-Shift-Black/dp/B0DWNK94GV", { note: "Only 1 left in stock when checked. Page also shows \"$299.00 with 25 percent savings\"." }),
        o("bushnell", null, null, "https://www.bushnellgolf.com/products/laser-rangefinders/tour-v6-shift/", { stock: "discontinued", note: "Discontinued by Bushnell." })
      ]
    },
    {
      slug: "garmin-approach-z30", name: "Garmin Approach Z30", brand: "Garmin", image: "https://cdn.shopify.com/s/files/1/0245/2363/6832/files/Approach-Z30-1.jpg?v=1719406976", lanes: ["range"], category: "rangefinder", detail: false,
      summary: "Garmin laser rangefinder, $449.99 at PlayBetter and Amazon.",
      notes: [],
      offers: [
        o("pb", 449.99, null, "https://www.playbetter.com/products/garmin-approach-z30-golf-laser-rangefinder"),
        o("amazon", 449.99, null, "https://www.amazon.com/dp/B0D79MK21G")
      ]
    },
    {
      slug: "garmin-approach-z82", name: "Garmin Approach Z82", brand: "Garmin", image: "https://cdn.shopify.com/s/files/1/0245/2363/6832/products/approach-z82-rangefinder-2.jpg?v=1622701926", lanes: ["range"], category: "rangefinder", detail: false,
      summary: "Garmin GPS laser rangefinder, $499.99 (compare-at $609.99) at PlayBetter.",
      notes: [],
      offers: [o("pb", 499.99, 609.99, "https://www.playbetter.com/products/garmin-approach-z82-golf-gps-laser-rangefinder", { source: "listing" })]
    },
    {
      slug: "garmin-approach-s70", name: "Garmin Approach S70", brand: "Garmin", image: "https://cdn.shopify.com/s/files/1/0245/2363/6832/files/Black-1_2de26bed-2267-42ed-bb39-8bbc3d5ab72b.jpg?v=1772515127", lanes: ["range"], category: "wearable", detail: true, flagship: true,
      summary: "Garmin's AMOLED golf GPS smartwatch. The 42mm is $649.99 at Shop Indoor Golf and PlayBetter (42mm White). The 47mm Black is $643.94 (was $699.99) on Amazon and $699.99 at Shop Indoor Golf.",
      notes: [
        "Shop Indoor Golf lists: AMOLED touchscreen, PlaysLike distances, automatic shot detection, 43,000+ CourseView maps.",
        "Green Contour Data requires a Garmin Golf membership, listed from $9.99 per month (Shop Indoor Golf)."
      ],
      offers: [
        o("pb", 649.99, null, "https://www.playbetter.com/products/garmin-approach-s70-gps-golf-smartwatch", { note: "42mm White, in stock. The 47mm Black is $699.99 and out of stock." }),
        o("sig", 649.99, null, "https://shopindoorgolf.com/products/garmin-approach-s70-golf-watch", { note: "42mm Grey or White, in stock. The 47mm Black is $699.99." }),
        o("amazon", 643.94, 699.99, "https://www.amazon.com/dp/B0BYFBRMWP", { note: "47mm Black, in stock, ships from Amazon, sold by SJ TIME INC." })
      ]
    },
    {
      slug: "bushnell-ion-elite", name: "Bushnell iON Elite Golf GPS Watch", brand: "Bushnell", image: "https://cdn.shopify.com/s/files/1/0245/2363/6832/products/Bushnell-iON-Elite-Golf-Watch-1.jpg?v=1661499328", lanes: ["range"], category: "wearable", detail: false,
      summary: "Bushnell color-touchscreen GPS watch with slope-compensated distances, $149.99 (compare-at $219.99) at PlayBetter and Shop Indoor Golf.",
      notes: [],
      offers: [
        o("pb", 149.99, 219.99, "https://www.playbetter.com/products/bushnell-ion-elite-golf-gps-watch", { note: "White in stock; Black listed as unavailable when checked." }),
        o("sig", 149.99, 219.99, "https://shopindoorgolf.com/products/bushnell-ion-elite-gps-golf-watch", { source: "listing" })
      ]
    },
    {
      slug: "bushnell-phantom-3", name: "Bushnell Phantom 3 Handheld Golf GPS", brand: "Bushnell", image: "https://cdn.shopify.com/s/files/1/0245/2363/6832/files/Orange-1_19e1c7ad-5d46-49e1-b09c-d4b534268f6b.jpg?v=1718201666", lanes: ["range"], category: "gps", detail: false,
      summary: "Bushnell handheld GPS, $139.99 (compare-at $199.99) at PlayBetter.",
      notes: [],
      offers: [o("pb", 139.99, 199.99, "https://www.playbetter.com/products/bushnell-phantom-3-handheld-golf-gps", { source: "listing" })]
    },
    {
      slug: "garmin-approach-g82", name: "Garmin Approach G82", brand: "Garmin", image: "https://cdn.shopify.com/s/files/1/2031/8247/files/Approach-G82-launch-monitor-in-grass.jpg?v=1794435367", lanes: ["range"], category: "gps", detail: false,
      summary: "Garmin handheld golf GPS and launch monitor, $499.99 (compare-at $599.99) at Shop Indoor Golf.",
      notes: [],
      offers: [o("sig", 499.99, 599.99, "https://shopindoorgolf.com/products/garmin-approach-g82-golf-gps-launch-monitor", { source: "listing" })]
    },
    {
      slug: "garmin-approach-s12", name: "Garmin Approach S12", brand: "Garmin", image: "https://cdn.shopify.com/s/files/1/1422/0784/files/rain-or-shine-golf-garmin-approach-s12-gps-golf-watch-black-s12-010-02472-00-golf-watch-30478030405705-259721.png?v=1745332233", lanes: ["range"], category: "wearable", detail: false,
      summary: "Garmin's value-tier golf GPS watch with 42,000+ preloaded courses. $149.98 on Amazon (list $199.99) and $149.99 (was $199.99) at Rain or Shine Golf.",
      notes: [
        "Amazon listing: up to 30 hours of battery life in GPS mode; front, back and middle of green distances plus hazards and doglegs; scorekeeping on the watch.",
        "Amazon listing: automatic shot tracking needs compatible Approach CT10 club tracking sensors (sold separately).",
        "Rain or Shine describes the S12 as the value-tier golf GPS watch in the Garmin lineup."
      ],
      offers: [
        o("amazon", 149.98, 199.99, "https://www.amazon.com/dp/B08X1L2CDK", { note: "Black, 010-02472-00, in stock, sold by Amazon.com." }),
        o("ros", 149.99, 199.99, "https://rainorshinegolf.com/products/garmin-approach-s12-golf-watch-black")
      ]
    },
    {
      slug: "garmin-approach-s44", name: "Garmin Approach S44", brand: "Garmin", image: "https://cdn.shopify.com/s/files/1/0245/2363/6832/files/Approach-S44-Black-1.jpg?v=1737431946", lanes: ["range"], category: "wearable", detail: false,
      summary: "Garmin AMOLED golf GPS smartwatch, $249.99 (was $299.99) at PlayBetter and on Amazon.",
      notes: [
        "PlayBetter: up to 10 days in smartwatch mode and up to 15 hours in GPS mode; 1.2-inch AMOLED touchscreen; 5 ATM water rating.",
        "PlayBetter FAQ: PlaysLike Distance is not included with the S44 and needs a Garmin Golf membership ($9.99/mo or $99.99/year), which also adds Enhanced CourseView maps, green contours and Touch Targeting.",
        "Amazon listing: pairs with optional Approach CT1 or CT10 club trackers (sold separately) for shot tracking."
      ],
      offers: [
        o("pb", 249.99, 299.99, "https://www.playbetter.com/products/garmin-approach-s44-golf-gps-watch"),
        o("amazon", 249.99, 299.99, "https://www.amazon.com/dp/B0DRZ1WN36", { note: "43mm Black, in stock, sold by Amazon.com." })
      ]
    },
    {
      slug: "garmin-approach-s50", name: "Garmin Approach S50", brand: "Garmin", image: "https://cdn.shopify.com/s/files/1/0245/2363/6832/files/Approach-S50-Black-1.jpg?v=1737434563", lanes: ["range"], category: "wearable", detail: false,
      summary: "Garmin AMOLED golf GPS smartwatch with PlaysLike distances, $349.99 (was $399.99) at PlayBetter and on Amazon.",
      notes: [
        "Amazon listing: 1.2-inch color AMOLED, 43,000+ preloaded courses, PlaysLike Distance adjusted for elevation, hazard view.",
        "PlayBetter: up to 10 days in smartwatch mode and 15 hours in GPS mode; wrist heart rate, Garmin Pay and music storage.",
        "Amazon listing: pairs with optional Approach CT1 or CT10 club trackers (sold separately) for shot tracking."
      ],
      offers: [
        o("pb", 349.99, 399.99, "https://www.playbetter.com/products/garmin-approach-s50-golf-gps-watch"),
        o("amazon", 349.99, 399.99, "https://www.amazon.com/dp/B0DRZ1QFY5", { note: "43mm Black, in stock, sold by Amazon.com." })
      ]
    },
    {
      slug: "garmin-approach-s72", name: "Garmin Approach S72", brand: "Garmin", image: "https://cdn.shopify.com/s/files/1/0245/2363/6832/files/garmin-approach-s72-43mm-gray-1.jpg?v=1791288964", lanes: ["range"], category: "wearable", detail: false,
      summary: "Garmin's titanium golf smartwatch with swing and putting metrics, $799.99 at PlayBetter and on Amazon.",
      notes: [
        "PlayBetter calls the S72 \"Garmin's most advanced golf watch ever\" and lists GPS for 43,000+ courses, swing and putting metrics, golf biometric tracking and Virtual Caddie.",
        "Amazon listing: 47mm battery up to 16 days in smartwatch mode and 20 hours in golf activity mode; aerial imagery and green reading require a Garmin Golf membership.",
        "PlayBetter: 43mm battery up to 10 days smartwatch mode and 15 hours golf mode."
      ],
      offers: [
        o("pb", 799.99, null, "https://www.playbetter.com/products/garmin-approach-s72-golf-gps-smartwatch", { note: "43mm Soft Gold/Blush Pink and 47mm Silver/Citron in stock; two other colors listed as unavailable." }),
        o("amazon", 799.99, null, "https://www.amazon.com/dp/B0HM3TTD8R", { note: "47mm Fog Gray/Citron, in stock, sold by Amazon.com." })
      ]
    },
    {
      slug: "shot-scope-v5", name: "Shot Scope V5 Golf GPS Watch", brand: "Shot Scope", image: "https://cdn.shopify.com/s/files/1/0245/2363/6832/files/Shot-Scope-V5-1.jpg?v=1710935321", lanes: ["range"], category: "wearable", detail: false,
      summary: "Shot Scope GPS watch with automatic shot tracking and 16 included tracking tags, $209.99 (was $249.99) at PlayBetter.",
      notes: [
        "PlayBetter: no subscription fees, ever; 36,000+ preloaded courses; simple 4-button navigation with hazards, layups and hole maps.",
        "PlayBetter box contents: Shot Scope V5 watch, 16 x 2nd Generation Shot Tracking Tags, USB charger.",
        "PlayBetter specs: battery life 2+ rounds of golf in GPS mode; 1.2-inch daylight-readable MIP display; 50 g.",
        "Gray in stock when checked; Black listed as unavailable."
      ],
      offers: [
        o("pb", 209.99, 249.99, "https://www.playbetter.com/products/shot-scope-v5-golf-gps-watch", { note: "Gray, in stock." })
      ]
    },
    {
      slug: "arccos-gen-4-smart-sensors", name: "Arccos Gen 4 Smart Sensors", brand: "Arccos", image: "https://cdn.shopify.com/s/files/1/0245/2363/6832/files/Arccos-Gen-4-Smart-Sensors-11.jpg?v=1741148051", lanes: ["range"], category: "wearable", detail: false,
      summary: "Arccos automatic shot-tracking sensors (15 sensors + 1 putter sensor) with a free first year of the Arccos app, $174.99 (compare-at $249.99) at PlayBetter and on Amazon.",
      notes: [
        "PlayBetter: includes 15 smart sensors, a smart putter sensor, and a free 1-year app membership (new members only).",
        "PlayBetter specs: battery up to 2 years (non-replaceable); works with iOS and Android; renewal program gives 5 free replacement sensors per year.",
        "Amazon listing: free first year's membership for new users only; membership required after the first year.",
        "PlayBetter: Smoke in stock at $174.99; Green listed at $149.99 but unavailable when checked."
      ],
      offers: [
        o("pb", 174.99, 249.99, "https://www.playbetter.com/products/arccos-gen-4-smart-sensors", { note: "Smoke, in stock." }),
        o("amazon", 174.99, 249.99, "https://www.amazon.com/dp/B0DSVQ6BNR", { note: "In stock, sold by Amazon.com. Amazon shows $249.99 as the typical price." })
      ]
    },
    {
      slug: "skycaddie-lx5", name: "SkyCaddie LX5 Golf GPS Watch", brand: "SkyCaddie", image: "https://cdn.shopify.com/s/files/1/0245/2363/6832/products/SkyCaddie-LX5-GPS-Watch-2.jpg?v=1622520656", lanes: ["range"], category: "wearable", detail: false,
      summary: "SkyCaddie AMOLED touchscreen golf GPS watch with a 3-year prepaid course map membership, $199.95 on Amazon.",
      notes: [
        "Amazon listing: includes a 3 Year Prepaid Worldwide Membership to over 35,000 ground verified course maps.",
        "Amazon listing: 1.39-inch color touchscreen, IntelliGreen greens, zoom and pan, battery up to two rounds.",
        "PlayBetter lists the LX5 at $199.95 but unavailable when checked; the ceramic-bezel LX5C was $249.95 (was $299.95) and in stock."
      ],
      offers: [
        o("amazon", 199.95, null, "https://www.amazon.com/dp/B084HKH1DC", { note: "Black, Small. Amazon showed \"Only 7 left in stock\" when checked." })
      ]
    },
    {
      slug: "voice-caddie-a2", name: "Voice Caddie A2 Hybrid Golf GPS Watch", brand: "Voice Caddie", image: "https://cdn.shopify.com/s/files/1/0636/1887/5586/files/01_A2_front_main.jpg?v=1760131753", lanes: ["range"], category: "wearable", detail: false,
      summary: "Voice Caddie color touchscreen golf GPS watch with green undulation data, $249.99 (was $299.99) at Shop Indoor Golf.",
      notes: [
        "Shop Indoor Golf: Voice Caddie rates the A2 at 10 hours in golf mode and 9 to 10 days in watch mode.",
        "Shop Indoor Golf comparison table: 40,000 preloaded courses, 10-hour GPS battery, IPX7 water rating.",
        "Shop Indoor Golf: body 47 x 47 x 13.9 mm, 31.6 g without band, USB charging."
      ],
      offers: [
        o("sig", 249.99, 299.99, "https://shopindoorgolf.com/products/a2-hybrid-golf-gps-watch")
      ]
    },
    {
      slug: "rapsodo-mlm2pro-net-bundle", name: "Rapsodo MLM2PRO Golf Net Practice Bundle", brand: "Rapsodo", image: "https://cdn.shopify.com/s/files/1/2031/8247/files/mlm2pro-golf-practice-net-package-wsigpro-net.jpg?v=1721927183", lanes: ["range"], category: "practice", detail: false,
      summary: "Shop Indoor Golf practice bundle pairing the MLM2PRO with a net, $599.99 (compare-at $949.98).",
      notes: [],
      offers: [o("sig", 599.99, 949.98, "https://shopindoorgolf.com/products/rapsodo-golf-net-practice-bundle", { source: "listing" })]
    },
    {
      slug: "rapsodo-mlm2pro-practice-bundle", name: "Rapsodo MLM2PRO Practice Bundle", brand: "Rapsodo", image: "https://cdn.shopify.com/s/files/1/1422/0784/files/mlm2pro_garage_setup_with_net_2.jpg?v=1774632440", lanes: ["range"], category: "practice", detail: false,
      summary: "Rain or Shine practice bundle with the MLM2PRO, from $1,599 (was $2,049).",
      notes: [],
      offers: [o("ros", 1599, 2049, "https://rainorshinegolf.com/collections/golf-simulator-packages", { from: true, source: "listing" })]
    }
  ];

  root.GST_DATA = { checked: CHECKED, checkedLabel: CHECKED_LABEL, retailers, categories, products };
})(typeof window !== "undefined" ? window : globalThis);
