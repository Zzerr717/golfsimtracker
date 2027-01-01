#!/usr/bin/env node
import crypto from "node:crypto";
/* Golf Sim Tracker — v2 static page generator (zero runtime build).
 * Usage: node scripts/generate-pages.mjs
 * Reads data/products.js, data/affiliates.js, and data/price-history.json,
 * and writes all static HTML pages, _redirects, sitemap.xml, robots.txt, and llms.txt.
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://golfsimtracker.com";
const REL = "sponsored nofollow noopener noreferrer";
const SPECIALTY = new Set(["ros", "pb", "sig", "carls", "bushnell"]);

function loadData(file) {
  const ctx = { window: undefined };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, file), "utf8"), ctx, { filename: file });
  return ctx;
}

const assetVer = (rel) => crypto.createHash("sha1").update(fs.readFileSync(path.join(ROOT, rel))).digest("hex").slice(0, 10);
const ASSET_V = {
  css: assetVer("assets/css/styles.css"),
  js: assetVer("assets/js/site.js"),
  products: assetVer("data/products.js"),
  affiliates: assetVer("data/affiliates.js")
};
const D = loadData("data/products.js").GST_DATA;
const A = loadData("data/affiliates.js").GST_AFFILIATES;
const { products, retailers, categories } = D;
const CHECKED = D.checkedLabel;
const CHECKED_ISO = D.checked;
const SITE_UPDATED_ISO = "2026-12-30";
const LASTMOD_ISO = SITE_UPDATED_ISO > CHECKED_ISO ? SITE_UPDATED_ISO : CHECKED_ISO;

const historyPath = path.join(ROOT, "data/price-history.json");
const HISTORY = fs.existsSync(historyPath)
  ? JSON.parse(fs.readFileSync(historyPath, "utf8"))
  : { schemaVersion: 1, updated: CHECKED_ISO, cadence: "Twice weekly (Tuesdays & Fridays)", products: {} };

// Track all /go/<retailer>/<slug> redirects for non-Amazon retailers ONLY
const redirects = new Map();
const written = [];
const indexableUrls = [];

// ---------- helpers ----------
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const money = (n) => n == null ? "—" : "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
const pct = (o) => (o && o.was && o.price != null && o.was > o.price) ? Math.round(((o.was - o.price) / o.was) * 100) : 0;
const savings = (o) => (o && o.was && o.price != null && o.was > o.price) ? o.was - o.price : 0;
const available = (o) => o.stock === "in" && o.price != null;
const bySlug = Object.fromEntries(products.map((p) => [p.slug, p]));
const rname = (id) => retailers[id]?.name || id;
const rshort = (id) => retailers[id]?.short || rname(id);
const productHref = (p, prefix) => `${prefix}products/${p.slug}/`;
// Product photography (non-Amazon specialty retailer / manufacturer CDNs only).
const AMAZON_IMG = /amazon\.|media-amazon|ssl-images-amazon|images-amazon/i;
const productImage = (p) => (p && p.image && /^https:\/\//.test(p.image) && !AMAZON_IMG.test(p.image)) ? p.image : null;
const IMG_FALLBACK = "this.onerror=null;this.parentNode.classList.add('is-fallback');this.remove();";
function optimizeImgUrl(url, width) {
  if (!url) return url;
  if (url.includes("cdn.shopify.com/s/files/") && !/[?&]width=/.test(url)) {
    return url + (url.includes("?") ? "&" : "?") + "width=" + width;
  }
  return url;
}

function productPhoto(p, prefix, { hero = false, eager = false } = {}) {
  const rawImg = productImage(p);
  const img = optimizeImgUrl(rawImg, hero ? 800 : 600);
  const cls = hero ? "product-photo product-photo-hero" : "product-photo";
  if (!img) {
    return `<div class="${cls} is-fallback" role="img" aria-label="${esc(p.name)}"><span class="photo-fallback"><img src="${prefix}assets/logo.svg" alt="" width="40" height="40" loading="lazy"><b>${esc(p.brand || "Golf Sim Tracker")}</b><small>${esc(categories[p.category] || "")}</small></span></div>`;
  }
  const href = hero ? null : productHref(p, prefix);
  const tag = `<img src="${esc(img)}" alt="${esc(p.imageAlt || p.name)}" width="600" height="450" loading="${eager ? "eager" : "lazy"}" decoding="async"${eager ? ' fetchpriority="high"' : ""} onerror="${IMG_FALLBACK}">`;
  const inner = href ? `<a href="${href}" tabindex="-1" aria-hidden="true">${tag}</a>` : tag;
  return `<div class="${cls}">${inner}<span class="photo-fallback" aria-hidden="true"><img src="${prefix}assets/logo.svg" alt="" width="40" height="40" loading="lazy"><b>${esc(p.brand || "Golf Sim Tracker")}</b></span></div>`;
}

const laneLabel = (p) => p.lanes.includes("sim") && p.lanes.includes("range") ? "Simulators + Range" : p.lanes.includes("sim") ? "Home Simulators" : "Range & Golf Tech";

function sortOffers(p) {
  const av = p.offers.filter(available);
  const minPrice = av.length ? Math.min(...av.map((o) => o.price)) : null;
  return p.offers.slice().sort((a, b) => {
    if (available(a) !== available(b)) return available(b) - available(a);
    const pa = a.price ?? 1e9;
    const pb = b.price ?? 1e9;
    if (pa !== pb) return pa - pb;
    if (minPrice != null && minPrice >= 500) {
      const aSpec = SPECIALTY.has(a.retailer) ? 0 : 1;
      const bSpec = SPECIALTY.has(b.retailer) ? 0 : 1;
      if (aSpec !== bSpec) return aSpec - bSpec;
    }
    return 0;
  });
}

function bestOffer(p) {
  const sorted = sortOffers(p).filter(available);
  return sorted[0] || null;
}

function bestDrop(p) {
  const av = p.offers.filter((o) => available(o) && pct(o) > 0);
  if (!av.length) return null;
  return av.slice().sort((a, b) => pct(b) - pct(a) || savings(b) - savings(a))[0];
}

function affiliateUrl(retailer, url) {
  const cfg = A.programs[retailer];
  if (!cfg || cfg.status !== "active") return url;
  try {
    const u = new URL(url);
    if (cfg.format === "amazon" && cfg.trackingId) { u.searchParams.set("tag", cfg.trackingId); return u.toString(); }
    if (cfg.format === "param" && cfg.param && cfg.value) { u.searchParams.set(cfg.param, cfg.value); return u.toString(); }
    if (cfg.format === "wrap" && cfg.prefix) return cfg.prefix + encodeURIComponent(url);
  } catch { return url; }
  return url;
}

function outboundHref(retailer, productSlug, url) {
  const dest = affiliateUrl(retailer, url);
  // Strict Amazon Associates compliance: NEVER cloak or redirect Amazon URLs
  if (retailer === "amazon") return dest;
  const goPath = `/go/${retailer}/${productSlug}`;
  if (!redirects.has(goPath)) redirects.set(goPath, dest);
  return goPath;
}

function out(retailer, productSlug, url, label, cls = "btn btn-cta") {
  const href = outboundHref(retailer, productSlug, url);
  return `<a class="${cls} ext" href="${esc(href)}" data-retailer="${esc(retailer)}" rel="${REL}" target="_blank">${label}</a>`;
}

function retailerTypeChip(retailer) {
  if (retailer === "bushnell") return "Direct Manufacturer";
  if (retailer === "amazon") return "Amazon Marketplace";
  return "Specialty Sim Retailer";
}

function retailerMicroCopy(retailer) {
  if (retailer === "amazon") {
    return `Price as of ${CHECKED} EST — check Amazon for current price`;
  }
  return `Prices verified ${CHECKED} EST &middot; Check retailer for live stock &amp; terms`;
}

function stockLabel(o) {
  if (o.stock === "out") return '<span class="badge badge-out">Out of stock</span>';
  if (o.stock === "eol") return '<span class="badge badge-out">End of life</span>';
  if (o.stock === "discontinued") return '<span class="badge badge-out">Discontinued</span>';
  return "";
}

function productSpaces(p) {
  const s = new Set();
  if (p.lanes.includes("range")) s.add("outdoor");
  if (p.lanes.includes("sim")) {
    s.add("full-sim");
    // Compact indoor fits photometric/side units, compact enclosures, mats, screens, short-throw projectors
    const radarOnly = ["flightscope-mevo-gen2", "flightscope-mevo-plus", "garmin-approach-r10", "rapsodo-mlm2pro", "rapsodo-mlm2xpro", "sig12-enclosure", "carls-pro-enclosure-kit"];
    if (!radarOnly.includes(p.slug)) s.add("compact");
  }
  return [...s].join(" ");
}

function write(relPath, content, { indexable = true, canonical = null } = {}) {
  const full = path.join(ROOT, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, "utf8");
  written.push(relPath);
  if (indexable && canonical) indexableUrls.push(canonical);
}

// ---------- factual hardware metadata for product specs & comparisons ----------
const PRODUCT_SPECS = {
  "skytrak-st-max": { tech: "Dual Doppler Radar + Photometric", space: "~12–14 ft indoor depth (side-mounted)", use: "Indoor & Outdoor", sub: "Practice included; course play memberships from ~$99.99/yr" },
  "skytrak-plus": { tech: "Dual Doppler Radar + Photometric", space: "~12–14 ft indoor depth (side-mounted)", use: "Indoor & Outdoor", sub: "Optional SkyTrak practice & course memberships" },
  "uneekor-eye-mini": { tech: "Dual High-Speed Photometric Cameras", space: "~12–14 ft indoor depth (side-mounted)", use: "Indoor & Outdoor (battery + display)", sub: "View software included; Pro/Champion tier for 3rd-party sim software" },
  "uneekor-eye-mini-lite": { tech: "Dual High-Speed Photometric Cameras", space: "~12–14 ft indoor depth (side-mounted)", use: "Indoor Only (wired PC connection)", sub: "View software included; Pro/Champion tier for GSPro/3rd-party" },
  "uneekor-eye-mini-core": { tech: "Photometric Camera (side-mounted)", space: "~12–14 ft indoor depth (side-mounted)", use: "Indoor Sim", sub: "Check retailer for Uneekor software tier details" },
  "garmin-approach-r50": { tech: "3-Camera High-Speed Photometric", space: "~12–14 ft indoor depth (side-mounted)", use: "Indoor & Outdoor (10-inch built-in touchscreen)", sub: "Standalone simulator built in; Home Tee Hero requires Garmin Golf membership" },
  "bushnell-launch-pro": { tech: "3-Camera Photometric (Foresight GC3 hardware)", space: "~12–14 ft indoor depth (side-mounted)", use: "Indoor & Outdoor", sub: "Foresight / Bushnell Gold subscription required for full sim & 3rd-party" },
  "foresight-gc3": { tech: "3-Camera Photometric (Triscopic)", space: "~12–14 ft indoor depth (side-mounted)", use: "Indoor & Outdoor (built-in display)", sub: "Unlocked FSX software options (check exact bundle tier at retailer)" },
  "flightscope-mevo-gen2": { tech: "Fusion Tracking (3D Doppler Radar + Camera)", space: "~16–20 ft indoor depth (behind ball)", use: "Indoor & Outdoor", sub: "No mandatory annual fee for core ball data; optional software add-ons" },
  "flightscope-mevo-plus": { tech: "Fusion Tracking (3D Doppler Radar + Camera)", space: "~16–20 ft indoor depth (behind ball)", use: "Indoor & Outdoor", sub: "Optional Pro Package & Face Impact add-ons" },
  "garmin-approach-r10": { tech: "Doppler Radar (behind ball)", space: "~16–20 ft indoor depth (behind ball)", use: "Indoor & Outdoor (portable)", sub: "Driving range included; Home Tee Hero requires Garmin Golf membership" },
  "rapsodo-mlm2pro": { tech: "Dual Optical Cameras + Doppler Radar", space: "~16–20 ft indoor depth (behind ball)", use: "Indoor & Outdoor (portable)", sub: "Rapsodo Premium Membership required after included trial for spin/sim" },
  "rapsodo-mlm2xpro": { tech: "Dual Optical Cameras + Doppler Radar", space: "~16–20 ft indoor depth (behind ball)", use: "Indoor & Outdoor (portable)", sub: "Check retailer bundle for included membership period" },
  "bushnell-pro-x3-plus-link": { tech: "Laser Rangefinder + Slope/Elements + LINK", space: "On-course / Range", use: "Outdoor Course & Range", sub: "No subscription required (pairs with Foresight / Bushnell app)" },
  "garmin-approach-z30": { tech: "Laser Rangefinder + Range Relay", space: "On-course / Range", use: "Outdoor Course & Range", sub: "No subscription required (syncs with Garmin Approach watches/app)" },
  "garmin-approach-s70": { tech: "AMOLED golf GPS smartwatch", space: "Worn on the wrist", use: "On-course / Everyday wear", sub: "Green contour data requires a Garmin Golf membership (from $9.99/mo per Shop Indoor Golf)" },
  "bushnell-ion-elite": { tech: "Color touchscreen golf GPS watch with slope", space: "Worn on the wrist", use: "On-course", sub: "Bushnell manual: no membership fees" },
  "garmin-approach-s12": { tech: "Golf GPS watch (value tier)", space: "Worn on the wrist", use: "On-course", sub: "No subscription listed; CT10 shot-tracking sensors sold separately" },
  "garmin-approach-s44": { tech: "AMOLED golf GPS smartwatch", space: "Worn on the wrist", use: "On-course / Everyday wear", sub: "PlaysLike Distance needs a Garmin Golf membership ($9.99/mo or $99.99/yr per PlayBetter)" },
  "garmin-approach-s50": { tech: "AMOLED golf GPS smartwatch with PlaysLike", space: "Worn on the wrist", use: "On-course / Everyday wear", sub: "Touch Targeting needs a Garmin Golf membership (PlayBetter)" },
  "garmin-approach-s72": { tech: "Titanium golf GPS smartwatch with swing & putting metrics", space: "Worn on the wrist", use: "On-course / Everyday wear", sub: "Aerial imagery and green reading need a Garmin Golf membership (Amazon listing)" },
  "shot-scope-v5": { tech: "Golf GPS watch + 16 shot tracking tags", space: "Worn on the wrist; tags attach to grips", use: "On-course", sub: "No subscription fees (PlayBetter)" },
  "arccos-gen-4-smart-sensors": { tech: "Automatic shot-tracking club sensors (15 + putter sensor)", space: "Screws into club grips", use: "On-course / Range", sub: "1st year Arccos app membership included (new members); membership required after" },
  "skycaddie-lx5": { tech: "AMOLED touchscreen golf GPS watch", space: "Worn on the wrist", use: "On-course", sub: "3-year prepaid worldwide map membership included (Amazon listing)" },
  "voice-caddie-a2": { tech: "Color touchscreen golf GPS watch with green undulation", space: "Worn on the wrist", use: "On-course", sub: "See retailer listing for membership details" }
};

function getSpecs(p) {
  if (PRODUCT_SPECS[p.slug]) return PRODUCT_SPECS[p.slug];
  if (p.category === "studio-package") return { tech: "Turnkey Simulator Bundle", space: "Confirm enclosure width/height & LM depth before ordering", use: "Indoor Home Simulator", sub: "Check bundle listing for included software trials/memberships" };
  if (p.category === "enclosure") return { tech: "Impact Screen / Enclosure System", space: "Verify ceiling height (8.5'–10'+) & room width", use: "Indoor Simulator Bay", sub: "No subscription required" };
  if (p.category === "mat") return { tech: "Commercial-Grade Hitting Mat", space: "Fits standard simulator bay footprints", use: "Indoor & Outdoor Practice", sub: "No subscription required" };
  if (p.category === "projector") return { tech: "Short-Throw Golf Sim Projector", space: "Short-throw ratio for ceiling/floor mount above hitting zone", use: "Indoor Simulator Bay", sub: "No subscription required" };
  if (p.category === "rangefinder") return { tech: "Laser Golf Rangefinder", space: "On-course / Driving Range", use: "Outdoor Golf", sub: "No subscription required" };
  if (p.category === "wearable") return { tech: "Wearable golf tech (GPS watch / shot tracker)", space: "Worn on the wrist or attached to clubs", use: "On-course / Driving Range", sub: "See verified retailer notes for subscription and membership details" };
  if (p.category === "gps") return { tech: "Golf GPS Watch / Handheld", space: "On-course / Driving Range", use: "Outdoor Golf", sub: "Core course maps included (check optional app tiers)" };
  return { tech: "Golf Practice Bundle", space: "Indoor or Backyard Practice", use: "Indoor & Outdoor", sub: "Check retailer listing for included software" };
}

// ---------- 5 Head-to-Head Comparisons ----------
const COMPARISONS = [
  {
    slug: "skytrak-st-max-vs-uneekor-eye-mini-lite",
    a: "skytrak-st-max",
    b: "uneekor-eye-mini-lite",
    title: "SkyTrak ST MAX vs. Uneekor EYE MINI LITE",
    verdict: "Choose the SkyTrak ST MAX if you want the lower entry price right now plus indoor/outdoor portability. Choose the Uneekor EYE MINI LITE if you are building a dedicated indoor PC simulator bay and prioritize instant impact camera feedback with zero shot delay.",
    bestForA: [
      "Lower current verified hardware price with a major year-end discount",
      "Want indoor + outdoor flexibility rather than a strictly indoor wired unit",
      "Prefer lower-cost entry memberships for practice and course play"
    ],
    bestForB: [
      "Dedicated indoor garage or basement simulator permanently connected to a PC",
      "Want Uneekor's high-speed photometric impact video (Club Optix) and near-instant ball flight",
      "Planning to run GSPro or third-party simulator software on a gaming PC"
    ],
    rows: [
      ["Tracking Technology", "Dual Doppler Radar + Photometric", "Dual High-Speed Photometric Cameras"],
      ["Indoor / Outdoor Use", "Indoor & Outdoor", "Indoor Only (wired PC required)"],
      ["Min. Indoor Room Depth", "~12–14 ft (side-mounted)", "~12–14 ft (side-mounted)"],
      ["Built-in Display", "No (connects to PC / tablet)", "No (connects to PC via Ethernet)"],
      ["Software Ecosystem", "SkyTrak memberships (from ~$99.99/yr) + course play", "Uneekor View included; Pro/Champion tier for GSPro & 3rd-party"]
    ],
    faqs: [
      { q: "Which needs less room depth: SkyTrak ST MAX or Uneekor EYE MINI LITE?", a: "Both are side-mounted units that sit beside the golf ball, so neither requires the 16–20 ft depth of a rear radar monitor. Both typically work in ~12–14 ft of indoor depth." },
      { q: "Can the Uneekor EYE MINI LITE be used at the driving range?", a: "No. The EYE MINI LITE is an indoor-only unit designed to stay plugged into power and a PC. If you want Uneekor portability on the range, look at the standard Uneekor EYE MINI." },
      { q: "Which is cheaper right now?", a: "Check the live verified pricing table above—both models have active year-end discounts across specialty golf simulator retailers." }
    ]
  },
  {
    slug: "garmin-approach-r50-vs-foresight-gc3",
    a: "garmin-approach-r50",
    b: "foresight-gc3",
    title: "Garmin Approach R50 vs. Foresight Sports GC3",
    verdict: "Choose the Garmin Approach R50 if you want an all-in-one simulator with a built-in 10-inch touchscreen and no external PC required. Choose the Foresight Sports GC3 if you want tour-proven triscopic accuracy, a huge discount off its $6,999 list price, and the FSX/GSPro PC ecosystem.",
    bestForA: [
      "Want a built-in 10-inch color touchscreen with standalone simulator play out of the box",
      "Prefer plug-and-play HDMI output to a projector or TV without buying a gaming PC",
      "Already use Garmin Golf watches or rangefinders in the Garmin ecosystem"
    ],
    bestForB: [
      "Want Foresight's flagship 3-camera GC3 accuracy at a steep verified discount",
      "Already own or plan to build a dedicated simulator PC running FSX or GSPro",
      "Prefer a compact built-in screen for range sessions plus unlocked PC sim software"
    ],
    rows: [
      ["Tracking Technology", "3-Camera High-Speed Photometric", "3-Camera Triscopic Photometric"],
      ["Built-in Screen", "10-inch color touchscreen (built-in sim)", "Compact daylight-readable data display"],
      ["PC Required for Sim?", "No (built-in Home Tee Hero + HDMI out)", "Yes (for full FSX / 3rd-party sim play)"],
      ["Indoor / Outdoor Use", "Indoor & Outdoor (battery powered)", "Indoor & Outdoor (battery powered)"],
      ["Min. Indoor Room Depth", "~12–14 ft (side-mounted)", "~12–14 ft (side-mounted)"]
    ],
    faqs: [
      { q: "Does the Garmin Approach R50 need a gaming PC?", a: "No. The R50 has a built-in 10-inch touchscreen and can output Home Tee Hero directly to a projector or TV via HDMI, though you can also connect it to a PC for third-party software." },
      { q: "Why is the Foresight GC3 discounted so heavily?", a: "Retailers have dropped the GC3 from its $6,999 regular price during year-end promotions, making it one of the largest verified dollar drops in our tracker." },
      { q: "Do both fit in a standard garage?", a: "Yes. Both sit beside the ball rather than behind it, so ~12–14 ft of depth and ~9 ft+ of ceiling height is typically enough for full swings." }
    ]
  },
  {
    slug: "rapsodo-mlm2pro-vs-garmin-approach-r10",
    a: "rapsodo-mlm2pro",
    b: "garmin-approach-r10",
    title: "Rapsodo MLM2PRO vs. Garmin Approach R10",
    verdict: "Choose the Rapsodo MLM2PRO if you hit indoors into a net or screen and want dual-camera spin measurement with RPT balls. Choose the Garmin Approach R10 if you want the lowest upfront cost, zero mandatory spin-ball requirement, and tight integration with Garmin Golf.",
    bestForA: [
      "Want measured spin rate and spin axis indoors using dual cameras + RPT golf balls",
      "Like built-in dual-angle swing video replay on your phone or tablet",
      "Willing to factor in Rapsodo's Premium Membership for full sim features"
    ],
    bestForB: [
      "Want the lowest upfront price under $500 across multiple retailers",
      "Practice mostly outdoors at the range or want simple setup with any golf ball",
      "Want affordable Home Tee Hero course play (~$99/yr Garmin Golf membership)"
    ],
    rows: [
      ["Tracking Technology", "Dual Optical Cameras + Doppler Radar", "Doppler Radar"],
      ["Placement & Depth", "Behind ball (~16–20 ft indoor depth)", "Behind ball (~16–20 ft indoor depth)"],
      ["Indoor Spin Measurement", "Measured with RPT balls (camera-assisted)", "Calculated / estimated indoors (or RCT balls)"],
      ["Swing Video Replay", "Built-in Impact Vision + Shot Vision", "Uses phone camera via Garmin Golf app"],
      ["Subscription Notes", "Rapsodo Premium required after trial for full sim/spin", "Garmin Golf membership for Home Tee Hero courses"]
    ],
    faqs: [
      { q: "How much indoor room depth do the MLM2PRO and Garmin R10 need?", a: "Both are rear-mounted radar units that sit roughly 6–8 ft behind the ball and need 8–10+ ft of ball flight in front—plan for 16–20 ft of total indoor depth." },
      { q: "Which is more accurate indoors?", a: "The Rapsodo MLM2PRO's dual optical cameras measure spin directly when paired with Rapsodo RPT balls, giving it an edge on short indoor flight paths compared to radar-only estimates." },
      { q: "Can both connect to GSPro or E6?", a: "Both support third-party simulator workflows; confirm current software subscription requirements on each retailer's page before purchasing." }
    ]
  },
  {
    slug: "uneekor-eye-mini-vs-bushnell-launch-pro",
    a: "uneekor-eye-mini",
    b: "bushnell-launch-pro",
    title: "Uneekor EYE MINI vs. Bushnell Launch Pro",
    verdict: "Choose the Uneekor EYE MINI if you want Club Optix impact video and a lower ongoing software cost for third-party simulator play. Choose the Bushnell Launch Pro if you want Foresight's 3-camera GC3 tracking platform at a lower entry price and don't mind the Foresight Gold subscription.",
    bestForA: [
      "Want high-speed impact video (Club Optix) to diagnose strike location and face angle",
      "Prefer Uneekor's View software + Pro tier pricing over Foresight's Gold subscription",
      "Want a built-in e-ink screen and rechargeable battery for range + home use"
    ],
    bestForB: [
      "Want Foresight GC3-grade 3-camera hardware at a fraction of the unlocked GC3 price",
      "Prioritize outdoor range ball-and-club accuracy on Foresight's proven optical engine",
      "Are comfortable budgeting for Bushnell/Foresight annual subscription tiers"
    ],
    rows: [
      ["Tracking Technology", "Dual High-Speed Photometric Cameras", "3-Camera Photometric (Foresight platform)"],
      ["Indoor / Outdoor Use", "Indoor & Outdoor (battery + screen)", "Indoor & Outdoor (battery + screen)"],
      ["Min. Indoor Room Depth", "~12–14 ft (side-mounted)", "~12–14 ft (side-mounted)"],
      ["Impact Video", "Yes (Club Optix impact replay)", "No built-in impact video camera"],
      ["Software Subscription", "View included; Pro tier for 3rd-party sim", "Foresight Gold subscription for sim & 3rd-party"]
    ],
    faqs: [
      { q: "Is the Bushnell Launch Pro the same hardware as the Foresight GC3?", a: "Yes—it uses Foresight's 3-camera photometric platform, sold at a lower upfront hardware price with an annual software subscription model." },
      { q: "Which has lower 3-year total cost?", a: "Hardware prices are very close right now, so annual software subscriptions make the biggest difference over 3 years. Plug both into our True 3-Year Cost Calculator to compare." },
      { q: "Do both work indoors in a tight garage?", a: "Yes. Both sit beside the golf ball and typically work cleanly in ~12–14 ft of room depth." }
    ]
  },
  {
    slug: "bushnell-pro-x3-plus-link-vs-garmin-approach-z30",
    a: "bushnell-pro-x3-plus-link",
    b: "garmin-approach-z30",
    title: "Bushnell Pro X3+ LINK vs. Garmin Approach Z30",
    verdict: "Choose the Bushnell Pro X3+ LINK if you want tour-standard optics, Elements/wind compensation, and MyBag club recommendations paired with Foresight launch monitors. Choose the Garmin Approach Z30 if you wear a Garmin Approach watch and want Range Relay pin-to-green arcs at a lower price.",
    bestForA: [
      "Want Bushnell's flagship Elements compensation (slope, temperature, barometric pressure, wind)",
      "Use a Foresight or Bushnell launch monitor and want LINK-Enabled MyBag club recommendations",
      "Prefer a rugged metal housing with locking slope switch for tournament play"
    ],
    bestForB: [
      "Already wear a Garmin Approach S70 or compatible Garmin golf watch",
      "Want Range Relay to send laser distances directly to your watch with front/back green context",
      "Want a lower verified price (~$100 less than the Pro X3+ LINK)"
    ],
    rows: [
      ["Primary Strength", "Flagship optics + Elements/Wind + LINK", "Range Relay sync with Garmin Approach ecosystem"],
      ["Slope Compensation", "Slope + Elements (temp, altitude, wind) w/ locking switch", "PlaysLike Distance + tournament indicator light"],
      ["Ecosystem Pairing", "Bushnell Golf App + Foresight/Bushnell Launch Monitors", "Garmin Golf App + Approach S70/S42/S62 watches"],
      ["Magnetic Cart Mount", "Integrated BITE magnetic mount", "Integrated magnetic cart mount"],
      ["Subscription Needed?", "No", "No"]
    ],
    faqs: [
      { q: "What does LINK-Enabled mean on the Bushnell Pro X3+ LINK?", a: "It connects your launch monitor club gapping data (from Foresight/Bushnell units) through the Bushnell Golf app to give personalized club recommendations on the course." },
      { q: "Does the Garmin Approach Z30 work without a Garmin watch?", a: "Yes, it works as a standalone laser rangefinder and pairs with the Garmin Golf smartphone app, though its standout Range Relay feature shines most with a compatible Garmin watch." },
      { q: "Are both legal for tournament play?", a: "Yes—both include a way to disable slope/PlaysLike compensation for tournament-legal rounds." }
    ]
  },
  {
    slug: "flightscope-mevo-gen2-vs-rapsodo-mlm2pro",
    a: "flightscope-mevo-gen2",
    b: "rapsodo-mlm2pro",
    title: "FlightScope Mevo Gen2 vs. Rapsodo MLM2PRO",
    verdict: "Choose the FlightScope Mevo Gen2 if you want FlightScope's Fusion Tracking (3D Doppler radar + camera imaging) with 18+ data points and no mandatory annual subscription for core data. Choose the Rapsodo MLM2PRO if you want the lowest upfront cost around $550–$700 and built-in dual-angle Impact Vision swing video.",
    bestForA: [
      "Want core launch data and the free FS Golf app without a mandatory recurring annual fee",
      "Prefer optional one-time add-ons (Pro Package / Face Impact Location) instead of yearly subscriptions",
      "Looking for the successor to the Mevo+ with rechargeable battery and Fusion Tracking"
    ],
    bestForB: [
      "Want the lowest upfront hardware cost among dual-camera + radar portable monitors",
      "Value built-in Impact Vision swing video replay and measured indoor spin with RPT balls",
      "Comfortable factoring in the $199.99/yr Rapsodo Premium Membership for full sim play"
    ],
    rows: [
      ["Tracking Technology", "Fusion Tracking (3D Doppler Radar + Camera Imaging)", "Dual Optical Cameras + Doppler Radar"],
      ["Placement & Indoor Depth", "Behind ball (~16–20 ft indoor depth)", "Behind ball (~16–20 ft indoor depth)"],
      ["Indoor / Outdoor Use", "Indoor & Outdoor (rechargeable battery)", "Indoor & Outdoor (rechargeable battery)"],
      ["Core Data & App", "18+ data parameters; free FS Golf app", "13+ metrics + Impact Vision swing video"],
      ["Software & Subscriptions", "No required subscription; optional one-time Pro Package ($699) & Face Impact ($350)", "Premium Membership $199.99/yr after 21-day trial for sim & 3rd-party apps (E6, Awesome Golf)"]
    ],
    faqs: [
      { q: "Does the FlightScope Mevo Gen2 require an annual subscription?", a: "No. Core shot data and the FS Golf app are included without a mandatory yearly fee. Optional upgrades like the Pro Package and Face Impact Location are sold as one-time add-ons." },
      { q: "Which costs less over 3 years: Mevo Gen2 or MLM2PRO?", a: "The MLM2PRO has a much lower upfront price, but adding 3 years of Rapsodo's $199.99/yr Premium Membership narrows the gap significantly. Use our True 3-Year Cost Calculator to compare exact totals." },
      { q: "How much indoor room depth do both launch monitors need?", a: "Both sit behind the golfer using radar, so plan for roughly 16–20 ft of total indoor room depth (about 8 ft behind the ball plus 8–10 ft of ball flight to the net or screen)." }
    ]
  },
  {
    slug: "garmin-approach-s70-vs-bushnell-ion-elite",
    a: "garmin-approach-s70",
    b: "bushnell-ion-elite",
    title: "Garmin Approach S70 vs. Bushnell iON Elite",
    verdict: "Choose the Garmin Approach S70 if you want a flagship AMOLED touchscreen golf smartwatch with PlaysLike distances, automatic shot detection, and 43,000+ CourseView maps. Choose the Bushnell iON Elite if you want Bushnell's patented Slope distances and 38,000+ preloaded courses at roughly a quarter of the price with zero subscriptions.",
    bestForA: [
      "Want a bright AMOLED display with full-color CourseView maps and everyday smartwatch features",
      "Already use Garmin Golf rangefinders, sensors, or launch monitors",
      "Want automatic shot detection and optional Green Contour Data via Garmin Golf membership"
    ],
    bestForB: [
      "Want a dedicated golf GPS watch under $200 with Bushnell's patented Slope technology",
      "Prefer simple front/center/back yardages, HoleView, and Shot Planning out of the box",
      "Want zero recurring membership fees for slope-compensated distances"
    ],
    rows: [
      ["Display", "AMOLED color touchscreen (42mm or 47mm)", "Color touchscreen"],
      ["Preloaded Courses", "43,000+ worldwide CourseView maps", "38,000+ worldwide courses"],
      ["Slope / Elevation", "PlaysLike Distance (elevation & conditions)", "Bushnell patented Slope-compensated distances"],
      ["Key Golf Features", "Automatic shot detection, Virtual Caddie, smartwatch apps", "Front/center/back yardages, HoleView & Shot Planning"],
      ["Optional Subscription", "Green Contour Data via Garmin Golf ($9.99/mo+)", "None required for core GPS & Slope"]
    ],
    faqs: [
      { q: "Does the Bushnell iON Elite require a monthly subscription?", a: "No. Front/center/back yardages, HoleView, Shot Planning, and Bushnell's patented Slope distances work out of the box with no recurring fee." },
      { q: "Is the Garmin Approach S70 worth the price jump over the iON Elite?", a: "If you want an AMOLED screen, full-color hole maps, automatic shot tracking, and an everyday fitness/smartwatch, the S70 justifies its higher price. If you strictly want fast, accurate GPS yardages with slope on the course, the iON Elite delivers tremendous value." },
      { q: "What sizes does the Garmin Approach S70 come in?", a: "The Approach S70 is offered in 42mm and 47mm case sizes, and retailer pricing can vary by size and colorway." }
    ]
  },
  {
    slug: "skytrak-st-max-vs-bushnell-launch-pro",
    a: "skytrak-st-max",
    b: "bushnell-launch-pro",
    title: "SkyTrak ST MAX vs. Bushnell Launch Pro",
    verdict: "Choose the SkyTrak ST MAX if you want a lower upfront hardware price and lower annual membership tiers starting around $99.99/yr. Choose the Bushnell Launch Pro (Circle B Edition) if you want Foresight's 3-camera photometric engine, a built-in daylight display for range work, and access to the FSX/GSPro ecosystem.",
    bestForA: [
      "Want a lower verified hardware price plus promotional 1-year Foresight Course Play bundles",
      "Prefer lower-cost annual software memberships (from ~$99.99/yr)",
      "Want dual Doppler radar + photometric tracking in a side-mounted indoor/outdoor unit"
    ],
    bestForB: [
      "Want Foresight's 3-camera photometric ball and club data with instant shot registration",
      "Value a built-in daylight-readable display for range sessions without a tablet or phone",
      "Plan to run Foresight FSX or GSPro (via Gold tier) in a dedicated home simulator"
    ],
    rows: [
      ["Tracking Technology", "Dual Doppler Radar + Photometric Cameras", "3-Camera Photometric (Foresight engine)"],
      ["Built-in Display", "No (connects to PC / tablet)", "Yes (compact daylight-readable data screen)"],
      ["Indoor / Outdoor Use", "Indoor & Outdoor", "Indoor & Outdoor (battery powered)"],
      ["Min. Indoor Room Depth", "~12–14 ft (side-mounted)", "~12–14 ft (side-mounted)"],
      ["Software Subscriptions", "SkyTrak memberships from ~$99.99/yr (promos often include 1 yr Course Play)", "Foresight+ Free, Silver ($199/yr), Gold ($599/yr; required for GSPro at $250/yr)"]
    ],
    faqs: [
      { q: "Which has lower ongoing software costs: SkyTrak ST MAX or Bushnell Launch Pro?", a: "SkyTrak ST MAX is significantly cheaper to run year to year, with memberships starting around $99.99/yr. Bushnell Launch Pro requires the $599/yr Gold subscription to unlock GSPro ($250/yr) and full third-party sim play." },
      { q: "Do both fit in a standard garage or basement?", a: "Yes. Both sit beside the golf ball rather than behind it, so ~12–14 ft of depth is usually enough instead of the 16–20 ft needed by rear radar units." },
      { q: "Does the Bushnell Launch Pro measure club data?", a: "Yes. Bushnell describes the Circle B Edition Launch Pro as capturing both ball and club data using its 3-camera photometric system (note: older ball-data-only listings exist on some marketplaces—always verify the exact edition before buying)." }
    ]
  },
  {
    slug: "garmin-approach-r50-vs-uneekor-eye-mini",
    a: "garmin-approach-r50",
    b: "uneekor-eye-mini",
    title: "Garmin Approach R50 vs. Uneekor EYE MINI",
    verdict: "Choose the Garmin Approach R50 if you want a standalone all-in-one simulator with a built-in 10-inch touchscreen and direct HDMI output—no gaming PC required. Choose the Uneekor EYE MINI if you already have (or plan to buy) a simulator PC and want Uneekor's portable photometric accuracy at a major verified discount.",
    bestForA: [
      "Want plug-and-play Home Tee Hero simulator play on a projector or TV with zero external PC",
      "Love having a built-in 10-inch color touchscreen right beside the hitting mat",
      "Want simple $99.99/yr Garmin Golf membership for 43,000+ courses (practice works without a sub)"
    ],
    bestForB: [
      "Want to save roughly $2,000 upfront during verified EYE MINI discounts",
      "Already own a Windows gaming PC and want Uneekor View, putting analysis, and GSPro access",
      "Prefer a compact built-in display for outdoor range sessions with Wi-Fi + battery portability"
    ],
    rows: [
      ["Tracking Technology", "3-Camera High-Speed Photometric", "Dual High-Speed Photometric Cameras"],
      ["Built-in Screen", "10-inch color touchscreen (runs sim standalone)", "Compact built-in data display"],
      ["PC Required for Sim?", "No (built-in Home Tee Hero + HDMI out)", "Yes (PC or iPad for simulator play)"],
      ["Indoor / Outdoor Use", "Indoor & Outdoor (battery powered)", "Indoor & Outdoor (Wi-Fi + battery powered)"],
      ["Software & Subscriptions", "Practice & impact video free; Garmin Golf $9.99/mo or $99.99/yr for Home Tee Hero", "Uneekor View included; Pro/Champion tier for GSPro & 3rd-party sim software"]
    ],
    faqs: [
      { q: "Can I use the Garmin Approach R50 without a subscription?", a: "Yes. Practice mode, shot data, and impact video work without a subscription. A Garmin Golf membership ($9.99/mo or $99.99/yr) is only required for Home Tee Hero's 43,000+ virtual courses." },
      { q: "Does the Uneekor EYE MINI work outdoors on the driving range?", a: "Yes. Unlike the indoor-only EYE MINI LITE, the standard Uneekor EYE MINI is battery powered with Wi-Fi and a compact built-in screen for outdoor range use." },
      { q: "Which requires a gaming PC?", a: "The Uneekor EYE MINI needs a PC for full simulator software like GSPro, whereas the Garmin Approach R50 can run Home Tee Hero directly on the unit and output to a projector or TV via HDMI." }
    ]
  },
  {
    slug: "garmin-approach-z30-vs-bushnell-tour-v6-shift",
    a: "garmin-approach-z30",
    b: "bushnell-tour-v6-shift",
    title: "Garmin Approach Z30 vs. Bushnell Tour V6 Shift",
    verdict: "Choose the Garmin Approach Z30 if you wear a Garmin golf watch or use the Garmin Golf app and want Range Relay to beam ranged pin distances straight to your wrist. Choose the Bushnell Tour V6 Shift if you prefer Bushnell's physical Slope-Switch, PinSeeker with Visual JOLT, and can catch remaining stock before it sells out.",
    bestForA: [
      "Already wear a Garmin Approach watch and want Range Relay integration",
      "Want 6x magnification, up to 400-yard flag ranging, and PlaysLike Distance in a current model",
      "Prefer full ongoing manufacturer availability and warranty support"
    ],
    bestForB: [
      "Prefer Bushnell's Tour-trusted Slope formula with a tactile physical Slope-Switch for tournaments",
      "Love PinSeeker with Visual JOLT and the built-in BITE magnetic cart mount",
      "Spot a verified discount on remaining retail inventory (Bushnell now lists V6 Shift as discontinued)"
    ],
    rows: [
      ["Magnification", "6x", "6x"],
      ["Slope Technology", "PlaysLike Distance (tournament mode supported)", "Patented Slope with physical Slope-Switch (USGA legal when off)"],
      ["Standout Feature", "Range Relay (syncs ranged distance to Garmin watch/app)", "PinSeeker with Visual JOLT"],
      ["Cart Mount", "Built-in magnetic cart mount", "BITE magnetic cart mount"],
      ["Availability Note", "Current model across authorized retailers", "Listed as discontinued on Bushnell.com; limited remaining retail stock"]
    ],
    faqs: [
      { q: "Is the Bushnell Tour V6 Shift discontinued?", a: "Yes. Bushnell's official product page lists the Tour V6 Shift as discontinued (replaced by the Tour V7 Shift), though limited retail inventory still appears at retailers like Amazon." },
      { q: "Does the Garmin Approach Z30 work without a Garmin watch?", a: "Yes. It works as a standalone 6x laser rangefinder with PlaysLike Distance and magnetic cart mount, and pairs with the Garmin Golf app even if you do not wear a Garmin watch." },
      { q: "Are both rangefinders legal for tournament play?", a: "Yes. Both allow disabling slope/PlaysLike compensation so the unit conforms to USGA rules for tournament rounds." }
    ]
  }
];

// ---------- layout ----------
const NAV = [
  ["", "Deal Tracker"],
  ["simulators/", "Home Simulators"],
  ["range-golf-tech/", "Range & Golf Tech"],
  ["compare/", "Compare"],
  ["tools/", "Tools"],
  ["guides/", "Guides"],
  ["about/", "About"]
];

// Subtle reader-supported note placed right after the hero, before the first affiliate link.
function placeDisclosure(body, prefix) {
  const note = `
    <p class="disclosure-note wrap" role="note" aria-label="Affiliate disclosure">Reader-supported: we may earn a commission from qualifying purchases at no extra cost to you. <a href="${prefix}affiliate-disclosure/">Disclosure</a></p>`;
  const m = body.match(/^\s*<section class="(?:page-)?hero"[\s\S]*?<\/section>/);
  if (!m) return note + "\n" + body;
  return body.slice(0, m[0].length) + note + body.slice(m[0].length);
}


// Optional SEO overrides (seoTitle / seoDescription) with live offer tokens.
// Supported tokens: {bestPrice} {bestRetailer} {retailerCount} {wasPrice} {savings} {pct} {checked} {name} {productCount}
function seoTokenMap(p = null) {
  const best = p ? bestOffer(p) : null;
  const was = best && best.was && best.price != null && best.was > best.price ? best.was : null;
  const retailersSeen = new Set();
  for (const prod of products) for (const o of prod.offers) retailersSeen.add(o.retailer);
  return {
    name: p ? p.name : "",
    bestPrice: best ? money(best.price) : "",
    bestRetailer: best ? rname(best.retailer) : "",
    retailerCount: p ? String(p.offers.length) : String(retailersSeen.size),
    wasPrice: was != null ? money(was) : "",
    savings: was != null ? money(was - best.price) : "",
    pct: was != null ? String(pct(best)) : "",
    checked: CHECKED,
    productCount: String(products.length)
  };
}
function fillSeo(template, tokens) {
  if (!template) return null;
  let missing = false;
  const out = String(template).replace(/\{(\w+)\}/g, (_, key) => {
    const v = tokens[key];
    if (v == null || v === "") { missing = true; return ""; }
    return v;
  });
  return missing ? null : out;
}
function seoText(template, fallback, tokens) {
  return fillSeo(template, tokens) || fallback;
}

function layout({ title, description, canonical, prefix, current, body, jsonld = [], ogType = "website", extraFooter = "" }) {
  const nav = NAV.map(([href, label]) => {
    const cur = current === href ? ' aria-current="page"' : "";
    return `<li><a href="${prefix}${href}"${cur}>${label}</a></li>`;
  }).join("");
  const ld = jsonld.map((obj) => `<script type="application/ld+json">${JSON.stringify(obj)}</script>`).join("\n  ");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <link rel="canonical" href="${SITE}${canonical}">
  <meta name="robots" content="index, follow, max-image-preview:large">
  <meta property="og:type" content="${ogType}">
  <meta property="og:site_name" content="Golf Sim Tracker">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${SITE}${canonical}">
  <meta property="og:image" content="https://golfsimtracker.com/og-card.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="https://golfsimtracker.com/og-card.png">
  <meta name="theme-color" content="#0F3D2E">
  <link rel="icon" href="${prefix}favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="${prefix}assets/css/styles.css?v=${ASSET_V.css}">
  ${ld}
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="site-header">
    <div class="wrap">
      <a class="brand" href="${prefix || "./"}"><img src="${prefix}assets/logo.svg" alt="" width="34" height="34"><span>Golf Sim <em>Tracker</em></span></a>
      <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav">Menu</button>
      <nav class="site-nav" id="site-nav" aria-label="Primary">
        <ul>${nav}</ul>
      </nav>
    </div>
  </header>
  <main id="main">
${placeDisclosure(body, prefix)}
  </main>
  ${extraFooter}
  <footer class="site-footer">
    <div class="wrap">
      <div class="footer-grid">
        <div>
          <h2>Golf Sim Tracker</h2>
          <p>Independent price tracking for home golf simulators, launch monitors and golf tech. Prices are checked on retailer pages and dated. Prices and availability change often, so confirm live pricing on the retailer's page before purchasing.</p>
        </div>
        <div>
          <h2>Explore</h2>
          <ul>
            <li><a href="${prefix || "./"}">Deal Tracker</a></li>
            <li><a href="${prefix}simulators/">Home Simulators &amp; Launch Monitors</a></li>
            <li><a href="${prefix}range-golf-tech/">Range &amp; Golf Tech</a></li>
            <li><a href="${prefix}compare/">Head-to-Head Comparisons</a></li>
            <li><a href="${prefix}guides/best-home-golf-simulators-2026/">Best Home Golf Simulators (2026–2027)</a></li>
            <li><a href="${prefix}guides/launch-monitor-deals-comparison/">Launch Monitor Deals Comparison</a></li>
            <li><a href="${prefix}guides/best-garage-golf-simulator-setups-2027/">Garage Simulator Setups by Budget</a></li>
            <li><a href="${prefix}guides/best-basement-golf-simulator-low-ceilings/">Basement &amp; Low-Ceiling Simulators</a></li>
            <li><a href="${prefix}guides/best-golf-gps-watches-wearable-tech-2027/">Best Golf GPS Watches &amp; Wearables</a></li>
            <li><a href="${prefix}range-golf-tech/#cat-wearable">Wearable Golf Tech Deals</a></li>
            <li><a href="${prefix}guides/">All Buying Guides</a></li>
          </ul>
        </div>
        <div>
          <h2>Calculators</h2>
          <ul>
            <li><a href="${prefix}tools/">All Golf Sim Tools</a></li>
            <li><a href="${prefix}tools/room-size-calculator/">Room Size &amp; Space Fit Calculator</a></li>
            <li><a href="${prefix}tools/total-cost-calculator/">True 3-Year Cost Calculator</a></li>
          </ul>
        </div>
        <div>
          <h2>Site &amp; Compliance</h2>
          <ul>
            <li><a href="${prefix}about/">About &amp; Verification Methodology</a></li>
            <li><a href="${prefix}affiliate-disclosure/">Affiliate Disclosure</a></li>
            <li><a href="${prefix}privacy/">Privacy Policy</a></li>
          </ul>
        </div>
      </div>
      <div class="footer-disclosure">
        <p><strong>Affiliate transparency:</strong> ${esc(A.disclosureShort)} Amazon links on this site use our Amazon Associates tracking ID. Non-Amazon retailer links route through clean site redirects and remain direct until each program approves the site. Our prices and rankings are never influenced by commissions. See the <a href="${prefix}affiliate-disclosure/">affiliate disclosure</a>.</p>
        <p>As an Amazon Associate I earn from qualifying purchases.</p>
        <p>&copy; 2026–2027 Golf Sim Tracker &middot; golfsimtracker.com &middot; Prices checked ${CHECKED} EST</p>
      </div>
    </div>
  </footer>
  <script src="${prefix}data/products.js?v=${ASSET_V.products}" defer></script>
  <script src="${prefix}data/affiliates.js?v=${ASSET_V.affiliates}" defer></script>
  <script src="${prefix}assets/js/site.js?v=${ASSET_V.js}" defer></script>
</body>
</html>
`;
}

function crumbs(prefix, items) {
  const parts = [`<a href="${prefix || "./"}">Home</a>`, ...items.map(([href, label]) => href ? `<a href="${prefix}${href}">${esc(label)}</a>` : `<span aria-current="page">${esc(label)}</span>`)];
  return `<nav class="breadcrumbs" aria-label="Breadcrumb">${parts.join(" &rsaquo; ")}</nav>`;
}
function breadcrumbLd(items) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE + "/" },
      ...items.map(([href, label], i) => ({ "@type": "ListItem", position: i + 2, name: label, item: SITE + "/" + href }))
    ]
  };
}
function faqLd(faqs) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a }
    }))
  };
}
function faqBlock(faqs) {
  return `<div class="faq">${faqs.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join("")}</div>`;
}
function itemListLd(name, list, baseUrl) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    numberOfItems: list.length,
    itemListElement: list.slice(0, 25).map((p, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: p.name,
      url: `${SITE}/products/${p.slug}/`
    }))
  };
}

// ---------- components ----------
function priceHistoryCard(p) {
  const pts = (HISTORY.products && HISTORY.products[p.slug]) ? HISTORY.products[p.slug] : [];
  const best = bestOffer(p);
  const snapshots = pts.length ? pts : (best ? [{ date: CHECKED_ISO, price: best.price, retailer: best.retailer, was: best.was ?? null }] : []);
  if (!snapshots.length) return "";

  const latest = snapshots[snapshots.length - 1];
  const minPrice = Math.min(...snapshots.map((s) => s.price));
  const maxPrice = Math.max(...snapshots.map((s) => s.price));
  const isAtLow = snapshots.length >= 2 && latest.price <= minPrice;

  let svgHtml = "";
  if (snapshots.length === 1) {
    // Clean baseline graphic for single verified snapshot
    svgHtml = `<svg viewBox="0 0 560 90" width="100%" height="90" role="img" aria-label="Verified baseline price ${money(latest.price)} on ${CHECKED}">
      <line x1="40" y1="54" x2="520" y2="54" stroke="#C6D2CC" stroke-width="2" stroke-dasharray="6 5" />
      <circle cx="96" cy="54" r="7" fill="#0F3D2E" stroke="#E3B341" stroke-width="3" />
      <text x="96" y="30" text-anchor="middle" font-size="13" font-weight="700" fill="#0F3D2E">${money(latest.price)}</text>
      <text x="96" y="78" text-anchor="middle" font-size="11" fill="#506059">${esc(latest.date)}</text>
      <text x="330" y="42" text-anchor="middle" font-size="11" fill="#506059">Tracked twice weekly (Tuesdays &amp; Fridays)</text>
    </svg>`;
  } else {
    // Multi-point inline SVG sparkline
    const w = 560, h = 110, padX = 44, padY = 22;
    const span = Math.max(1, maxPrice - minPrice);
    const coords = snapshots.map((s, i) => {
      const x = padX + (i / (snapshots.length - 1)) * (w - padX * 2);
      const y = h - padY - ((s.price - minPrice) / span) * (h - padY * 2);
      return { x: Math.round(x), y: Math.round(y), s };
    });
    const pathD = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x} ${c.y}`).join(" ");
    const dots = coords.map((c) => `<circle cx="${c.x}" cy="${c.y}" r="4.5" fill="#0F3D2E" stroke="#fff" stroke-width="2"><title>${c.s.date}: ${money(c.s.price)}</title></circle>`).join("");
    svgHtml = `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="90-day price history sparkline from ${money(minPrice)} to ${money(maxPrice)}">
      <line x1="${padX}" y1="${padY}" x2="${w - padX}" y2="${padY}" stroke="#DFE6E2" stroke-width="1" />
      <line x1="${padX}" y1="${h - padY}" x2="${w - padX}" y2="${h - padY}" stroke="#DFE6E2" stroke-width="1" />
      <path d="${pathD}" fill="none" stroke="#0F3D2E" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
      ${dots}
      <text x="${padX}" y="14" font-size="11" fill="#506059">High: ${money(maxPrice)}</text>
      <text x="${w - padX}" y="14" text-anchor="end" font-size="11" font-weight="700" fill="#0F3D2E">Low: ${money(minPrice)}</text>
      <text x="${padX}" y="${h - 4}" font-size="10" fill="#506059">${esc(snapshots[0].date)}</text>
      <text x="${w - padX}" y="${h - 4}" text-anchor="end" font-size="10" fill="#506059">${esc(latest.date)}</text>
    </svg>`;
  }

  return `<section class="history-card" aria-labelledby="history-h">
    <div class="history-head">
      <div>
        <p class="kicker">90-Day Price History</p>
        <h2 id="history-h" style="margin:0;font-size:1.25rem">Tracked price baseline &amp; trend</h2>
      </div>
      ${isAtLow ? '<span class="badge badge-best">All-Time Low · Lowest Tracked Price</span>' : '<span class="badge badge-neutral">Twice-weekly tracking active</span>'}
    </div>
    <div class="history-svg-wrap">${svgHtml}</div>
    <p class="history-meta">${snapshots.length === 1
      ? `Verified baseline: <strong>${money(latest.price)}</strong> at ${esc(rname(latest.retailer))} on ${CHECKED} — tracked twice weekly on Tuesdays &amp; Fridays. Future price checks automatically plot on this chart.`
      : `Tracking ${snapshots.length} verified price snapshots (Low: ${money(minPrice)} · High: ${money(maxPrice)} · Latest: ${money(latest.price)} on ${esc(latest.date)}).`
    }</p>
  </section>`;
}

function retailerCards(p) {
  const sorted = sortOffers(p);
  const best = bestOffer(p);
  return `<div class="retailer-cards">${sorted.map((o, idx) => {
    const isBest = o === best && available(o);
    const isOut = !available(o);
    const dropPct = pct(o);
    const savAmt = savings(o);
    const chips = [
      retailerTypeChip(o.retailer),
      `Verified ${CHECKED}`
    ];
    if (isBest && SPECIALTY.has(o.retailer) && o.price >= 500) chips.unshift("30-Day Specialty Priority");
    if (o.from) chips.push("Configurable Kit");

    return `<article class="retailer-card${isBest ? " is-primary" : ""}${isOut ? " is-out" : ""}">
      <div>
        <div class="rc-name">
          <strong>${esc(rname(o.retailer))}</strong>
          ${isBest ? '<span class="badge badge-best">Best Verified Price</span>' : ""}
          ${dropPct && !isOut ? `<span class="badge badge-drop">${dropPct}% off &middot; Save ${money(savAmt)}</span>` : ""}
          ${stockLabel(o)}
        </div>
        ${o.note ? `<p class="note-small" style="margin:0 0 6px">${esc(o.note)}</p>` : ""}
        <div class="rc-meta">${chips.map((c) => `<span${c.includes("Priority") ? ' class="rc-priority"' : ""}>${esc(c)}</span>`).join(" &middot; ")}</div>
      </div>
      <div class="rc-right">
        <div class="price-row">
          ${o.was && dropPct && !isOut ? `<span class="was">${money(o.was)}</span>` : ""}
          <span class="price">${o.from && o.price != null ? "From " : ""}${money(o.price)}</span>
        </div>
        ${!isOut
          ? `${out(o.retailer, p.slug, o.url, isBest ? "Check Deal at " + esc(rshort(o.retailer)) : "View at " + esc(rshort(o.retailer)), isBest ? "btn btn-cta" : "btn btn-cta btn-sm")}
             <p class="micro-copy">${retailerMicroCopy(o.retailer)}</p>`
          : '<span class="note-small">Currently unavailable at this retailer</span>'}
      </div>
    </article>`;
  }).join("")}</div>`;
}

function offerList(p, limit = 4) {
  const best = bestOffer(p);
  const sorted = sortOffers(p);
  return `<ul class="offers">${sorted.slice(0, limit).map((o) => `<li class="${o === best ? "is-best" : ""}${available(o) ? "" : " unavailable"}">
        <span class="r">${esc(rshort(o.retailer))}</span>
        <span class="p">${o.was && pct(o) && available(o) ? `<span class="was">${money(o.was)}</span>` : ""}<b>${o.from && o.price != null ? "From " : ""}${money(o.price)}</b>${stockLabel(o)}${available(o) ? out(o.retailer, p.slug, o.url, "Check", "btn btn-cta btn-sm") : ""}</span>
      </li>`).join("")}</ul>`;
}

function dealCard(p, prefix) {
  const best = bestOffer(p);
  const drop = bestDrop(p);
  const href = productHref(p, prefix);
  const search = [p.name, p.brand, categories[p.category], ...p.offers.map((o) => rname(o.retailer))].join(" ");
  const dropBadge = drop ? `<span class="badge badge-drop">${pct(drop)}% off &middot; save ${money(savings(drop))}</span>` : "";
  return `<article class="deal" data-lanes="${p.lanes.join(" ")}" data-spaces="${productSpaces(p)}" data-category="${p.category}" data-retailers="${[...new Set(p.offers.filter(available).map((o) => o.retailer))].join(" ")}" data-price="${best ? best.price : ""}" data-pct="${drop ? pct(drop) : 0}" data-savings="${drop ? savings(drop) : 0}" data-name="${esc(p.name)}" data-search="${esc(search)}">
      ${productPhoto(p, prefix)}
      <div class="deal-top">
        <div class="deal-meta"><span class="cat">${esc(categories[p.category])}</span>${dropBadge}</div>
        <h3><a href="${href}">${esc(p.name)}</a></h3>
        <p class="deal-summary">${esc(p.summary)}</p>
      </div>
      ${offerList(p, 3)}
      <div class="deal-foot">
        <a class="btn btn-outline btn-sm" href="${href}">All ${p.offers.length} offer${p.offers.length === 1 ? "" : "s"} &amp; history</a>
        ${best ? out(best.retailer, p.slug, best.url, "Check Deal", "btn btn-cta btn-sm") : ""}
      </div>
      ${best && best.retailer === "amazon" ? `<p class="micro-copy">Amazon price as of ${CHECKED} EST</p>` : ""}
    </article>`;
}

function comparisonTable(p, prefix) {
  const sorted = sortOffers(p);
  const best = bestOffer(p);
  const href = productHref(p, prefix);
  const rows = sorted.map((o) => {
    const isBest = o === best && available(o);
    const dPct = pct(o);
    const savAmt = savings(o);
    return `<tr>
      <td data-label="Retailer"><strong>${esc(rname(o.retailer))}</strong>${isBest ? ' <span class="badge badge-best">Best</span>' : ""}${stockLabel(o)}${o.retailer === "amazon" ? `<div class="micro-copy">Price as of ${CHECKED} EST</div>` : ""}</td>
      <td class="num" data-label="Price"><strong>${o.from && o.price != null ? "From " : ""}${money(o.price)}</strong></td>
      <td class="num" data-label="Regular / list">${o.was ? money(o.was) : "—"}</td>
      <td class="num" data-label="Savings">${dPct && available(o) ? `<span class="badge badge-drop">-${dPct}% (${money(savAmt)})</span>` : "—"}</td>
      <td class="num" data-label="Link">${available(o) ? out(o.retailer, p.slug, o.url, "Check at " + esc(rshort(o.retailer)), "btn btn-cta btn-sm") : "—"}</td>
    </tr>`;
  }).join("");
  return `<article class="comp" id="${p.slug}">
      <div class="comp-head">
        ${productPhoto(p, prefix)}
        <div class="comp-head-copy">
          <h3><a href="${href}">${esc(p.name)}</a></h3>
          <p class="note-small" style="margin:2px 0 0">${esc(p.summary)}</p>
        </div>
        <a class="btn btn-outline btn-sm" href="${href}">Full product page &amp; price history</a>
      </div>
      <div class="table-wrap"><table><thead><tr><th>Retailer</th><th class="num">Price</th><th class="num">Regular / list</th><th class="num">Savings</th><th class="num">Action</th></tr></thead><tbody>${rows}</tbody></table></div>
    </article>`;
}

// ---------- pages ----------
function homePage() {
  const prefix = "";
  const sorted = products.slice().sort((a, b) => {
    const da = bestDrop(a), db = bestDrop(b);
    return (db ? pct(db) : 0) - (da ? pct(da) : 0) || (db ? savings(db) : 0) - (da ? savings(da) : 0);
  });
  const offerCount = products.reduce((n, p) => n + p.offers.length, 0);
  const dropCount = products.filter((p) => bestDrop(p)).length;

  // Top 3 Verified Drops Today (by biggest verified dollar savings)
  const top3 = products
    .map((p) => {
      const d = bestDrop(p);
      return d ? { p, d, sav: savings(d), pct: pct(d) } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.sav - a.sav)
    .slice(0, 3);

  const top3Html = top3.map(({ p, d, sav, pct: dp }) => `<article class="top-drop-card">
      <div class="top-drop-head">
        <span class="badge badge-drop">Save ${money(sav)} (${dp}% off)</span>
        <span class="note-small">${esc(rshort(d.retailer))}</span>
      </div>
      <div class="top-drop-thumb">${productPhoto(p, prefix)}</div>
      <a class="top-drop-title" href="${productHref(p, prefix)}">${esc(p.name)}</a>
      <div class="top-drop-price">
        <span class="price">${d.from ? "From " : ""}${money(d.price)}</span>
        <span class="was">${money(d.was)}</span>
      </div>
      <div class="top-drop-actions">
        ${out(d.retailer, p.slug, d.url, "Check Deal", "btn btn-cta btn-sm")}
        <a class="btn btn-outline btn-sm" href="${productHref(p, prefix)}">Compare Prices</a>
      </div>
    </article>`).join("");

  const spot = top3[0];
  const spotlightHtml = spot ? `<aside class="hero-spotlight" aria-label="Biggest verified price drop today">
          <div class="hero-spotlight-top">
            <span class="hero-spotlight-kicker">Biggest Verified Drop</span>
            <span class="badge badge-drop">Save ${money(spot.sav)} (${spot.pct}% off)</span>
          </div>
          ${productPhoto(spot.p, prefix, { eager: true })}
          <a class="hero-spotlight-title" href="${productHref(spot.p, prefix)}">${esc(spot.p.name)}</a>
          <div class="hero-spotlight-price">
            <span class="price">${spot.d.from ? "From " : ""}${money(spot.d.price)}</span>
            <span class="was">${money(spot.d.was)}</span>
            <span class="note-small">at ${esc(rshort(spot.d.retailer))}</span>
          </div>
          <div class="hero-spotlight-actions">
            <a class="btn btn-cta btn-sm" href="${productHref(spot.p, prefix)}">See Verified Deal &rarr;</a>
            <a class="btn btn-outline btn-sm" href="#top-drops-h">Top 3 Drops</a>
          </div>
        </aside>` : "";

  const catOptions = Object.entries(categories).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("");
  const retOptions = Object.values(retailers).map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join("");

  const body = `    <section class="hero">
      <div class="wrap">
        <div class="hero-grid">
          <div>
            <span class="eyebrow"><span class="dot" aria-hidden="true"></span>Prices Verified ${CHECKED} EST &middot; Checked Every Tue &amp; Fri</span>
            <h1>Home Golf Simulator &amp; Launch Monitor Deal Tracker</h1>
            <p class="lede">Side-by-side verified prices across 6 golf simulator and golf tech retailers. Compare launch monitors, turnkey studio packages, enclosures, mats, projectors, and wearable golf tech—with transparent price history.</p>
            <div class="hero-actions">
              <a class="btn btn-gold" href="#tracker">Browse All ${products.length} Deals</a>
              <a class="btn btn-ghost" href="#setup-h">Find My Setup</a>
            </div>
            <div class="hero-quick" aria-label="Quick tools and categories">
              <a href="tools/room-size-calculator/">Room Size Calculator</a>
              <a href="tools/total-cost-calculator/">3-Year Cost Calculator</a>
              <a href="compare/">Head-to-Head Comparisons</a>
              <a href="range-golf-tech/#cat-wearable">Wearable Golf Tech</a>
            </div>
            <div class="hero-stats">
              <div class="stat"><b>${products.length}</b><span>Tracked products</span></div>
              <div class="stat"><b>${offerCount}</b><span>Verified prices</span></div>
              <div class="stat"><b>${dropCount}</b><span>Active price drops</span></div>
              <div class="stat"><b>6</b><span>Retailers compared</span></div>
            </div>
          </div>
          ${spotlightHtml}
        </div>
      </div>
    </section>

    <div class="trust-bar" aria-label="Verification standards">
      <div class="wrap">
        <ul class="trust-items">
          <li><span class="trust-dot" aria-hidden="true"></span>Prices verified every Tuesday &amp; Friday</li>
          <li><span class="trust-dot" aria-hidden="true"></span>6 specialty &amp; major retailers compared</li>
          <li><span class="trust-dot" aria-hidden="true"></span>100% independent, non-sponsored rankings</li>
          <li><span class="trust-dot" aria-hidden="true"></span>Direct checkout on official retailer sites</li>
        </ul>
      </div>
    </div>

    <section class="top-drops-strip" aria-labelledby="top-drops-h">
      <div class="wrap">
        <div class="section-head" style="margin-bottom:12px">
          <div>
            <p class="kicker">Biggest verified savings right now</p>
            <h2 id="top-drops-h" style="margin:0;font-size:1.35rem">Top 3 Verified Drops Today</h2>
          </div>
          <p>Checked ${CHECKED} EST &middot; <a href="guides/launch-monitor-deals-comparison/">See full discount ranking &rarr;</a></p>
        </div>
        <div class="top-drops-grid">${top3Html}</div>
      </div>
    </section>

    <section class="section section-tight" aria-labelledby="setup-h">
      <div class="wrap">
        <div class="setup-finder">
          <div class="setup-finder-head">
            <div>
              <p class="kicker">2-Click Shortlist</p>
              <h2 id="setup-h" style="margin:0;font-size:1.3rem">Find Your Setup</h2>
            </div>
            <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
              <strong id="setup-match-count" style="color:var(--green)">${products.length} matching products</strong>
              <button type="button" id="setup-reset" class="btn btn-outline btn-sm">Reset</button>
            </div>
          </div>
          <div class="setup-finder-grid">
            <div class="setup-step">
              <label>1. Pick your budget tier</label>
              <div class="setup-pills" role="group" aria-label="Budget tier">
                <button type="button" class="setup-pill" data-setup-budget="u1000" aria-pressed="false">Under $1k</button>
                <button type="button" class="setup-pill" data-setup-budget="1k-3k" aria-pressed="false">$1k–$3k</button>
                <button type="button" class="setup-pill" data-setup-budget="3k-7k" aria-pressed="false">$3k–$7k</button>
                <button type="button" class="setup-pill" data-setup-budget="7k+" aria-pressed="false">$7k+</button>
              </div>
            </div>
            <div class="setup-step">
              <label>2. Pick your space or use</label>
              <div class="setup-pills" role="group" aria-label="Space or use">
                <button type="button" class="setup-pill" data-setup-space="full-sim" aria-pressed="false">Garage / Basement Full Sim</button>
                <button type="button" class="setup-pill" data-setup-space="compact" aria-pressed="false">Compact Indoor</button>
                <button type="button" class="setup-pill" data-setup-space="outdoor" aria-pressed="false">Outdoor Range Tech</button>
              </div>
            </div>
          </div>
          <div class="setup-footer">
            <span>Not sure if your ceiling height or room depth fits a radar or camera launch monitor?</span>
            <a class="btn btn-primary btn-sm" href="tools/room-size-calculator/">Open Room Size &amp; Space Fit Calculator &rarr;</a>
          </div>
        </div>
      </div>
    </section>

    <section class="section" id="tracker" aria-labelledby="tracker-h">
      <div class="wrap">
        <div class="section-head">
          <div><p class="kicker">Live verified catalog</p><h2 id="tracker-h">All Tracked Golf Simulator &amp; Golf Tech Deals</h2></div>
          <p>Every product has its own comparison page and price history.</p>
        </div>

        <div class="cat-jump" aria-label="Quick category links">
          <a href="simulators/#cat-launch-monitor">Launch Monitors</a>
          <a href="simulators/#cat-studio-package">Studio Packages</a>
          <a href="simulators/#cat-enclosure">Enclosures &amp; Screens</a>
          <a href="simulators/#cat-mat">Hitting Mats</a>
          <a href="simulators/#cat-projector">Sim Projectors</a>
          <a href="range-golf-tech/#cat-wearable">GPS Watches &amp; Wearables</a>
          <a href="range-golf-tech/#cat-rangefinder">Laser Rangefinders</a>
        </div>

        <div class="lane-switch" role="group" aria-label="Filter by lane">
          <button type="button" class="lane-btn" data-lane="all" aria-pressed="true">All (${products.length})</button>
          <button type="button" class="lane-btn" data-lane="sim" aria-pressed="false">Home Simulators (${products.filter((p) => p.lanes.includes("sim")).length})</button>
          <button type="button" class="lane-btn" data-lane="range" aria-pressed="false">Range &amp; Golf Tech (${products.filter((p) => p.lanes.includes("range")).length})</button>
        </div>

        <div class="filters">
          <div class="field"><label for="f-search">Search</label><input id="f-search" type="search" placeholder="SkyTrak, Uneekor, Garmin, BenQ..."></div>
          <div class="field"><label for="f-category">Category</label><select id="f-category"><option value="">All categories</option>${catOptions}</select></div>
          <div class="field"><label for="f-retailer">Retailer</label><select id="f-retailer"><option value="">All retailers</option>${retOptions}</select></div>
          <div class="field"><label for="f-sort">Sort by</label><select id="f-sort">
            <option value="pct">Biggest % drop</option>
            <option value="savings">Biggest $ savings</option>
            <option value="price-asc">Price: low to high</option>
            <option value="price-desc">Price: high to low</option>
            <option value="name">Name (A–Z)</option>
          </select></div>
          <button type="button" id="f-reset" class="btn btn-outline">Reset</button>
        </div>

        <div class="budget-chips" role="group" aria-label="Quick filters">
          <button type="button" class="chip chip-sale" id="f-drops-only" aria-pressed="false">Active Drops Only (${dropCount})</button>
          <button type="button" class="chip" data-budget="u1000" aria-pressed="false">Under $1,000</button>
          <button type="button" class="chip" data-budget="1k-3k" aria-pressed="false">$1,000–$3,000</button>
          <button type="button" class="chip" data-budget="3k-7k" aria-pressed="false">$3,000–$7,000</button>
          <button type="button" class="chip" data-budget="7k+" aria-pressed="false">$7,000+</button>
          <span class="result-count" id="result-count">Showing ${products.length} of ${products.length} products</span>
        </div>

        <div class="deal-grid" id="deal-grid">
          ${sorted.map((p) => dealCard(p, prefix)).join("\n          ")}
        </div>
        <p id="no-results" class="callout" hidden>No products match those filters. Try resetting the filters.</p>
      </div>
    </section>

    <section class="section section-tight" id="price-alerts" aria-labelledby="home-alert-h">
      <div class="wrap">
        <div class="alert-box" style="margin-top:0">
          <h2 id="home-alert-h">Free Price-Drop Email Alerts</h2>
          <p class="alert-sub">Pick any tracked launch monitor, simulator package, or golf tech item and we'll email you if its verified best price drops on a Tuesday or Friday check.</p>
          <form class="alert-form" data-alert-form method="post" action="/api/alerts/subscribe">
            <label class="sr-only" for="home-alert-prod">Choose a product</label>
            <select id="home-alert-prod" name="product_slug" required>
              ${sorted.map((p) => { const b = bestOffer(p); return `<option value="${esc(p.slug)}" data-name="${esc(p.name)}" data-price="${b ? b.price : ""}">${esc(p.name)}${b ? " (" + money(b.price) + ")" : ""}</option>`; }).join("")}
            </select>
            <label class="sr-only" for="home-alert-email">Email address</label>
            <input id="home-alert-email" name="email" type="email" required autocomplete="email" placeholder="you@example.com">
            <div class="alert-hp" aria-hidden="true">
              <label for="home-alert-hp">Website</label>
              <input id="home-alert-hp" name="website" type="text" tabindex="-1" autocomplete="off">
            </div>
            <button type="submit">Notify Me on Drops</button>
          </form>
          <p class="alert-msg" role="status" aria-live="polite"></p>
          <p class="alert-fine">Double opt-in &middot; Zero spam &middot; One-click unsubscribe &middot; <a href="privacy/">Privacy Policy</a></p>
        </div>
      </div>
    </section>

    <section class="section" aria-labelledby="compare-h">
      <div class="wrap">
        <div class="section-head">
          <div><p class="kicker">Head-to-Head Matchups</p><h2 id="compare-h">Popular Launch Monitor, Watch &amp; Rangefinder Comparisons</h2></div>
          <p><a href="compare/">View all ${COMPARISONS.length} comparisons &rarr;</a></p>
        </div>
        <div class="guide-cards">
          ${COMPARISONS.map((c) => {
            const ba = bestOffer(bySlug[c.a]), bb = bestOffer(bySlug[c.b]);
            return `<a class="guide-card" href="compare/${c.slug}/"><b>${esc(c.title)}</b><br><span>${money(ba?.price)} vs. ${money(bb?.price)} &middot; Side-by-side specs, room fit &amp; verified deals</span></a>`;
          }).join("")}
        </div>
      </div>
    </section>

    <section class="section" aria-labelledby="tools-guides-h">
      <div class="wrap">
        <div class="section-head">
          <div><p class="kicker">Interactive Tools &amp; Guides</p><h2 id="tools-guides-h">Plan Your Space, Budget &amp; Buying Strategy</h2></div>
        </div>
        <div class="guide-cards">
          <a class="guide-card" href="tools/room-size-calculator/"><b>Room Size &amp; Space Fit Calculator</b><br><span>Enter your ceiling height, width, and depth to see which camera or radar launch monitors and enclosures fit your room.</span></a>
          <a class="guide-card" href="tools/total-cost-calculator/"><b>True 3-Year Cost &amp; Subscription Calculator</b><br><span>Combine real hardware prices with estimated annual software subscriptions to see your true 3-year total.</span></a>
          <a class="guide-card" href="guides/best-home-golf-simulators-2026/"><b>Best Home Golf Simulators 2026</b><br><span>Price-first buying guide across budget, mid-range, and premium launch monitors and studio packages.</span></a>
          <a class="guide-card" href="guides/launch-monitor-deals-comparison/"><b>Launch Monitor Deals Comparison</b><br><span>Every tracked launch monitor ranked side by side by verified percentage and dollar discount.</span></a>
          <a class="guide-card" href="guides/best-garage-golf-simulator-setups-2027/"><b>Best Garage Golf Simulator Setups by Budget (2027)</b><br><span>Under $3K, $5K and $10K garage builds with verified prices and ceiling/width callouts.</span></a>
          <a class="guide-card" href="guides/best-basement-golf-simulator-low-ceilings/"><b>Best Basement &amp; Low-Ceiling Simulator Setups</b><br><span>8ft–9ft ceiling guide: radar vs. camera launch monitors, compact enclosures and short-throw projectors.</span></a>
          <a class="guide-card" href="guides/best-golf-gps-watches-wearable-tech-2027/"><b>Best Golf GPS Watches &amp; Wearable Golf Tech (2027)</b><br><span>GPS watches and wearable shot trackers compared with verified prices, battery and subscription notes.</span></a>
          <a class="guide-card" href="range-golf-tech/#cat-wearable"><b>Wearable Golf Tech Deals: GPS Watches &amp; Shot Trackers</b><br><span>Shop the wearable golf tech lineup on the Range &amp; Golf Tech tab, sorted by verified price.</span></a>
          <a class="guide-card" href="guides/"><b>All Buying Guides</b><br><span>Every Golf Sim Tracker guide in one place.</span></a>
        </div>
      </div>
    </section>`;

  write("index.html", layout({
    title: "Golf Sim Tracker | Golf Simulator & Launch Monitor Deals",
    description: seoText("Compare home golf simulator and launch monitor deals across {retailerCount} retailers. Verified prices, room fit and 3-year costs, plus GPS watch and rangefinder deals.", `Verified home golf simulator, launch monitor, and golf tech prices across 6 retailers. Compare ${products.length} products, room fit, 3-year costs, and price history. Checked ${CHECKED}.`, seoTokenMap()),
    canonical: "/", prefix, current: "", body,
    jsonld: [
      { "@context": "https://schema.org", "@type": "Organization", name: "Golf Sim Tracker", url: SITE + "/", logo: SITE + "/assets/logo.svg", description: "Independent twice-weekly price tracker for home golf simulators, launch monitors, and golf tech." },
      { "@context": "https://schema.org", "@type": "WebSite", name: "Golf Sim Tracker", url: SITE + "/", description: "Independent deal tracker for home golf simulators, launch monitors, and golf tech.", potentialAction: { "@type": "SearchAction", target: SITE + "/?q={search_term_string}#tracker", "query-input": "required name=search_term_string" } },
      itemListLd("Tracked golf simulator and golf tech deals", sorted, "/")
    ]
  }), { canonical: "/" });
}

function hubPage({ dir, lane, title, h1, description, intro, cats, prefix = "../" }) {
  const list = products.filter((p) => p.lanes.includes(lane));
  const sections = cats.map((c) => {
    const items = list.filter((p) => p.category === c);
    if (!items.length) return "";
    return `<section class="section" id="cat-${c}" aria-labelledby="h-${c}">
      <div class="wrap">
        <div class="section-head"><h2 id="h-${c}">${esc(categories[c])}</h2><p>${items.length} tracked</p></div>
        ${items.map((p) => comparisonTable(p, prefix)).join("\n        ")}
      </div>
    </section>`;
  }).join("\n");
  const wearableCount = list.filter((p) => p.category === "wearable").length;
  const wearableCallout = lane === "range" ? `<section class="section section-tight" id="wearable-golf-tech"><div class="wrap"><div class="callout"><p><strong>Wearable Golf Tech (GPS Watches &amp; Shot Trackers):</strong> ${wearableCount} tracked golf GPS watches and wearable shot-tracking sensors. <a href="#cat-wearable">Jump to wearable golf tech &darr;</a> &middot; <a href="${prefix}guides/best-golf-gps-watches-wearable-tech-2027/">Read the 2027 Golf GPS Watch &amp; Wearable Tech buyer's guide &rarr;</a></p></div></div></section>` : `<section class="section section-tight"><div class="wrap"><div class="callout"><p><strong>Planning a winter build?</strong> <a href="${prefix}guides/best-garage-golf-simulator-setups-2027/">Garage simulator setups by budget</a> &middot; <a href="${prefix}guides/best-basement-golf-simulator-low-ceilings/">Basement &amp; low-ceiling setups</a> &middot; <a href="${prefix}guides/">All guides</a></p></div></div></section>`;
  const tiles = cats.filter((c) => list.some((p) => p.category === c)).map((c) => `<a class="tile" href="#cat-${c}"><b>${esc(categories[c])}</b><span>${list.filter((p) => p.category === c).length} products</span></a>`).join("");
  const body = `    <section class="page-hero">
      <div class="wrap">
        ${crumbs(prefix, [["", h1]])}
        <span class="eyebrow"><span class="dot" aria-hidden="true"></span>Prices Checked ${CHECKED} EST</span>
        <h1>${esc(h1)}</h1>
        <p>${intro}</p>
        <div class="hero-actions">
          <a class="btn btn-gold" href="${prefix}tools/room-size-calculator/">Room Size Fit Calculator</a>
          <a class="btn btn-ghost" href="${prefix}tools/total-cost-calculator/">3-Year Total Cost Calculator</a>
          <a class="btn btn-ghost" href="${prefix}compare/">Head-to-Head Comparisons</a>
        </div>
      </div>
    </section>
    <section class="section section-tight"><div class="wrap"><div class="tiles">${tiles}</div></div></section>
    ${wearableCallout}
${sections}`;
  write(`${dir}/index.html`, layout({
    title, description, canonical: `/${dir}/`, prefix, current: `${dir}/`, body,
    jsonld: [breadcrumbLd([[`${dir}/`, h1]]), itemListLd(h1, list, `/${dir}/`)]
  }), { canonical: `/${dir}/` });
}


function productAlertBox(p, best) {
  const priceText = best ? `drops below ${money(best.price)}` : "drops in price or comes back in stock";
  return `          <section class="alert-box" aria-labelledby="alert-h-${esc(p.slug)}">
            <h2 id="alert-h-${esc(p.slug)}">Notify me when this drops</h2>
            <p class="alert-sub">Get a free email if <strong>${esc(p.name)}</strong> ${priceText} during our Tuesday &amp; Friday price checks.</p>
            <form class="alert-form" data-alert-form method="post" action="/api/alerts/subscribe">
              <label class="sr-only" for="alert-email-${esc(p.slug)}">Email address</label>
              <input id="alert-email-${esc(p.slug)}" name="email" type="email" required autocomplete="email" placeholder="you@example.com">
              <input type="hidden" name="product_slug" value="${esc(p.slug)}">
              <input type="hidden" name="product_name" value="${esc(p.name)}">
              <input type="hidden" name="baseline_price" value="${best ? best.price : ""}">
              <div class="alert-hp" aria-hidden="true">
                <label for="alert-hp-${esc(p.slug)}">Website</label>
                <input id="alert-hp-${esc(p.slug)}" name="website" type="text" tabindex="-1" autocomplete="off">
              </div>
              <button type="submit">Notify Me</button>
            </form>
            <p class="alert-msg" role="status" aria-live="polite"></p>
            <p class="alert-fine">Double opt-in &middot; One-click unsubscribe anytime &middot; <a href="../../privacy/">Privacy Policy</a></p>
          </section>`;
}

function productPage(p) {
  const prefix = "../../";
  const best = bestOffer(p);
  const drop = bestDrop(p);
  const laneDir = p.lanes.includes("sim") ? "simulators/" : "range-golf-tech/";
  const laneName = p.lanes.includes("sim") ? "Home Simulators" : "Range & Golf Tech";
  const avail = p.offers.filter(available);
  const specs = getSpecs(p);

  const productFaqs = [
    {
      q: `What is the lowest verified price for the ${p.name}?`,
      a: best
        ? `As of ${CHECKED} EST, the lowest verified in-stock price for the ${p.name} is ${best.from ? "from " : ""}${money(best.price)} at ${rname(best.retailer)}${drop ? ` (with verified savings up to ${pct(drop)}% off regular list price)` : ""}. Always confirm live availability and pricing on the retailer's page.`
        : `No in-stock retailer offer was active when we checked on ${CHECKED}.`
    },
    {
      q: `How much space or setup does the ${p.name} require?`,
      a: `${specs.tech}. Typical setup guidance: ${specs.space} (${specs.use}). Use our Room Size & Space Fit Calculator to double-check your exact ceiling height, width, and depth.`
    },
    {
      q: `Does the ${p.name} require an ongoing subscription?`,
      a: `${specs.sub}. Estimate your 3-year hardware plus software total using our True 3-Year Cost Calculator.`
    }
  ];

  const ld = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    sku: p.slug,
    brand: { "@type": "Brand", name: p.brand },
    category: categories[p.category],
    description: p.summary,
    url: `${SITE}/products/${p.slug}/`
  };
  if (productImage(p)) ld.image = productImage(p);
  if (avail.length) {
    ld.offers = {
      "@type": "AggregateOffer",
      priceCurrency: "USD",
      lowPrice: Math.min(...avail.map((o) => o.price)),
      highPrice: Math.max(...avail.map((o) => o.price)),
      offerCount: avail.length,
      availability: "https://schema.org/InStock",
      offers: avail.map((o) => ({
        "@type": "Offer",
        price: o.price,
        priceCurrency: "USD",
        url: affiliateUrl(o.retailer, o.url),
        availability: "https://schema.org/InStock",
        itemCondition: "https://schema.org/NewCondition",
        seller: { "@type": "Organization", name: rname(o.retailer) }
      }))
    };
  }

  const related = products
    .filter((q) => q.slug !== p.slug && (q.category === p.category || q.lanes.some((l) => p.lanes.includes(l))))
    .sort((a, b) => (a.category === p.category ? -1 : 1))
    .slice(0, 4);

  const relatedComparisons = COMPARISONS.filter((c) => c.a === p.slug || c.b === p.slug);
  const matchedGuides = [];
  if (p.category === "wearable" || p.category === "gps" || p.category === "rangefinder") {
    matchedGuides.push(["guides/best-golf-gps-watches-wearable-tech-2027/", "Best Golf GPS Watches & Wearable Tech (2027)", "Compare Garmin, Bushnell, Voice Caddie & Arccos"]);
  }
  if (p.lanes.includes("sim")) {
    matchedGuides.push(["guides/best-home-golf-simulators-2026/", "Best Home Golf Simulators (2026–2027)", "Complete buying guide by budget & tier"]);
    matchedGuides.push(["guides/best-garage-golf-simulator-setups-2027/", "Best Garage Simulator Setups (2027)", "Full builds from $2,500 to $10,000+"]);
    if (p.category === "launch-monitor" || p.category === "portable-lm" || p.category === "studio-package") {
      matchedGuides.push(["guides/best-basement-golf-simulator-low-ceilings/", "Basement & Low-Ceiling Simulators (8ft–9ft)", "Photometric vs. radar picks for tight rooms"]);
    }
  }
  matchedGuides.push(["guides/launch-monitor-deals-comparison/", "Launch Monitor Deals & Discount Ranking", "Live ranked savings across all 6 retailers"]);

  const mobileBar = best ? `<div class="mobile-deal-bar" id="mobile-deal-bar" role="region" aria-label="Best deal shortcut">
    <div>
      <div class="mdb-price">${best.from ? "From " : ""}${money(best.price)}</div>
      <div class="mdb-ret">at ${esc(rshort(best.retailer))} &middot; Verified ${CHECKED}</div>
    </div>
    ${out(best.retailer, p.slug, best.url, "Check Deal", "btn btn-cta btn-sm")}
  </div>` : "";

  const body = `    <section class="page-hero">
      <div class="wrap">
        ${crumbs(prefix, [[laneDir, laneName], ["", p.name]])}
        <span class="eyebrow"><span class="dot" aria-hidden="true"></span>Prices Verified ${CHECKED} EST &middot; ${esc(categories[p.category])}</span>
        <div class="product-hero-grid">
          <div class="product-hero-copy">
            <h1>${esc(p.name)} Price Comparison &amp; Deals</h1>
            <p>${esc(p.summary)}</p>
          </div>
          ${productPhoto(p, prefix, { hero: true, eager: true })}
        </div>
      </div>
    </section>

    <section class="section">
      <div class="wrap product-layout">
        <div>
          <div class="section-head" style="margin-bottom:12px">
            <div><p class="kicker">Multi-Retailer Comparison</p><h2 style="margin:0">Verified Retailer Prices (${p.offers.length})</h2></div>
            <p>Sorted lowest verified price first &middot; <a href="${prefix}about/#methodology">How we verify prices</a></p>
          </div>
          ${retailerCards(p)}

          ${productAlertBox(p, best)}

          ${priceHistoryCard(p)}

          <section class="card-box" style="margin-top:16px" aria-labelledby="specs-h">
            <p class="kicker">Hardware &amp; Setup Overview</p>
            <h2 id="specs-h" style="font-size:1.25rem">Key Specs, Space Fit &amp; Subscription Notes</h2>
            <ul class="spec-list">
              <li><span>Technology / Type</span><strong>${esc(specs.tech)}</strong></li>
              <li><span>Indoor Space / Footprint</span><strong>${esc(specs.space)}</strong></li>
              <li><span>Environment</span><strong>${esc(specs.use)}</strong></li>
              <li><span>Software / Subscription</span><strong>${esc(specs.sub)}</strong></li>
            </ul>
            ${p.notes && p.notes.length ? `<h3 style="margin-top:16px">Verified Retailer Notes</h3><ul class="notes">${p.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
            <div class="hero-actions" style="margin-top:16px">
              <a class="btn btn-outline btn-sm" href="${prefix}tools/room-size-calculator/">Check Room Size Fit</a>
              <a class="btn btn-outline btn-sm" href="${prefix}tools/total-cost-calculator/">Calculate 3-Year Total Cost</a>
            </div>
          </section>

          <section class="card-box" style="margin-top:16px" aria-labelledby="faq-h">
            <p class="kicker">Frequently Asked Questions</p>
            <h2 id="faq-h" style="font-size:1.25rem">${esc(p.name)} Buying FAQs</h2>
            ${faqBlock(productFaqs)}
          </section>
        </div>

        <aside class="best-box" aria-label="Best verified price summary">
          <p class="kicker">Best Verified Price</p>
          ${best ? `<div class="price-row" style="margin:6px 0">
            <span class="price">${best.from ? "From " : ""}${money(best.price)}</span>
            ${best.was && pct(best) ? `<span class="was">${money(best.was)}</span>` : ""}
          </div>
          <p style="margin-bottom:10px">at <strong>${esc(rname(best.retailer))}</strong>${drop ? ` &middot; <span class="badge badge-drop">Save ${money(savings(drop))} (${pct(drop)}% off)</span>` : ""}</p>
          ${out(best.retailer, p.slug, best.url, "Check Deal at " + esc(rshort(best.retailer)), "btn btn-cta btn-lg")}
          <p class="micro-copy">${retailerMicroCopy(best.retailer)}</p>` : "<p>No in-stock offer currently available.</p>"}
          <hr style="border:0;border-top:1px solid var(--line);margin:16px 0">
          <p class="note-small" style="margin-bottom:8px"><strong>Lane:</strong> ${esc(laneLabel(p))}<br><strong>Brand:</strong> ${esc(p.brand)}<br><strong>Retailers compared:</strong> ${p.offers.length}</p>
          ${relatedComparisons.length ? `<div style="margin-top:12px"><p class="kicker">Head-to-Head</p>${relatedComparisons.map((c) => `<p style="margin:4px 0"><a href="${prefix}compare/${c.slug}/">${esc(c.title)} &rarr;</a></p>`).join("")}</div>` : ""}
        </aside>
      </div>
    </section>

    <section class="section" aria-labelledby="rel-h">
      <div class="wrap">
        <div class="section-head"><h2 id="rel-h">Related Products &amp; Alternatives</h2><p><a href="${prefix}${laneDir}">Browse all ${esc(laneName)} &rarr;</a></p></div>
        <div class="guide-cards">${related.map((q) => {
          const b = bestOffer(q);
          return `<a class="guide-card" href="${prefix}products/${q.slug}/"><b>${esc(q.name)}</b><br><span>${b ? "Best verified price " + (b.from ? "from " : "") + money(b.price) + " at " + esc(rshort(b.retailer)) : "Compare retailer offers"}</span></a>`;
        }).join("")}</div>
      </div>
    </section>

    <section class="section section-tight" aria-labelledby="rel-guides-h">
      <div class="wrap">
        <div class="section-head"><h2 id="rel-guides-h">Related Buying Guides &amp; Tools</h2><p><a href="${prefix}guides/">View all guides &rarr;</a></p></div>
        <div class="guide-cards">${matchedGuides.slice(0, 4).map(([href, t, sub]) => `<a class="guide-card" href="${prefix}${href}"><b>${esc(t)}</b><br><span>${esc(sub)}</span></a>`).join("")}</div>
      </div>
    </section>`;

  write(`products/${p.slug}/index.html`, layout({
    title: seoText(p.seoTitle, drop && best ? `${p.name} Sale: From ${money(best.price)} (Save ${money(savings(drop))}) | Golf Sim Tracker` : `${p.name} Price & Deals | ${best ? "From " + money(best.price) : "Compare Retailers"} | Golf Sim Tracker`, seoTokenMap(p)),
    description: seoText(p.seoDescription, `${p.name} prices compared across ${p.offers.length} retailer${p.offers.length === 1 ? "" : "s"}${best ? `. Best verified price ${money(best.price)} at ${rname(best.retailer)}` : ""}. Checked ${CHECKED}.`, seoTokenMap(p)),
    canonical: `/products/${p.slug}/`, prefix, current: laneDir, body, ogType: "product", extraFooter: mobileBar,
    jsonld: [ld, breadcrumbLd([[laneDir, laneName], [`products/${p.slug}/`, p.name]]), faqLd(productFaqs)]
  }), { canonical: `/products/${p.slug}/` });
}

function compareHub() {
  const prefix = "../";
  const cards = COMPARISONS.map((c) => {
    const pa = bySlug[c.a], pb = bySlug[c.b];
    const ba = bestOffer(pa), bb = bestOffer(pb);
    return `<article class="card-box">
      <p class="kicker">Head-to-Head Comparison</p>
      <h2 style="font-size:1.3rem"><a href="${c.slug}/" style="color:var(--ink);text-decoration:none">${esc(c.title)}</a></h2>
      <p class="note-small">${esc(c.verdict)}</p>
      <div class="price-row" style="margin:10px 0 14px">
        <span class="badge badge-neutral">${esc(pa.name)}: ${money(ba?.price)}</span>
        <span class="badge badge-neutral">${esc(pb.name)}: ${money(bb?.price)}</span>
      </div>
      <a class="btn btn-primary btn-sm" href="${c.slug}/">Read Full Side-by-Side Comparison &rarr;</a>
    </article>`;
  }).join("");

  const body = `    <section class="page-hero">
      <div class="wrap">
        ${crumbs(prefix, [["", "Compare"]])}
        <span class="eyebrow"><span class="dot" aria-hidden="true"></span>Prices Verified ${CHECKED} EST</span>
        <h1>Head-to-Head Golf Simulator &amp; Launch Monitor Comparisons</h1>
        <p>Side-by-side verified pricing, tracking technology, room depth requirements, and subscription trade-offs for the most cross-shopped golf tech matchups.</p>
      </div>
    </section>
    <section class="section"><div class="wrap" style="display:grid;gap:16px">${cards}</div></section>`;

  write("compare/index.html", layout({
    title: "Golf Launch Monitor & Simulator Comparisons | Golf Sim Tracker",
    description: `Side-by-side launch monitor and golf rangefinder comparisons with verified pricing as of ${CHECKED}.`,
    canonical: "/compare/", prefix, current: "compare/", body,
    jsonld: [breadcrumbLd([["compare/", "Compare"]])]
  }), { canonical: "/compare/" });
}

function comparePage(c) {
  const prefix = "../../";
  const pa = bySlug[c.a], pb = bySlug[c.b];
  const ba = bestOffer(pa), bb = bestOffer(pb);
  const da = bestDrop(pa), db = bestDrop(pb);

  const specRows = [
    ["Best Verified Price", ba ? `<strong>${money(ba.price)}</strong> at ${esc(rshort(ba.retailer))}` : "—", bb ? `<strong>${money(bb.price)}</strong> at ${esc(rshort(bb.retailer))}` : "—"],
    ["Biggest Verified Drop", da ? `<span class="badge badge-drop">${pct(da)}% off (Save ${money(savings(da))})</span>` : "—", db ? `<span class="badge badge-drop">${pct(db)}% off (Save ${money(savings(db))})</span>` : "—"],
    ...c.rows
  ];

  const body = `    <section class="page-hero">
      <div class="wrap">
        ${crumbs(prefix, [["compare/", "Compare"], ["", c.title]])}
        <span class="eyebrow"><span class="dot" aria-hidden="true"></span>Head-to-Head Comparison &middot; Prices Checked ${CHECKED} EST</span>
        <h1>${esc(c.title)}</h1>
        <p>Verified pricing, tracking specs, indoor space requirements, and software trade-offs side by side.</p>
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <div class="verdict-box">
          <p class="kicker">Quick Verdict</p>
          <p style="margin:0;font-size:1.02rem"><strong>Bottom line:</strong> ${esc(c.verdict)}</p>
        </div>

        <h2>Side-by-Side Verified Pricing &amp; Specs</h2>
        <div class="table-wrap" style="margin-bottom:20px">
          <table>
            <thead>
              <tr><th>Feature / Spec</th><th>${esc(pa.name)}</th><th>${esc(pb.name)}</th></tr>
            </thead>
            <tbody>
              ${specRows.map(([k, va, vb]) => `<tr><td><strong>${esc(k)}</strong></td><td>${va}</td><td>${vb}</td></tr>`).join("")}
            </tbody>
          </table>
        </div>

        <div class="decision-grid">
          <article class="decision-card">
            <p class="kicker">Option A</p>
            <h3>Best for you if you pick ${esc(pa.name)}</h3>
            <ul>${c.bestForA.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              ${ba ? out(ba.retailer, pa.slug, ba.url, "Check " + esc(pa.name) + " (" + money(ba.price) + ")", "btn btn-cta btn-sm") : ""}
              <a class="btn btn-outline btn-sm" href="${prefix}products/${pa.slug}/">Full ${esc(pa.name)} Page</a>
            </div>
            ${ba ? `<p class="micro-copy">${retailerMicroCopy(ba.retailer)}</p>` : ""}
          </article>
          <article class="decision-card">
            <p class="kicker">Option B</p>
            <h3>Best for you if you pick ${esc(pb.name)}</h3>
            <ul>${c.bestForB.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              ${bb ? out(bb.retailer, pb.slug, bb.url, "Check " + esc(pb.name) + " (" + money(bb.price) + ")", "btn btn-cta btn-sm") : ""}
              <a class="btn btn-outline btn-sm" href="${prefix}products/${pb.slug}/">Full ${esc(pb.name)} Page</a>
            </div>
            ${bb ? `<p class="micro-copy">${retailerMicroCopy(bb.retailer)}</p>` : ""}
          </article>
        </div>

        <section class="section section-tight">
          <h2>Compare All Verified Retailer Offers</h2>
          ${comparisonTable(pa, prefix)}
          ${comparisonTable(pb, prefix)}
        </section>

        <section class="section section-tight prose">
          <h2>Frequently Asked Questions</h2>
          ${faqBlock(c.faqs)}
          <p class="note-small" style="margin-top:16px">Want to check if both units fit your garage or estimate 3-year subscription costs? Try the <a href="${prefix}tools/room-size-calculator/">Room Size Calculator</a> or <a href="${prefix}tools/total-cost-calculator/">True 3-Year Cost Calculator</a>, or read <a href="${prefix}about/#methodology">how we verify prices</a>.</p>
        </section>

        <section class="section section-tight" aria-labelledby="more-comp-h">
          <div class="section-head"><h2 id="more-comp-h">More Head-to-Head Comparisons</h2><p><a href="${prefix}compare/">All comparisons &rarr;</a></p></div>
          <div class="guide-cards">${COMPARISONS.filter((x) => x.slug !== c.slug).map((x) => {
            const xa = bestOffer(bySlug[x.a]), xb = bestOffer(bySlug[x.b]);
            return `<a class="guide-card" href="${prefix}compare/${x.slug}/"><b>${esc(x.title)}</b><br><span>${money(xa?.price)} vs. ${money(xb?.price)} &middot; Specs, room fit &amp; verified deals</span></a>`;
          }).join("")}</div>
        </section>
      </div>
    </section>`;

  const articleLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: c.title,
    description: c.verdict,
    dateModified: CHECKED_ISO,
    author: { "@type": "Organization", name: "Golf Sim Tracker" },
    publisher: { "@type": "Organization", name: "Golf Sim Tracker", url: SITE }
  };

  write(`compare/${c.slug}/index.html`, layout({
    title: `${c.title} (2027): ${money(ba?.price)} vs ${money(bb?.price)} | Golf Sim Tracker`,
    description: `${c.title}: verified prices (${money(ba?.price)} vs ${money(bb?.price)}), specs, room fit, and software comparison. Checked ${CHECKED}.`,
    canonical: `/compare/${c.slug}/`, prefix, current: "compare/", body, ogType: "article",
    jsonld: [articleLd, breadcrumbLd([["compare/", "Compare"], [`compare/${c.slug}/`, c.title]]), faqLd(c.faqs)]
  }), { canonical: `/compare/${c.slug}/` });
}

// Pre-rendered <option> lists for the 3-Year Cost Calculator so the dropdowns are
// populated in the static HTML (works on iOS Safari even before/without JS).
function costOptions(cats, defaultSlug, skipLabel) {
  const list = products.filter((p) => cats.includes(p.category) && bestOffer(p));
  const opts = [`<option value="" data-price="0">${esc(skipLabel)} ($0)</option>`];
  for (const p of list) {
    const b = bestOffer(p);
    opts.push(`<option value="${esc(p.slug)}" data-price="${b.price}"${b.from ? ' data-from="1"' : ""}${p.slug === defaultSlug ? " selected" : ""}>${esc(p.name)} &mdash; ${b.from ? "From " : ""}${money(b.price)}</option>`);
  }
  return opts.join("");
}
function costDefault(slug) {
  const p = bySlug[slug];
  const b = p && bestOffer(p);
  return b ? { p, b, price: b.price } : null;
}

function toolsPages() {
  // 1. /tools/ hub
  const hubBody = `    <section class="page-hero">
      <div class="wrap">
        ${crumbs("../", [["", "Tools"]])}
        <span class="eyebrow"><span class="dot" aria-hidden="true"></span>Free Interactive Golf Sim Calculators</span>
        <h1>Golf Simulator Planning Calculators</h1>
        <p>Check whether your garage or basement fits a camera or radar launch monitor, and calculate your true 3-year simulator cost including hardware and software subscriptions.</p>
      </div>
    </section>
    <section class="section">
      <div class="wrap">
        <div class="decision-grid">
          <article class="decision-card">
            <p class="kicker">Space &amp; Clearance</p>
            <h2>Room Size &amp; Space Fit Calculator</h2>
            <p>Enter your ceiling height, room width, room depth, and player handedness to classify your space and filter compatible launch monitors and enclosures from our verified catalog.</p>
            <a class="btn btn-primary" href="room-size-calculator/">Open Room Size Calculator &rarr;</a>
          </article>
          <article class="decision-card">
            <p class="kicker">Budget &amp; Subscriptions</p>
            <h2>True 3-Year Cost &amp; Subscription Calculator</h2>
            <p>Build a custom studio from real verified prices (launch monitor, enclosure, mat, projector) plus typical annual software tiers to see your true upfront and 3-year total cost.</p>
            <a class="btn btn-primary" href="total-cost-calculator/">Open 3-Year Cost Calculator &rarr;</a>
          </article>
        </div>
      </div>
    </section>`;

  write("tools/index.html", layout({
    title: "Golf Simulator Calculators & Planning Tools | Golf Sim Tracker",
    description: "Free interactive Room Size Fit Calculator and True 3-Year Golf Simulator Cost Calculator powered by verified retailer pricing.",
    canonical: "/tools/", prefix: "../", current: "tools/", body: hubBody,
    jsonld: [breadcrumbLd([["tools/", "Tools"]])]
  }), { canonical: "/tools/" });

  // 2. /tools/room-size-calculator/
  const roomFaqs = [
    { q: "What is the minimum ceiling height for an indoor golf simulator?", a: "Most golfers need at least 9 ft of ceiling height for comfortable full driver swings (9.5–10 ft for taller players). Rooms between 8.5 and 8.9 ft often work for irons and compact swings, while under 8.5 ft is generally too tight for full indoor swings." },
    { q: "How much depth does a camera launch monitor need vs. a radar launch monitor?", a: "Side-mounted photometric/camera launch monitors (such as SkyTrak, Uneekor EYE MINI, Garmin R50, Bushnell Launch Pro, and Foresight GC3) sit beside the ball and typically need ~12–14 ft of total depth. Rear-mounted radar units (Garmin R10, Rapsodo MLM2PRO, FlightScope Mevo) sit 6–8 ft behind the ball and typically need ~16–20 ft of total depth." },
    { q: "How wide does my room need to be for both right- and left-handed golfers?", a: "A single-handed setup with offset hitting can fit in 10–12 ft of width, while comfortable center-hitting for both right- and left-handed players usually requires at least 13–14 ft of width." }
  ];

  const roomBody = `    <section class="page-hero">
      <div class="wrap">
        ${crumbs("../../", [["tools/", "Tools"], ["", "Room Size & Space Fit Calculator"]])}
        <span class="eyebrow"><span class="dot" aria-hidden="true"></span>Interactive Space Fit Tool &middot; Live Catalog Prices</span>
        <h1>Golf Simulator Room Size &amp; Space Fit Calculator</h1>
        <p>Dial in your garage, basement, or spare room dimensions to see if your space is Full Swing Ready and which verified launch monitors and enclosures actually fit.</p>
      </div>
    </section>
    <section class="section">
      <div class="wrap">
        <div class="calc-grid" id="room-size-calc">
          <div class="calc-panel">
            <h2 style="font-size:1.2rem;margin-bottom:14px">1. Enter Your Room Dimensions</h2>
            <div class="calc-control">
              <div class="calc-control-head"><label for="rc-height">Ceiling Height</label><span class="calc-val" id="rc-height-val">9.5 ft</span></div>
              <input id="rc-height" type="range" min="7.5" max="12" step="0.5" value="9.5">
              <p class="note-small">9.0 ft+ recommended for full driver swings; 8.5–8.9 ft for compact/irons.</p>
            </div>
            <div class="calc-control">
              <div class="calc-control-head"><label for="rc-width">Room Width</label><span class="calc-val" id="rc-width-val">13.0 ft</span></div>
              <input id="rc-width" type="range" min="8" max="20" step="0.5" value="13">
              <p class="note-small">10 ft+ for single-handed offset hitting; 13 ft+ for both right &amp; left-handed players.</p>
            </div>
            <div class="calc-control">
              <div class="calc-control-head"><label for="rc-depth">Room Depth</label><span class="calc-val" id="rc-depth-val">16.0 ft</span></div>
              <input id="rc-depth" type="range" min="10" max="24" step="0.5" value="16">
              <p class="note-small">~12–14 ft for side photometric/camera units; ~16–20 ft for rear radar units.</p>
            </div>
            <div class="calc-control">
              <label for="rc-handedness" style="display:block;font-weight:700;margin-bottom:6px">Player Handedness</label>
              <select id="rc-handedness">
                <option value="single">Right-Handed OR Left-Handed Only</option>
                <option value="both">Both Right- &amp; Left-Handed Players</option>
              </select>
            </div>
            <p class="note-small"><strong>Assumption note:</strong> Clearance guidelines are typical industry ranges (side-mounted photometric ~12–14 ft depth; rear radar ~16–20 ft depth). Always test-swing your longest club safely in the actual room before ordering.</p>
          </div>

          <div>
            <div id="rc-status" class="status-banner status-ready" role="status" aria-live="polite"></div>

            <div class="card-box">
              <div class="section-head" style="margin-bottom:8px">
                <h2 style="font-size:1.18rem;margin:0">Compatible Launch Monitors</h2>
                <span class="badge badge-neutral" id="rc-lm-count">Loading...</span>
              </div>
              <div class="match-grid" id="rc-lm-matches"></div>
            </div>

            <div class="card-box" style="margin-top:16px">
              <div class="section-head" style="margin-bottom:8px">
                <h2 style="font-size:1.18rem;margin:0">Compatible Enclosures &amp; Impact Screens</h2>
                <span class="badge badge-neutral" id="rc-enc-count">Loading...</span>
              </div>
              <div class="match-grid" id="rc-enc-matches"></div>
            </div>
          </div>
        </div>

        <section class="section prose">
          <h2>Room Size Planning FAQs</h2>
          ${faqBlock(roomFaqs)}
          <p class="note-small" style="margin-top:14px">Next step: estimate your hardware + software budget with our <a href="../total-cost-calculator/">True 3-Year Cost Calculator</a>.</p>
          <p class="note-small">Related guides: <a href="../../guides/best-basement-golf-simulator-low-ceilings/">Basement &amp; Low-Ceiling Golf Simulator Setups (8ft–9ft)</a> &middot; <a href="../../guides/best-garage-golf-simulator-setups-2027/">Garage Golf Simulator Setups by Budget</a> &middot; <a href="../../guides/">All guides</a></p>
        </section>
      </div>
    </section>`;

  write("tools/room-size-calculator/index.html", layout({
    title: "Golf Simulator Room Size & Space Fit Calculator | Golf Sim Tracker",
    description: "Check if your garage or basement fits a golf simulator. Compare camera (~12–14 ft) vs. radar (~16–20 ft) launch monitors and enclosures by exact room dimensions.",
    canonical: "/tools/room-size-calculator/", prefix: "../../", current: "tools/", body: roomBody,
    jsonld: [
      { "@context": "https://schema.org", "@type": "WebApplication", name: "Golf Simulator Room Size & Space Fit Calculator", applicationCategory: "UtilitiesApplication", operatingSystem: "Web", url: SITE + "/tools/room-size-calculator/" },
      breadcrumbLd([["tools/", "Tools"], ["tools/room-size-calculator/", "Room Size Calculator"]]),
      faqLd(roomFaqs)
    ]
  }), { canonical: "/tools/room-size-calculator/" });

  // 3. /tools/total-cost-calculator/
  const costFaqs = [
    { q: "Why calculate 3-year total cost instead of just hardware price?", a: "Many launch monitors have annual software subscriptions for course play or third-party simulator integration (such as GSPro, Garmin Golf, Uneekor Pro, or Foresight Gold). Adding 3 years of software reveals the true ownership cost." },
    { q: "Where do the hardware prices in this calculator come from?", a: `Every launch monitor, enclosure, hitting mat, and projector price is pulled directly from our verified ${CHECKED} retailer database in data/products.js.` },
    { q: "Are software subscription amounts exact?", a: "Software tier options are user-adjustable typical annual estimates (for example, GSPro ~$250/yr) because software pricing and included trials vary by bundle. You can also select Custom Annual Estimate to enter your exact figure." }
  ];

  const costDefaults = [
    ["Launch Monitor", costDefault("skytrak-st-max")],
    ["Enclosure / Screen", costDefault("carls-diy-enclosure-kit")],
    ["Hitting Mat", costDefault("carls-hotshot-mat-system")],
    ["Projector", costDefault("benq-tk710sti")]
  ];
  const costUpfront = costDefaults.reduce((t, [, d]) => t + (d ? d.price : 0), 0);
  const costAnnual = 250;
  const costRows = costDefaults.map(([label, d]) => d
    ? `<tr><td>${label}</td><td><a href="../../products/${d.p.slug}/">${esc(d.p.name)}</a></td><td class="num">${d.b.from ? "From " : ""}${money(d.price)}</td></tr>`
    : `<tr><td>${label}</td><td>Skipped / Already own</td><td class="num">$0</td></tr>`).join("")
    + `<tr><td>Software (3 Years)</td><td>Estimated annual subscription (${money(costAnnual)}/yr &times; 3)</td><td class="num">${money(costAnnual * 3)}</td></tr>`;

  const costBody = `    <section class="page-hero">
      <div class="wrap">
        ${crumbs("../../", [["tools/", "Tools"], ["", "True 3-Year Cost Calculator"]])}
        <span class="eyebrow"><span class="dot" aria-hidden="true"></span>Real Verified Hardware Prices + Software Math</span>
        <h1>True 3-Year Golf Simulator Cost &amp; Subscription Calculator</h1>
        <p>Combine verified launch monitor, enclosure, mat, and projector prices with annual software subscriptions to see your real upfront and 3-year total investment.</p>
      </div>
    </section>
    <section class="section">
      <div class="wrap">
        <div class="calc-grid" id="total-cost-calc">
          <div class="calc-panel">
            <h2 style="font-size:1.2rem;margin-bottom:14px">1. Select Your Build Components</h2>
            <div class="calc-control">
              <label for="tc-lm" style="display:block;font-weight:700;margin-bottom:6px">Launch Monitor</label>
              <select id="tc-lm">${costOptions(["launch-monitor", "portable-lm"], "skytrak-st-max", "None / Skip Launch Monitor (already own)")}</select>
            </div>
            <div class="calc-control">
              <label for="tc-enc" style="display:block;font-weight:700;margin-bottom:6px">Enclosure &amp; Impact Screen</label>
              <select id="tc-enc">${costOptions(["enclosure"], "carls-diy-enclosure-kit", "None / Skip Enclosure (already own or practice net)")}</select>
            </div>
            <div class="calc-control">
              <label for="tc-mat" style="display:block;font-weight:700;margin-bottom:6px">Hitting Mat</label>
              <select id="tc-mat">${costOptions(["mat"], "carls-hotshot-mat-system", "None / Skip Hitting Mat (already own)")}</select>
            </div>
            <div class="calc-control">
              <label for="tc-proj" style="display:block;font-weight:700;margin-bottom:6px">Short-Throw Projector</label>
              <select id="tc-proj">${costOptions(["projector"], "benq-tk710sti", "None / Skip Projector (use TV, tablet or monitor)")}</select>
            </div>
            <div class="calc-control">
              <label for="tc-soft" style="display:block;font-weight:700;margin-bottom:6px">Software Subscription Tier (User-Adjustable Estimate)</label>
              <select id="tc-soft">
                <option value="0">Free / Included Range Software ($0/yr)</option>
                <option value="100">Basic / Garmin Golf or SkyTrak Entry (~$100/yr)</option>
                <option value="200">Manufacturer Mid-Tier / Uneekor Pro (~$200/yr)</option>
                <option value="250" selected>GSPro Standalone Estimate (~$250/yr)</option>
                <option value="500">Manufacturer Gold / Full Third-Party Tier (~$500/yr)</option>
                <option value="custom">Custom Annual Software Estimate...</option>
              </select>
            </div>
            <div class="calc-control">
              <label for="tc-soft-custom" style="display:block;font-weight:700;margin-bottom:6px">Custom Annual Software ($/yr)</label>
              <input id="tc-soft-custom" type="number" min="0" step="25" value="250" disabled>
              <p class="note-small">Software tiers are editable typical annual estimates; confirm current software fees and any included first-year trials on the retailer's page.</p>
            </div>
          </div>

          <div>
            <div class="cost-kpis" aria-live="polite">
              <div class="cost-kpi"><span>Upfront Hardware</span><strong id="tc-upfront">${money(costUpfront)}</strong></div>
              <div class="cost-kpi"><span>Est. Annual Software</span><strong id="tc-annual">${money(costAnnual)}/yr</strong></div>
              <div class="cost-kpi is-total"><span>True 3-Year Total</span><strong id="tc-3yr">${money(costUpfront + costAnnual * 3)}</strong></div>
            </div>

            <div class="card-box">
              <h2 style="font-size:1.18rem;margin-bottom:10px">Selected Build Breakdown</h2>
              <div class="table-wrap">
                <table>
                  <thead><tr><th>Component</th><th>Selected Product</th><th class="num">Verified Cost</th></tr></thead>
                  <tbody id="tc-breakdown">${costRows}</tbody>
                </table>
              </div>
              <p class="note-small" style="margin-top:10px">Hardware prices reflect the lowest verified in-stock retailer price checked ${CHECKED} EST. Click any component above to compare all retailers and check price history.</p>
            </div>
          </div>
        </div>

        <section class="section prose">
          <h2>Total Cost Calculator FAQs</h2>
          ${faqBlock(costFaqs)}
          <p class="note-small" style="margin-top:14px">Need to verify room dimensions first? Open the <a href="../room-size-calculator/">Room Size &amp; Space Fit Calculator</a>.</p>
          <p class="note-small">Related guides: <a href="../../guides/best-garage-golf-simulator-setups-2027/">Garage Golf Simulator Setups by Budget (Under $3K, $5K &amp; $10K)</a> &middot; <a href="../../guides/best-basement-golf-simulator-low-ceilings/">Basement &amp; Low-Ceiling Setups</a> &middot; <a href="../../guides/">All guides</a></p>
        </section>
      </div>
    </section>`;

  write("tools/total-cost-calculator/index.html", layout({
    title: "True 3-Year Golf Simulator Cost & Subscription Calculator | Golf Sim Tracker",
    description: "Calculate upfront hardware and 3-year software subscription costs for your home golf simulator using verified retailer prices.",
    canonical: "/tools/total-cost-calculator/", prefix: "../../", current: "tools/", body: costBody,
    jsonld: [
      { "@context": "https://schema.org", "@type": "WebApplication", name: "True 3-Year Golf Simulator Cost & Subscription Calculator", applicationCategory: "FinanceApplication", operatingSystem: "Web", url: SITE + "/tools/total-cost-calculator/" },
      breadcrumbLd([["tools/", "Tools"], ["tools/total-cost-calculator/", "3-Year Cost Calculator"]]),
      faqLd(costFaqs)
    ]
  }), { canonical: "/tools/total-cost-calculator/" });
}

function guideBest() {
  const prefix = "../../";
  const picks = ["garmin-approach-r10", "rapsodo-mlm2pro", "skytrak-st-max", "uneekor-eye-mini-lite", "uneekor-eye-mini", "bushnell-launch-pro", "foresight-gc3", "garmin-approach-r50", "flightscope-mevo-gen2"].map((s) => bySlug[s]);
  const rows = picks.map((p) => {
    const b = bestOffer(p);
    const d = bestDrop(p);
    return `<tr><td data-label="Product"><a href="${productHref(p, prefix)}">${esc(p.name)}</a></td><td class="num" data-label="Best price">${money(b?.price)}</td><td data-label="Retailer">${b ? esc(rname(b.retailer)) : ""}</td><td class="num" data-label="Biggest drop">${d ? `<span class="badge badge-drop">${pct(d)}% off</span>` : "—"}</td></tr>`;
  }).join("");
  const faqs = [
    { q: "How much does a home golf simulator cost in 2026?", a: `It depends on the launch monitor and whether you buy a full studio package. On ${CHECKED}, tracked launch monitors ranged from ${money(bestOffer(bySlug["garmin-approach-r10"]).price)} for the Garmin Approach R10 to ${money(bestOffer(bySlug["garmin-approach-r50"]).price)} for the Garmin Approach R50, and studio packages such as the Garmin R50 SIG DIY Studio Package were ${money(bestOffer(bySlug["garmin-r50-sig-diy-studio-package"]).price)}.` },
    { q: "What happened to the SkyTrak+?", a: "PlayBetter lists the SkyTrak+ as officially out of stock and points shoppers to the SkyTrak ST MAX. Rain or Shine still listed the SkyTrak Plus (ST+) in stock at $1,995 when we checked." },
    { q: "Do launch monitors need a subscription?", a: "Some features do. Retailers note, for example, that Garmin Home Tee Hero courses need a Garmin Golf membership, that Uneekor third-party software needs a Pro membership or above, and that Bushnell and Foresight sell Foresight+ tiers. Check the software costs for the unit you choose." },
    { q: "Why do prices differ between retailers?", a: "Retailers run their own promotions and list different regular prices. For example, the Uneekor EYE MINI was $2,499 at Rain or Shine and $4,500 at PlayBetter when we checked." }
  ];
  const body = `    <section class="page-hero"><div class="wrap">
      ${crumbs(prefix, [["", "Best Home Golf Simulators 2026"]])}
      <span class="eyebrow"><span class="dot" aria-hidden="true"></span>Prices Checked ${CHECKED} EST</span>
      <h1>Best Home Golf Simulators 2026: Prices &amp; Buying Guide</h1>
      <p>A price-first guide to the launch monitors and studio packages people compare when building a home golf simulator, using prices verified on retailer sites.</p>
    </div></section>
    <section class="section"><div class="wrap prose">
      <h2>Launch monitor prices at a glance</h2>
      <div class="table-wrap"><table class="stack"><thead><tr><th>Product</th><th class="num">Best price</th><th>Retailer</th><th class="num">Biggest drop</th></tr></thead><tbody>${rows}</tbody></table></div>

      <h2>Budget picks: under $1,000</h2>
      <p>The <a href="${prefix}products/garmin-approach-r10/">Garmin Approach R10</a> is ${money(bestOffer(bySlug["garmin-approach-r10"]).price)} at the golf retailers we checked. The <a href="${prefix}products/rapsodo-mlm2pro/">Rapsodo MLM2PRO</a> is ${money(bestOffer(bySlug["rapsodo-mlm2pro"]).price)} (see our <a href="${prefix}compare/rapsodo-mlm2pro-vs-garmin-approach-r10/">MLM2PRO vs. Garmin R10 comparison</a>). The newer <a href="${prefix}products/uneekor-eye-mini-core/">Uneekor EYE MINI CORE</a> is ${money(bestOffer(bySlug["uneekor-eye-mini-core"]).price)} at Carl's Place.</p>

      <h2>Mid-range: $1,000 to $3,000</h2>
      <p>The <a href="${prefix}products/skytrak-st-max/">SkyTrak ST MAX</a> is ${money(bestOffer(bySlug["skytrak-st-max"]).price)}, ${money(2995 - bestOffer(bySlug["skytrak-st-max"]).price)} below its $2,995 regular price. The <a href="${prefix}products/flightscope-mevo-gen2/">FlightScope Mevo Gen2</a> is ${money(bestOffer(bySlug["flightscope-mevo-gen2"]).price)}. The <a href="${prefix}products/uneekor-eye-mini-lite/">Uneekor EYE MINI LITE</a> is ${money(bestOffer(bySlug["uneekor-eye-mini-lite"]).price)} (compare <a href="${prefix}compare/skytrak-st-max-vs-uneekor-eye-mini-lite/">SkyTrak ST MAX vs. EYE MINI LITE</a>). The <a href="${prefix}products/uneekor-eye-mini/">Uneekor EYE MINI</a> is ${money(bestOffer(bySlug["uneekor-eye-mini"]).price)} at Rain or Shine, and the <a href="${prefix}products/bushnell-launch-pro/">Bushnell Launch Pro</a> is ${money(bestOffer(bySlug["bushnell-launch-pro"]).price)}.</p>

      <h2>Premium: $3,000 and up</h2>
      <p>The <a href="${prefix}products/foresight-gc3/">Foresight GC3</a> is ${money(bestOffer(bySlug["foresight-gc3"]).price)}, $3,000 below its $6,999 regular price. The <a href="${prefix}products/garmin-approach-r50/">Garmin Approach R50</a> is ${money(bestOffer(bySlug["garmin-approach-r50"]).price)} (read <a href="${prefix}compare/garmin-approach-r50-vs-foresight-gc3/">Garmin R50 vs. Foresight GC3</a>).</p>

      <h2>Plan your space &amp; 3-year budget</h2>
      <p>Before ordering, check your ceiling height and depth with the <a href="${prefix}tools/room-size-calculator/">Room Size &amp; Space Fit Calculator</a> and estimate hardware plus annual subscriptions with the <a href="${prefix}tools/total-cost-calculator/">True 3-Year Cost Calculator</a>.</p>

      <h2>Frequently asked questions</h2>
      ${faqBlock(faqs)}
    </div></section>`;
  const articleLd = { "@context": "https://schema.org", "@type": "Article", headline: "Best Home Golf Simulators (2026–2027): Prices & Buying Guide", dateModified: CHECKED_ISO, author: { "@type": "Organization", name: "Golf Sim Tracker" } };
  write("guides/best-home-golf-simulators-2026/index.html", layout({
    title: "Best Home Golf Simulators (2026–2027): Prices & Buying Guide | Golf Sim Tracker",
    description: `Compare 2026–2027 home golf simulator and launch monitor prices, from budget portable units to premium studio packages. Prices checked ${CHECKED}.`,
    canonical: "/guides/best-home-golf-simulators-2026/", prefix, current: "guides/best-home-golf-simulators-2026/", body, ogType: "article",
    jsonld: [articleLd, itemListLd("Best home golf simulators 2026", picks, "/simulators/"), faqLd(faqs), breadcrumbLd([["guides/best-home-golf-simulators-2026/", "Best Home Golf Simulators 2026"]])]
  }), { canonical: "/guides/best-home-golf-simulators-2026/" });
}

function guideDeals() {
  const prefix = "../../";
  const lms = products.filter((p) => p.category === "launch-monitor" || p.category === "portable-lm");
  const ranked = lms.slice().sort((a, b) => { const da = bestDrop(a), db = bestDrop(b); return (db ? pct(db) : 0) - (da ? pct(da) : 0); });
  const rows = ranked.map((p) => {
    const b = bestOffer(p);
    const d = bestDrop(p);
    const name = `<a href="${productHref(p, prefix)}">${esc(p.name)}</a>`;
    return `<tr><td data-label="Launch monitor">${name}</td><td class="num" data-label="Lowest price">${money(b?.price)}</td><td data-label="Lowest at">${b ? esc(rname(b.retailer)) : ""}</td><td class="num" data-label="Regular price">${d && d.was ? money(d.was) : "—"}</td><td class="num" data-label="Savings">${d ? money(savings(d)) : "—"}</td><td class="num" data-label="% off">${d ? `<span class="badge badge-drop">${pct(d)}%</span>` : "—"}</td><td class="num" data-label="Retailers">${p.offers.filter(available).length}</td></tr>`;
  }).join("");
  const faqs = [
    { q: "Which launch monitor has the biggest discount right now?", a: (() => { const p = ranked[0]; const d = bestDrop(p); return d ? `By percentage off the retailer's regular price, the ${p.name} leads at ${pct(d)}% off (${money(d.price)} vs ${money(d.was)}) as checked ${CHECKED}.` : "No verified drops right now."; })() },
    { q: "How often are prices checked?", a: `Every price on this page was checked on ${CHECKED} EST. Our automated price verification runs twice weekly on Tuesdays and Fridays.` },
    { q: "Are these affiliate links?", a: "Amazon links are affiliate links (As an Amazon Associate I earn from qualifying purchases). Non-Amazon links route through our /go/ redirects and stay direct until each affiliate program approves the site." }
  ];
  const body = `    <section class="page-hero"><div class="wrap">
      ${crumbs(prefix, [["", "Launch Monitor Deals Comparison"]])}
      <span class="eyebrow"><span class="dot" aria-hidden="true"></span>Prices Checked ${CHECKED} EST</span>
      <h1>Launch Monitor Deals Comparison</h1>
      <p>Every launch monitor we track, ranked by the biggest verified discount off the retailer's own regular price, with the lowest price and where to find it.</p>
    </div></section>
    <section class="section"><div class="wrap">
      <div class="table-wrap"><table class="stack"><thead><tr><th>Launch monitor</th><th class="num">Lowest price</th><th>Lowest at</th><th class="num">Regular price</th><th class="num">Savings</th><th class="num">% off</th><th class="num">Retailers</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="note-small" style="margin-top:8px">"Regular price" is the retailer's own crossed-out or regular price for the offer with the biggest drop. Out-of-stock and end-of-life offers are excluded from lowest-price calculations.</p>
    </div></section>
    <section class="section"><div class="wrap prose">
      <h2>Retailer-by-retailer prices</h2>
      <p>Open any product for its dedicated comparison page and 90-day price history, or compare retailers below.</p>
    </div>
    <div class="wrap">${ranked.map((p) => comparisonTable(p, prefix)).join("\n      ")}</div></section>
    <section class="section"><div class="wrap prose"><h2>Frequently asked questions</h2>${faqBlock(faqs)}</div></section>`;
  const articleLd = { "@context": "https://schema.org", "@type": "Article", headline: "Launch Monitor Deals Comparison", dateModified: CHECKED_ISO, author: { "@type": "Organization", name: "Golf Sim Tracker" } };
  write("guides/launch-monitor-deals-comparison/index.html", layout({
    title: "Launch Monitor Deals Comparison: Lowest Prices by Retailer | Golf Sim Tracker",
    description: `Launch monitor deals compared side by side across Rain or Shine, PlayBetter, Carl's Place, Shop Indoor Golf, Bushnell and Amazon. Checked ${CHECKED}.`,
    canonical: "/guides/launch-monitor-deals-comparison/", prefix, current: "guides/launch-monitor-deals-comparison/", body, ogType: "article",
    jsonld: [articleLd, itemListLd("Launch monitor deals comparison", ranked, "/simulators/"), faqLd(faqs), breadcrumbLd([["guides/launch-monitor-deals-comparison/", "Launch Monitor Deals Comparison"]])]
  }), { canonical: "/guides/launch-monitor-deals-comparison/" });
}

function simplePage({ dir, title, h1, description, content, current }) {
  const prefix = dir ? "../" : "";
  const body = `    <section class="page-hero"><div class="wrap">${crumbs(prefix, [["", h1]])}<h1>${esc(h1)}</h1></div></section>
    <section class="section"><div class="wrap prose">${content}</div></section>`;
  write(`${dir}/index.html`, layout({
    title, description, canonical: `/${dir}/`, prefix, current, body,
    jsonld: [breadcrumbLd([[`${dir}/`, h1]])]
  }), { canonical: `/${dir}/` });
}

// ---------- GST-5: winter simulator guides, guides hub & wearable golf tech ----------
const GUIDES = [
  { slug: "best-home-golf-simulators-2026", title: "Best Home Golf Simulators 2026", blurb: "Price-first buying guide across budget, mid-range, and premium launch monitors and studio packages.", group: "sim" },
  { slug: "launch-monitor-deals-comparison", title: "Launch Monitor Deals Comparison", blurb: "Every tracked launch monitor ranked side by side by verified percentage and dollar discount.", group: "sim" },
  { slug: "best-garage-golf-simulator-setups-2027", title: "Best Garage Golf Simulator Setups by Budget (2027)", blurb: "Under $3K, $5K and $10K garage builds using verified catalog prices, with ceiling and width callouts.", group: "sim" },
  { slug: "best-basement-golf-simulator-low-ceilings", title: "Best Basement & Low-Ceiling Golf Simulator Setups (8ft–9ft)", blurb: "Radar vs. photometric camera launch monitors for tight rooms, clearance math, short-throw projectors and compact enclosures.", group: "sim" },
  { slug: "best-golf-gps-watches-wearable-tech-2027", title: "Best Golf GPS Watches & Wearable Golf Tech (2027)", blurb: "Tracked GPS watches, wearable shot-tracking sensors and wrist tech compared with verified prices, subscription and battery notes.", group: "range" }
];
const guideCards = (prefix, exclude = "") => GUIDES.filter((g) => g.slug !== exclude).map((g) => '<a class="guide-card" href="' + prefix + 'guides/' + g.slug + '/"><b>' + esc(g.title) + '</b><br><span>' + esc(g.blurb) + '</span></a>').join("\n          ");

function priceRow(p, prefix, extra = "") {
  const b = bestOffer(p);
  const d = bestDrop(p);
  return '<tr><td data-label="Product"><a href="' + productHref(p, prefix) + '">' + esc(p.name) + '</a>' + (extra ? '<div class="note-small">' + extra + '</div>' : "") + '</td><td class="num" data-label="Best price">' + (b && b.from ? "From " : "") + money(b ? b.price : null) + '</td><td data-label="Retailer">' + (b ? esc(rname(b.retailer)) : "—") + '</td><td class="num" data-label="Regular / list">' + (b && b.was ? money(b.was) : "—") + '</td><td class="num" data-label="Deal">' + (b ? out(b.retailer, p.slug, b.url, "Check at " + esc(rshort(b.retailer)), "btn btn-cta btn-sm") : "—") + (d && b && pct(b) ? ' <span class="badge badge-drop">' + pct(b) + '% off</span>' : "") + '</td></tr>';
}
const priceTableHead = '<thead><tr><th>Product</th><th class="num">Best verified price</th><th>Retailer</th><th class="num">Regular / list</th><th class="num">Check price</th></tr></thead>';
const P = (slug) => bySlug[slug];
const bp = (slug) => bestOffer(P(slug));
const link = (slug, prefix, label) => '<a href="' + productHref(P(slug), prefix) + '">' + esc(label || P(slug).name) + '</a>';
const sumPrices = (slugs) => slugs.reduce((n, s) => n + (bp(s) ? bp(s).price : 0), 0);
const moreGuides = (prefix, slug) => '    <section class="section" aria-labelledby="more-guides-h"><div class="wrap">\n      <div class="section-head"><h2 id="more-guides-h">More guides</h2><p><a href="' + prefix + 'guides/">All guides &rarr;</a></p></div>\n      <div class="guide-cards">\n          ' + guideCards(prefix, slug) + '\n      </div>\n    </div></section>';
const priceNote = () => '<p class="note-small" style="margin-top:14px">Prices verified ' + CHECKED + ' EST. Confirm live pricing on the retailer\'s page before purchasing. As an Amazon Associate I earn from qualifying purchases.</p>';
const articleLdFor = (headline, slug) => ({ "@context": "https://schema.org", "@type": "Article", headline, dateModified: CHECKED_ISO, datePublished: CHECKED_ISO, author: { "@type": "Organization", name: "Golf Sim Tracker" }, publisher: { "@type": "Organization", name: "Golf Sim Tracker" }, image: SITE + "/og-card.png", mainEntityOfPage: SITE + "/guides/" + slug + "/" });

function guidesHub() {
  const prefix = "../";
  const card = (g) => '<a class="guide-card" href="' + g.slug + '/"><b>' + esc(g.title) + '</b><br><span>' + esc(g.blurb) + '</span></a>';
  const body = '    <section class="page-hero"><div class="wrap">\n      ' + crumbs(prefix, [["", "Guides"]]) + '\n      <span class="eyebrow"><span class="dot" aria-hidden="true"></span>Prices Checked ' + CHECKED + ' EST</span>\n      <h1>Golf Simulator &amp; Golf Tech Buying Guides</h1>\n      <p>Winter home simulator planning guides and wearable golf tech price tracking, built from prices verified on retailer sites.</p>\n    </div></section>\n    <section class="section"><div class="wrap">\n      <div class="section-head"><h2>Home simulator guides</h2></div>\n      <div class="guide-cards">\n          ' + GUIDES.filter((g) => g.group === "sim").map(card).join("\n          ") + '\n      </div>\n      <div class="section-head" style="margin-top:28px"><h2>Wearable &amp; range golf tech guides</h2></div>\n      <div class="guide-cards">\n          ' + GUIDES.filter((g) => g.group === "range").map(card).join("\n          ") + '\n          <a class="guide-card" href="' + prefix + 'range-golf-tech/#cat-wearable"><b>Wearable Golf Tech Deals</b><br><span>Every tracked GPS watch and shot tracker with side-by-side retailer prices.</span></a>\n      </div>\n      <div class="section-head" style="margin-top:28px"><h2>Planning calculators</h2></div>\n      <div class="guide-cards">\n          <a class="guide-card" href="' + prefix + 'tools/room-size-calculator/"><b>Room Size &amp; Space Fit Calculator</b><br><span>Check ceiling height, width and depth against camera and radar launch monitors and enclosures.</span></a>\n          <a class="guide-card" href="' + prefix + 'tools/total-cost-calculator/"><b>True 3-Year Cost Calculator</b><br><span>Hardware plus software subscriptions over three years.</span></a>\n      </div>\n    </div></section>';
  write("guides/index.html", layout({
    title: "Golf Simulator & Golf Tech Buying Guides | Golf Sim Tracker",
    description: "Buying guides for garage and basement golf simulators, launch monitor deals, and golf GPS watches and wearable golf tech. Prices checked " + CHECKED + ".",
    canonical: "/guides/", prefix, current: "guides/", body,
    jsonld: [breadcrumbLd([["guides/", "Guides"]]), {
      "@context": "https://schema.org", "@type": "ItemList", name: "Golf Sim Tracker guides",
      itemListElement: GUIDES.map((g, i) => ({ "@type": "ListItem", position: i + 1, name: g.title, url: SITE + "/guides/" + g.slug + "/" }))
    }]
  }), { canonical: "/guides/" });
}

function guideGarage() {
  const prefix = "../../";
  const slug = "best-garage-golf-simulator-setups-2027";
  const under3k = ["garmin-r10-sig-diy-studio-package", "rapsodo-mlm2pro-sig-diy-studio-package"];
  const diyUnder3k = ["garmin-approach-r10", "carls-diy-enclosure-kit", "carls-hotshot-mat-system"];
  const mid5k = ["garmin-r50-sig-diy-studio-package", "skytrak-st-max-swingbay", "bushnell-launch-pro-sig-diy-studio-package"];
  const up10k = ["garmin-r50-playbetter-simstudio-essentials", "eye-mini-lite-home-package-carls", "garmin-r50-swingbay"];
  const all = [...under3k, ...mid5k, ...up10k].map(P);
  const faqs = [
    { q: "How much does a garage golf simulator cost?", a: "Using prices checked " + CHECKED + ", tracked studio packages start at " + money(bp("garmin-r10-sig-diy-studio-package").price) + " for the Garmin Approach R10 SIG DIY Golf Simulator Studio Package. A build-it-yourself combination of the Garmin Approach R10 (" + money(bp("garmin-approach-r10").price) + "), Carl's DIY Golf Enclosure Kit (from " + money(bp("carls-diy-enclosure-kit").price) + ") and Carl's HotShot mat system (from " + money(bp("carls-hotshot-mat-system").price) + ") totals about " + money(sumPrices(diyUnder3k)) + " before a projector. Premium R50 packages such as the Garmin Approach R50 SwingBay are " + money(bp("garmin-r50-swingbay").price) + "." },
    { q: "What ceiling height does a garage golf simulator need?", a: "Most golfers need at least 9 ft of ceiling height for comfortable full driver swings, and 9.5–10 ft for taller players. Garages between 8.5 and 8.9 ft often work for irons and compact swings, while under 8.5 ft is generally too tight for full indoor swings. Garage door tracks, openers and lights hang below the ceiling, so measure to the lowest obstruction." },
    { q: "How wide should a garage be for a golf simulator?", a: "A single-handed setup with offset hitting can fit in 10–12 ft of width, while comfortable center hitting for both right- and left-handed players usually needs at least 13–14 ft. Our Room Size & Space Fit Calculator checks your width against each tracked enclosure." },
    { q: "Do I need a projector for a garage simulator?", a: "Only if you want the course image on an impact screen. Tracked BenQ golf simulator projectors start at " + money(bp("benq-tk710sti").price) + " for the BenQ TK710STi. Some launch monitors, such as the Garmin Approach R50 with its built-in touchscreen, can show data without a projector." }
  ];
  const rows = (list, extra) => list.map((s) => priceRow(P(s), prefix, extra ? extra(s) : "")).join("\n        ");
  const body = '    <section class="page-hero"><div class="wrap">\n      ' + crumbs(prefix, [["guides/", "Guides"], ["", "Best Garage Golf Simulator Setups by Budget (2027)"]]) + '\n      <span class="eyebrow"><span class="dot" aria-hidden="true"></span>Prices Checked ' + CHECKED + ' EST</span>\n      <h1>Best Garage Golf Simulator Setups by Budget: Under $3K, $5K &amp; $10K (2027)</h1>\n      <p>Winter is peak season for garage simulator builds. Here are garage setups grouped by budget, using prices we verified on retailer sites, plus the ceiling and width checks to make before you buy.</p>\n      <div class="hero-actions">\n        <a class="btn btn-gold" href="' + prefix + 'tools/room-size-calculator/">Check My Garage Size</a>\n        <a class="btn btn-ghost" href="' + prefix + 'tools/total-cost-calculator/">Estimate 3-Year Cost</a>\n      </div>\n    </div></section>\n    <section class="section"><div class="wrap prose">\n      <h2>Measure the garage before you shop</h2>\n      <ul class="notes">\n        <li><strong>Ceiling:</strong> at least 9 ft for comfortable full driver swings (9.5–10 ft for taller players). Measure to the lowest garage door track, opener or light fixture.</li>\n        <li><strong>Width:</strong> 10–12 ft can work for one-handed offset hitting; 13–14 ft is the comfortable target when both right- and left-handed golfers will play from the center.</li>\n        <li><strong>Depth:</strong> side-mounted photometric/camera launch monitors typically need ~12–14 ft of total depth; rear-mounted radar units sit 6–8 ft behind the ball and typically need ~16–20 ft.</li>\n        <li><strong>Enclosures:</strong> our calculator uses minimums of 8.5 ft ceiling and 9 ft width for the SIG8 and Carl\'s DIY enclosure kit, 9 ft ceiling and 11.5 ft width for the SIG10, and 9.5 ft ceiling and 13 ft width for the SIG12.</li>\n      </ul>\n      <p>Run your exact numbers through the <a href="' + prefix + 'tools/room-size-calculator/">Room Size &amp; Space Fit Calculator</a>. If your garage ceiling is under 9 ft, read our <a href="' + prefix + 'guides/best-basement-golf-simulator-low-ceilings/">basement &amp; low-ceiling simulator guide</a>.</p>\n\n      <h2>Under $3,000: starter garage simulator packages</h2>\n      <div class="table-wrap"><table class="stack">' + priceTableHead + '<tbody>\n        ' + rows(under3k) + '\n        ' + priceRow(P("garmin-approach-r10"), prefix, "Launch monitor only") + '\n        ' + priceRow(P("rapsodo-mlm2pro"), prefix, "Launch monitor only") + '\n      </tbody></table></div>\n      <p>The <a href="' + prefix + 'products/garmin-r10-sig-diy-studio-package/">Garmin Approach R10 SIG DIY Studio Package</a> is ' + money(bp("garmin-r10-sig-diy-studio-package").price) + ' (compare-at ' + money(bp("garmin-r10-sig-diy-studio-package").was) + '), and the <a href="' + prefix + 'products/rapsodo-mlm2pro-sig-diy-studio-package/">Rapsodo MLM2PRO SIG DIY Studio Package</a> is ' + money(bp("rapsodo-mlm2pro-sig-diy-studio-package").price) + ' (compare-at ' + money(bp("rapsodo-mlm2pro-sig-diy-studio-package").was) + '). Both are built around rear-mounted portable units, so plan on roughly 16–20 ft of garage depth.</p>\n      <p><strong>Build-your-own under $3K:</strong> ' + link("garmin-approach-r10", prefix) + ' (' + money(bp("garmin-approach-r10").price) + ') + ' + link("carls-diy-enclosure-kit", prefix) + ' (from ' + money(bp("carls-diy-enclosure-kit").price) + ') + ' + link("carls-hotshot-mat-system", prefix) + ' (from ' + money(bp("carls-hotshot-mat-system").price) + ') = about <strong>' + money(sumPrices(diyUnder3k)) + '</strong> before a projector or hitting net. Prefer a side-mounted camera unit? The ' + link("uneekor-eye-mini-core", prefix) + ' is ' + money(bp("uneekor-eye-mini-core").price) + ' at Carl\'s Place and needs less depth (~12–14 ft).</p>\n\n      <h2>Around $5,000: camera-based garage studios</h2>\n      <div class="table-wrap"><table class="stack">' + priceTableHead + '<tbody>\n        ' + rows(mid5k) + '\n        ' + priceRow(P("skytrak-st-max"), prefix, "Launch monitor only") + '\n        ' + priceRow(P("uneekor-eye-mini-lite"), prefix, "Launch monitor only") + '\n      </tbody></table></div>\n      <p>The <a href="' + prefix + 'products/garmin-r50-sig-diy-studio-package/">Garmin Approach R50 SIG DIY Studio Package</a> is ' + money(bp("garmin-r50-sig-diy-studio-package").price) + ' (compare-at ' + money(bp("garmin-r50-sig-diy-studio-package").was) + '); Shop Indoor Golf notes the hitting mat is optional, from $549.99. The <a href="' + prefix + 'products/skytrak-st-max-swingbay/">SkyTrak ST Max SwingBay</a> is from ' + money(bp("skytrak-st-max-swingbay").price) + ', and the <a href="' + prefix + 'products/bushnell-launch-pro-sig-diy-studio-package/">Bushnell Launch Pro SIG DIY Studio Package</a> is ' + money(bp("bushnell-launch-pro-sig-diy-studio-package").price) + '. Side-mounted units such as the ' + link("skytrak-st-max", prefix) + ' (' + money(bp("skytrak-st-max").price) + ') suit shallower garages. See <a href="' + prefix + 'compare/skytrak-st-max-vs-uneekor-eye-mini-lite/">SkyTrak ST MAX vs. Uneekor EYE MINI LITE</a>.</p>\n\n      <h2>$7,000–$10,000: premium garage studios</h2>\n      <div class="table-wrap"><table class="stack">' + priceTableHead + '<tbody>\n        ' + rows(up10k) + '\n        ' + priceRow(P("benq-ak700st"), prefix, "4K short-throw laser projector") + '\n      </tbody></table></div>\n      <p>The <a href="' + prefix + 'products/garmin-r50-playbetter-simstudio-essentials/">Garmin Approach R50 PlayBetter SimStudio Essentials Package</a> (' + money(bp("garmin-r50-playbetter-simstudio-essentials").price) + ') includes an impact screen, enclosure, hitting mat and projector. The <a href="' + prefix + 'products/eye-mini-lite-home-package-carls/">EYE MINI Lite Home Golf Simulator Package</a> is ' + money(bp("eye-mini-lite-home-package-carls").price) + ', and the <a href="' + prefix + 'products/garmin-r50-swingbay/">Garmin Approach R50 SwingBay</a> is ' + money(bp("garmin-r50-swingbay").price) + ' (was ' + money(bp("garmin-r50-swingbay").was) + ').</p>\n\n      <h2>Projectors, screens &amp; mats to finish the bay</h2>\n      <div class="table-wrap"><table class="stack">' + priceTableHead + '<tbody>\n        ' + rows(["benq-tk710sti", "benq-ah700st", "benq-ak700st", "sigpro-premium-impact-screen", "sigpro-3d-5x5-mat", "sigpro-softy-4x7-mat"]) + '\n      </tbody></table></div>\n\n      <h2>Budget the software too</h2>\n      <p>Subscriptions can change the real cost. For example, PlayBetter lists the Rapsodo Premium Membership at $199.99 annually after a free 21-day trial, and Shop Indoor Golf lists SkyTrak memberships from $99.99/yr. Use the <a href="' + prefix + 'tools/total-cost-calculator/">True 3-Year Cost Calculator</a> to add hardware and software together. More options are in our <a href="' + prefix + 'guides/best-home-golf-simulators-2026/">Best Home Golf Simulators 2026</a> guide and the <a href="' + prefix + 'simulators/">Home Simulators hub</a>.</p>\n\n      <h2>Garage golf simulator FAQs</h2>\n      ' + faqBlock(faqs) + '\n      ' + priceNote() + '\n    </div></section>\n' + moreGuides(prefix, slug);
  write("guides/" + slug + "/index.html", layout({
    title: "Best Garage Golf Simulator Setups by Budget: Under $3K, $5K & $10K (2027) | Golf Sim Tracker",
    description: "Best garage golf simulator setups by budget for 2027: under $3K, $5K and $10K builds with verified prices, ceiling and width callouts, and links to our room size and cost calculators. Checked " + CHECKED + ".",
    canonical: "/guides/" + slug + "/", prefix, current: "guides/", body, ogType: "article",
    jsonld: [articleLdFor("Best Garage Golf Simulator Setups by Budget: Under $3K, $5K & $10K (2027)", slug), itemListLd("Garage golf simulator setups by budget", all, "/simulators/"), faqLd(faqs), breadcrumbLd([["guides/", "Guides"], ["guides/" + slug + "/", "Best Garage Golf Simulator Setups by Budget (2027)"]])]
  }), { canonical: "/guides/" + slug + "/" });
}

function guideBasement() {
  const prefix = "../../";
  const slug = "best-basement-golf-simulator-low-ceilings";
  const camera = ["uneekor-eye-mini-core", "skytrak-st-max", "uneekor-eye-mini-lite", "bushnell-launch-pro", "uneekor-eye-mini", "foresight-gc3", "garmin-approach-r50"];
  const radar = ["garmin-approach-r10", "rapsodo-mlm2pro", "flightscope-mevo-plus", "flightscope-mevo-gen2", "rapsodo-mlm2xpro"];
  const enclosures = ["sig8-enclosure", "carls-diy-enclosure-kit", "sigpro-premium-impact-screen", "carls-premium-impact-screen", "sig10-enclosure"];
  const projectors = ["benq-tk710sti", "benq-ah700st", "benq-ak700st"];
  const all = [...camera, ...radar, ...enclosures, ...projectors].map(P);
  const faqs = [
    { q: "Can I build a golf simulator in a basement with an 8 ft ceiling?", a: "It is tight. Our Room Size & Space Fit Calculator treats ceilings under 8.5 ft as generally too tight for full indoor swings, and 8.5–8.9 ft as workable for irons and compact swings for many golfers. Measure from the floor to the lowest duct, beam, pipe or light, not to the drywall." },
    { q: "Is a radar or camera launch monitor better for a low-ceiling basement?", a: "Ceiling height affects every full swing the same way, but room depth differs. Side-mounted photometric/camera launch monitors (SkyTrak, Uneekor EYE MINI models, Garmin R50, Bushnell Launch Pro, Foresight GC3) typically need ~12–14 ft of total depth, while rear-mounted radar units (Garmin R10, Rapsodo MLM2PRO, FlightScope Mevo) typically need ~16–20 ft. In a shallow basement, a side-mounted camera unit usually fits better." },
    { q: "Which enclosure fits a low-ceiling room?", a: "Our calculator lists the SIG8 Golf Simulator Enclosure (compact ~8 ft 4 in wide frame) and Carl's DIY Golf Enclosure Kit (configurable sizes) with minimums of 8.5 ft ceiling and 9 ft width. Impact screens alone, such as the SIGPRO Premium and Carl's Place Premium screens, are listed with an 8 ft ceiling minimum when hung on a custom frame." },
    { q: "Why use a short-throw projector in a basement?", a: "A short-throw projector can be mounted closer to the impact screen, which helps keep it out of the swing path and reduces shadows in a compact room. All three BenQ projectors we track are listed by retailers as short-throw golf simulator projectors." }
  ];
  const rows = (list, extra) => list.map((s) => priceRow(P(s), prefix, extra ? extra(s) : "")).join("\n        ");
  const camNote = (s) => esc(getSpecs(P(s)).tech) + " &middot; " + esc(getSpecs(P(s)).space);
  const body = '    <section class="page-hero"><div class="wrap">\n      ' + crumbs(prefix, [["guides/", "Guides"], ["", "Best Basement & Low-Ceiling Golf Simulator Setups (8ft–9ft)"]]) + '\n      <span class="eyebrow"><span class="dot" aria-hidden="true"></span>Prices Checked ' + CHECKED + ' EST</span>\n      <h1>Best Basement &amp; Low-Ceiling Golf Simulator Setups (8ft–9ft Guide)</h1>\n      <p>Basements are a popular winter simulator space, but ceiling height and depth decide what fits. This guide compares radar and photometric camera launch monitors for tight rooms, walks through the clearance math, and lists compact enclosures and short-throw projectors from our tracked catalog.</p>\n      <div class="hero-actions">\n        <a class="btn btn-gold" href="' + prefix + 'tools/room-size-calculator/">Check My Basement Size</a>\n        <a class="btn btn-ghost" href="' + prefix + 'tools/total-cost-calculator/">Estimate 3-Year Cost</a>\n      </div>\n    </div></section>\n    <section class="section"><div class="wrap prose">\n      <h2>Ceiling clearance math for 8 ft to 9 ft rooms</h2>\n      <div class="table-wrap"><table class="stack"><thead><tr><th>Measured ceiling (to lowest obstruction)</th><th>What our calculator says</th></tr></thead><tbody>\n        <tr><td data-label="Ceiling">Under 8.5 ft</td><td data-label="Guidance">Generally too tight for full indoor swings.</td></tr>\n        <tr><td data-label="Ceiling">8.5–8.9 ft</td><td data-label="Guidance">Often works for irons and compact swings; tall golfers or drivers may feel tight.</td></tr>\n        <tr><td data-label="Ceiling">9 ft and up</td><td data-label="Guidance">Comfortable full driver swings for most golfers; 9.5–10 ft for taller players.</td></tr>\n      </tbody></table></div>\n      <p>Measure to the lowest point: basement ducts, beams, pipes and light fixtures all reduce usable height. Then enter your ceiling, width and depth in the <a href="' + prefix + 'tools/room-size-calculator/">Room Size &amp; Space Fit Calculator</a> to see which tracked launch monitors and enclosures fit.</p>\n\n      <h2>Radar vs. photometric camera launch monitors in tight rooms</h2>\n      <p>The launch monitor does not change how much ceiling your swing needs, but it changes how much <em>depth</em> the room needs:</p>\n      <ul class="notes">\n        <li><strong>Side-mounted photometric/camera units</strong> sit beside the ball and typically need ~12–14 ft of total depth. That makes them the usual choice for shallow basements.</li>\n        <li><strong>Rear-mounted radar units</strong> sit 6–8 ft behind the ball and typically need ~16–20 ft of total depth, so they suit longer basement rooms.</li>\n      </ul>\n      <h3>Side-mounted camera launch monitors (~12–14 ft depth)</h3>\n      <div class="table-wrap"><table class="stack">' + priceTableHead + '<tbody>\n        ' + rows(camera, camNote) + '\n      </tbody></table></div>\n      <h3>Rear-mounted radar launch monitors (~16–20 ft depth)</h3>\n      <div class="table-wrap"><table class="stack">' + priceTableHead + '<tbody>\n        ' + rows(radar, camNote) + '\n      </tbody></table></div>\n      <p>The lowest-priced side-mounted option we track is the ' + link("uneekor-eye-mini-core", prefix) + ' at ' + money(bp("uneekor-eye-mini-core").price) + ' (Carl\'s Place). Compare popular pairings in <a href="' + prefix + 'compare/skytrak-st-max-vs-uneekor-eye-mini-lite/">SkyTrak ST MAX vs. Uneekor EYE MINI LITE</a> and <a href="' + prefix + 'compare/rapsodo-mlm2pro-vs-garmin-approach-r10/">Rapsodo MLM2PRO vs. Garmin R10</a>.</p>\n\n      <h2>Width: leave room for the follow-through</h2>\n      <p>A single-handed setup with offset hitting can fit in 10–12 ft of width, while comfortable center hitting for both right- and left-handed players usually needs at least 13–14 ft. In a narrow basement, plan the hitting position for the golfer who plays most.</p>\n\n      <h2>Compact enclosures &amp; impact screens for low ceilings</h2>\n      <div class="table-wrap"><table class="stack">' + priceTableHead + '<tbody>\n        ' + rows(enclosures) + '\n      </tbody></table></div>\n      <p>Calculator minimums: ' + link("sig8-enclosure", prefix) + ' (compact ~8 ft 4 in wide frame) and ' + link("carls-diy-enclosure-kit", prefix) + ' (configurable sizes, 8x8 to 9x15+) need 8.5 ft ceiling and 9 ft width; the impact screens alone are listed with an 8 ft ceiling and 8.5 ft width minimum on a custom frame; the ' + link("sig10-enclosure", prefix) + ' needs 9 ft ceiling and 11.5 ft width.</p>\n\n      <h2>Short-throw projectors for basement bays</h2>\n      <div class="table-wrap"><table class="stack">' + priceTableHead + '<tbody>\n        ' + rows(projectors) + '\n      </tbody></table></div>\n      <p>Shop Indoor Golf lists the ' + link("benq-ah700st", prefix) + ' as 1080p, 4,000 lumens, and PlayBetter lists the ' + link("benq-ak700st", prefix) + ' as a 4,000-lumen 4K short-throw laser golf simulator projector. Check the throw ratio and mounting position against your screen size before ordering.</p>\n\n      <h2>Basement build budgets</h2>\n      <p>For complete builds grouped by budget, see <a href="' + prefix + 'guides/best-garage-golf-simulator-setups-2027/">Best Garage Golf Simulator Setups by Budget</a> (the same packages work in a basement) and estimate subscriptions with the <a href="' + prefix + 'tools/total-cost-calculator/">True 3-Year Cost Calculator</a>. Browse every unit on the <a href="' + prefix + 'simulators/">Home Simulators &amp; Launch Monitors</a> hub.</p>\n\n      <h2>Basement &amp; low-ceiling simulator FAQs</h2>\n      ' + faqBlock(faqs) + '\n      ' + priceNote() + '\n    </div></section>\n' + moreGuides(prefix, slug);
  write("guides/" + slug + "/index.html", layout({
    title: "Best Basement & Low-Ceiling Golf Simulator Setups (8ft–9ft Guide) | Golf Sim Tracker",
    description: "Basement and low-ceiling golf simulator guide for 8–9 ft ceilings: radar vs. photometric camera launch monitors, clearance math, compact enclosures and short-throw projectors with verified prices. Checked " + CHECKED + ".",
    canonical: "/guides/" + slug + "/", prefix, current: "guides/", body, ogType: "article",
    jsonld: [articleLdFor("Best Basement & Low-Ceiling Golf Simulator Setups (8ft–9ft Guide)", slug), itemListLd("Basement and low-ceiling golf simulator gear", all, "/simulators/"), faqLd(faqs), breadcrumbLd([["guides/", "Guides"], ["guides/" + slug + "/", "Best Basement & Low-Ceiling Golf Simulator Setups (8ft–9ft)"]])]
  }), { canonical: "/guides/" + slug + "/" });
}

const WEARABLE_NOTES = {
  "garmin-approach-s12": { type: "GPS watch", battery: "Up to 30 hrs GPS mode (Amazon)", sub: "No subscription listed; CT10 shot tracking sensors sold separately" },
  "bushnell-ion-elite": { type: "GPS watch (slope)", battery: "See retailer listing", sub: "Bushnell manual: no membership fees" },
  "skycaddie-lx5": { type: "GPS watch (AMOLED)", battery: "Up to two rounds (Amazon)", sub: "3-year prepaid worldwide map membership included" },
  "shot-scope-v5": { type: "GPS watch + shot tracking tags", battery: "2+ rounds GPS mode (PlayBetter)", sub: "No subscription fees (PlayBetter)" },
  "garmin-approach-s44": { type: "GPS smartwatch (AMOLED)", battery: "Up to 15 hrs GPS / 10 days smartwatch (PlayBetter)", sub: "PlaysLike needs Garmin Golf membership ($9.99/mo or $99.99/yr)" },
  "voice-caddie-a2": { type: "GPS watch (touchscreen)", battery: "10 hrs golf mode / 9–10 days watch mode", sub: "See retailer listing" },
  "garmin-approach-s50": { type: "GPS smartwatch (AMOLED)", battery: "Up to 15 hrs GPS / 10 days smartwatch (PlayBetter)", sub: "Touch Targeting needs Garmin Golf membership" },
  "garmin-approach-s70": { type: "GPS smartwatch (AMOLED)", battery: "Up to 20 hrs GPS / 16 days smartwatch (Amazon)", sub: "Green contour data needs Garmin Golf membership" },
  "garmin-approach-s72": { type: "GPS smartwatch (titanium)", battery: "47mm: up to 20 hrs golf / 16 days smartwatch (Amazon)", sub: "Aerial imagery & green reading need Garmin Golf membership" },
  "arccos-gen-4-smart-sensors": { type: "Club sensors (shot tracker)", battery: "Up to 2 years, non-replaceable (PlayBetter)", sub: "1st year app membership included (new members); required after" }
};

function guideWearable() {
  const prefix = "../../";
  const slug = "best-golf-gps-watches-wearable-tech-2027";
  const list = products.filter((p) => p.category === "wearable").sort((a, b) => (bp(a.slug)?.price ?? 1e9) - (bp(b.slug)?.price ?? 1e9));
  const rows = list.map((p) => {
    const n = WEARABLE_NOTES[p.slug] || {};
    const b = bestOffer(p);
    const d = bestDrop(p);
    return '<tr><td data-label="Product"><a href="' + productHref(p, prefix) + '">' + esc(p.name) + '</a></td><td data-label="Type">' + esc(n.type || "Wearable golf tech") + '</td><td class="num" data-label="Best price">' + money(b ? b.price : null) + (d && b && pct(b) ? ' <span class="badge badge-drop">' + pct(b) + '% off</span>' : "") + '</td><td data-label="Retailer">' + (b ? esc(rname(b.retailer)) : "—") + '</td><td data-label="Battery">' + esc(n.battery || "—") + '</td><td data-label="Subscription">' + esc(n.sub || "—") + '</td><td class="num" data-label="Deal">' + (b ? out(b.retailer, p.slug, b.url, "Check at " + esc(rshort(b.retailer)), "btn btn-cta btn-sm") : "—") + '</td></tr>';
  }).join("\n        ");
  const cheapest = list[0];
  const faqs = [
    { q: "What is the best budget golf GPS watch?", a: "Among the wearable golf tech we track on " + CHECKED + ", the lowest verified prices were the " + cheapest.name + " at " + money(bp(cheapest.slug).price) + " and the Bushnell iON Elite at " + money(bp("bushnell-ion-elite").price) + ". The SkyCaddie LX5 was " + money(bp("skycaddie-lx5").price) + " on Amazon and includes a 3-year prepaid map membership." },
    { q: "Do golf GPS watches need a subscription?", a: "It depends on the model. PlayBetter says the Shot Scope V5 has no subscription fees, ever, and Bushnell's manual says the iON Elite needs no membership fees. Some Garmin features are tied to a Garmin Golf membership: PlayBetter lists it at $9.99/mo or $99.99/year and says PlaysLike Distance on the Approach S44 requires it." },
    { q: "How do wearable shot trackers like Arccos and Shot Scope work?", a: "Arccos Gen 4 Smart Sensors screw into each club (15 sensors plus a putter sensor) and track shots automatically through the Arccos app on a phone or Apple Watch. The Shot Scope V5 watch comes with 16 shot tracking tags and records shots on the watch. Both give club-distance and performance data after the round." },
    { q: "Are golf GPS watches good winter gifts?", a: "Golf GPS watches and shot trackers are popular holiday and off-season gifts because they work on any course once the season starts. Prices change often, so check the dated prices on each product page and confirm live pricing with the retailer." }
  ];
  const body = '    <section class="page-hero"><div class="wrap">\n      ' + crumbs(prefix, [["guides/", "Guides"], ["", "Best Golf GPS Watches & Wearable Golf Tech (2027)"]]) + '\n      <span class="eyebrow"><span class="dot" aria-hidden="true"></span>Prices Checked ' + CHECKED + ' EST</span>\n      <h1>Best Golf GPS Watches &amp; Wearable Golf Tech (2027 Buyer\'s Guide &amp; Price Tracker)</h1>\n      <p>Compare ' + list.length + ' tracked golf GPS watches, wearable shot-tracking sensors and wrist golf tech with verified retailer prices, battery life and subscription notes. Every price below was checked on the retailer\'s own page or listing on ' + CHECKED + '.</p>\n      <div class="hero-actions">\n        <a class="btn btn-gold" href="' + prefix + 'range-golf-tech/#cat-wearable">Browse Wearable Golf Tech Deals</a>\n        <a class="btn btn-ghost" href="' + prefix + 'range-golf-tech/">Range &amp; Golf Tech Hub</a>\n      </div>\n    </div></section>\n    <section class="section"><div class="wrap prose">\n      <h2>Golf GPS watches &amp; wearable shot trackers compared</h2>\n      <div class="table-wrap"><table class="stack"><thead><tr><th>Product</th><th>Type</th><th class="num">Best verified price</th><th>Retailer</th><th>Battery</th><th>Subscription</th><th class="num">Check price</th></tr></thead><tbody>\n        ' + rows + '\n      </tbody></table></div>\n      <p class="note-small">Sorted by lowest verified in-stock price. Some listings vary by size or color; see each product page for variant notes.</p>\n\n      <h2>Budget golf GPS watches: under $250</h2>\n      <p>The ' + link("garmin-approach-s12", prefix) + ' is ' + money(bp("garmin-approach-s12").price) + ' on Amazon (list ' + money(bp("garmin-approach-s12").was) + '), with 42,000+ preloaded courses and up to 30 hours of GPS battery. The ' + link("bushnell-ion-elite", prefix) + ' is ' + money(bp("bushnell-ion-elite").price) + ' (compare-at ' + money(bp("bushnell-ion-elite").was) + ') and adds Bushnell slope-compensated distances. The ' + link("skycaddie-lx5", prefix) + ' is ' + money(bp("skycaddie-lx5").price) + ' on Amazon with a 3-year prepaid worldwide map membership. The ' + link("shot-scope-v5", prefix) + ' is ' + money(bp("shot-scope-v5").price) + ' (was ' + money(bp("shot-scope-v5").was) + ') at PlayBetter and includes 16 shot tracking tags with no subscription fees. The ' + link("garmin-approach-s44", prefix) + ' and ' + link("voice-caddie-a2", prefix) + ' are both ' + money(bp("garmin-approach-s44").price) + '.</p>\n\n      <h2>Premium golf GPS smartwatches</h2>\n      <p>The ' + link("garmin-approach-s50", prefix) + ' is ' + money(bp("garmin-approach-s50").price) + ' (was ' + money(bp("garmin-approach-s50").was) + ') with PlaysLike distances. The ' + link("garmin-approach-s70", prefix) + ' starts at ' + money(bp("garmin-approach-s70").price) + ' for the 42mm models at PlayBetter and Shop Indoor Golf. The ' + link("garmin-approach-s72", prefix) + ', which PlayBetter calls Garmin\'s most advanced golf watch, is ' + money(bp("garmin-approach-s72").price) + ' and adds swing and putting metrics.</p>\n\n      <h2>Wearable shot-tracking sensors</h2>\n      <p>' + link("arccos-gen-4-smart-sensors", prefix) + ' are ' + money(bp("arccos-gen-4-smart-sensors").price) + ' (compare-at ' + money(bp("arccos-gen-4-smart-sensors").was) + ') at PlayBetter and on Amazon, with the first year of the Arccos app included for new members; a membership is required after the first year. PlayBetter lists sensor battery life at up to 2 years. The Shot Scope V5 pairs a GPS watch with clip-on tags, so it covers both yardages and automatic shot tracking in one purchase.</p>\n\n      <h2>Pair with a rangefinder or practice indoors this winter</h2>\n      <p>Many golfers pair a watch with a laser. See our <a href="' + prefix + 'compare/bushnell-pro-x3-plus-link-vs-garmin-approach-z30/">Bushnell Pro X3+ LINK vs. Garmin Approach Z30</a> comparison and the <a href="' + prefix + 'range-golf-tech/">Range &amp; Golf Tech hub</a>. If you are practicing indoors until spring, our <a href="' + prefix + 'guides/best-garage-golf-simulator-setups-2027/">garage simulator setups by budget</a> and <a href="' + prefix + 'guides/best-basement-golf-simulator-low-ceilings/">basement &amp; low-ceiling guide</a> cover winter simulator builds.</p>\n\n      <h2>Golf GPS watch &amp; wearable tech FAQs</h2>\n      ' + faqBlock(faqs) + '\n      ' + priceNote() + '\n    </div></section>\n' + moreGuides(prefix, slug);
  write("guides/" + slug + "/index.html", layout({
    title: "Best Golf GPS Watches & Wearable Golf Tech (2027 Buyer's Guide & Price Tracker) | Golf Sim Tracker",
    description: "Best golf GPS watches and wearable golf tech for 2027: Garmin Approach, Bushnell, Shot Scope, Arccos, SkyCaddie and Voice Caddie compared with verified prices, battery and subscription notes. Checked " + CHECKED + ".",
    canonical: "/guides/" + slug + "/", prefix, current: "guides/", body, ogType: "article",
    jsonld: [articleLdFor("Best Golf GPS Watches & Wearable Golf Tech (2027 Buyer's Guide & Price Tracker)", slug), itemListLd("Golf GPS watches and wearable golf tech", list, "/range-golf-tech/"), faqLd(faqs), breadcrumbLd([["guides/", "Guides"], ["guides/" + slug + "/", "Best Golf GPS Watches & Wearable Golf Tech (2027)"]])]
  }), { canonical: "/guides/" + slug + "/" });
}

function staticPages() {
  simplePage({
    dir: "about", current: "about/",
    title: "About & How We Verify Prices | Golf Sim Tracker",
    h1: "About Golf Sim Tracker",
    description: "How Golf Sim Tracker tracks and verifies home golf simulator, launch monitor and golf tech prices across specialty retailers.",
    content: `<p>Golf Sim Tracker is an independent price tracker for home golf simulators, launch monitors, enclosures, hitting mats, projectors, and golf tech. We compare real prices across six retailers—Rain or Shine Golf, PlayBetter, Carl's Place, Shop Indoor Golf, Bushnell Golf, and Amazon—so shoppers can spot real discounts without guessing.</p>
    <h2 id="methodology">How We Track &amp; Verify Prices</h2>
    <ul class="notes">
      <li><strong>Direct retailer verification:</strong> Every price in our catalog is read directly from the retailer's own product page or store listing and stamped with the exact check date (currently ${CHECKED} EST).</li>
      <li><strong>Twice-weekly automated checks:</strong> Our verification routine runs twice weekly (Tuesdays and Fridays), updating prices only when verified changes occur and appending dated snapshots to our 90-day price history tracker.</li>
      <li><strong>Honest savings math:</strong> Percentage drops and dollar savings are calculated strictly from the retailer's own crossed-out or regular list price—never inflated MSRPs.</li>
      <li><strong>Out-of-stock exclusion:</strong> Out-of-stock, discontinued, and end-of-life listings are clearly labeled and excluded from "Best Verified Price" rankings.</li>
      <li><strong>Independent ranking:</strong> Prices are sorted lowest verified price first. On $500+ hardware where a 30-day specialty simulator retailer ties Amazon's price, we highlight the specialty retailer first for better simulator support and return windows.</li>
    </ul>
    <h2>Contact &amp; Corrections</h2>
    <p>Spotted a price change or out-of-stock item before our next Tuesday/Friday sweep? Confirm live pricing on the retailer's checkout page—retailer promotions can change at any time.</p>`
  });

  simplePage({
    dir: "affiliate-disclosure", current: "affiliate-disclosure/",
    title: "Affiliate Disclosure | Golf Sim Tracker",
    h1: "Affiliate Disclosure",
    description: "FTC affiliate disclosure and Amazon Associates notice for golfsimtracker.com.",
    content: `<p>In accordance with Federal Trade Commission (FTC) guidelines (16 CFR Part 255), Golf Sim Tracker discloses that some outbound product links on this website are affiliate links. If you click an affiliate link and make a qualifying purchase, we may earn a commission at no additional cost to you.</p>
    <p><strong>Amazon Associates notice:</strong> As an Amazon Associate I earn from qualifying purchases.</p>
    <h2>How Our Links Work</h2>
    <ul class="notes">
      <li><strong>Amazon links:</strong> Direct, uncloaked <code>amazon.com</code> URLs carrying our Amazon Associates tracking ID (<code>golfsimtracker-20</code>), accompanied by a verification timestamp.</li>
      <li><strong>Specialty golf simulator retailers:</strong> Links to Rain or Shine Golf, PlayBetter, Carl's Place, Shop Indoor Golf, and Bushnell Golf route through clean <code>/go/</code> redirects on this site and remain direct, untracked links until each respective affiliate program approves golfsimtracker.com.</li>
      <li><strong>Editorial independence:</strong> Commissions never affect which products we list, how we sort prices, or our comparison verdicts.</li>
    </ul>`
  });

  simplePage({
    dir: "privacy", current: "privacy/",
    title: "Privacy Policy | Golf Sim Tracker",
    h1: "Privacy Policy",
    description: "Privacy policy for golfsimtracker.com.",
    content: `<p>Golf Sim Tracker is a static informational website hosted on Cloudflare Pages. We do not require user accounts, do not sell personal data, and do not store payment information.</p>
    <h2>Cookies &amp; Outbound Links</h2>
    <p>When you click an outbound link to a retailer (such as Amazon, Rain or Shine Golf, PlayBetter, Carl's Place, Shop Indoor Golf, or Bushnell Golf), that retailer's own privacy policy and cookie practices apply. Affiliate networks may set a cookie on the retailer's site to attribute qualifying purchases.</p>
    <h2>Server &amp; Edge Logs</h2>
    <p>Cloudflare Pages may process standard HTTP request metadata (such as IP address, user agent, and requested URL) for security, DDoS protection, and delivery performance.</p>
    <h2>Price-Drop Email Alerts</h2>
    <p>If you voluntarily sign up for a "Notify me when this drops" alert, we collect only your <strong>email address</strong> and the <strong>product(s) you choose to track</strong>, along with the verified baseline price at sign-up. Subscriptions are stored in a Cloudflare D1 database solely to send double opt-in confirmation emails and verified price-drop alerts. We also store a temporary one-way cryptographic hash of your IP address for 15 minutes strictly for abuse and rate-limit protection.</p>
    <p>We never sell, rent, or share subscriber email addresses with third parties or retailers. Every email includes a one-click unsubscribe link and <code>List-Unsubscribe</code> header so you can opt out immediately at any time.</p>`
  });

  // 404.html
  write("404.html", layout({
    title: "Page Not Found | Golf Sim Tracker",
    description: "The requested page was not found on Golf Sim Tracker.",
    canonical: "/404.html", prefix: "/", current: "",
    body: `    <section class="page-hero"><div class="wrap"><h1>Page not found</h1><p>That link may have moved. Browse all ${products.length} tracked golf simulator and golf tech deals below.</p><div class="hero-actions"><a class="btn btn-gold" href="/">Back to Deal Tracker</a><a class="btn btn-ghost" href="/compare/">Comparisons</a><a class="btn btn-ghost" href="/tools/">Calculators</a></div></div></section>`
  }), { indexable: false });
}

function seoFiles() {
  // _redirects (non-Amazon /go/ 302 redirects ONLY)
  const redirectLines = [
    "# Golf Sim Tracker — non-Amazon outbound redirects (generated deterministically)",
    "# Amazon links are ALWAYS direct uncloaked amazon.com URLs per Amazon Associates Operating Agreement.",
    ...[...redirects.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([from, to]) => `${from} ${to} 302`)
  ];
  write("_redirects", redirectLines.join("\n") + "\n", { indexable: false });

  // _headers
  write("_headers", `# Cloudflare Pages headers
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: SAMEORIGIN
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains

/assets/*
  Cache-Control: public, max-age=31536000, immutable

/data/*
  Cache-Control: public, max-age=31536000, immutable

/*.html
  Cache-Control: public, max-age=0, must-revalidate
`, { indexable: false });

  // robots.txt
  write("robots.txt", `User-agent: *
Allow: /
Disallow: /go/

Sitemap: ${SITE}/sitemap.xml
`, { indexable: false });

  // sitemap.xml
  const uniqueUrls = [...new Set(indexableUrls)];
  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${uniqueUrls.map((u) => `  <url><loc>${SITE}${u}</loc><lastmod>${LASTMOD_ISO}</lastmod></url>`).join("\n")}
</urlset>
`;
  write("sitemap.xml", sitemapXml, { indexable: false });

  // llms.txt
  write("llms.txt", `# Golf Sim Tracker
> Verified home golf simulator, launch monitor, and golf tech deal tracker across 6 retailers. Prices checked ${CHECKED} EST.

## Biggest Verified Price Drops Right Now
${products.map((p) => { const d = bestDrop(p); return d ? { p, d, sav: savings(d), pct: pct(d) } : null; }).filter(Boolean).sort((a, b) => b.sav - a.sav).slice(0, 5).map(({ p, d, sav, pct: dp }) => `- [${p.name}](${SITE}/products/${p.slug}/): ${d.from ? "from " : ""}${money(d.price)} (was ${money(d.was)}, save ${money(sav)} / ${dp}% off) at ${rname(d.retailer)}`).join("\n")}

## Main Hubs & Tools
- [Deal Tracker](${SITE}/): All ${products.length} tracked products with filters and Top 3 Verified Drops
- [Home Simulators & Launch Monitors](${SITE}/simulators/): Launch monitors, studio packages, enclosures, mats, and projectors
- [Range & Golf Tech](${SITE}/range-golf-tech/): Portable launch monitors, rangefinders, GPS watches, and practice bundles
- [Head-to-Head Comparisons](${SITE}/compare/): ${COMPARISONS.length} launch monitor, GPS watch & rangefinder matchups
${COMPARISONS.map((c) => `  - [${c.title}](${SITE}/compare/${c.slug}/)`).join("\n")}
- [Room Size & Space Fit Calculator](${SITE}/tools/room-size-calculator/): Interactive garage/basement dimension matcher
- [True 3-Year Cost Calculator](${SITE}/tools/total-cost-calculator/): Hardware + software subscription estimator

## Guides
- [Best Home Golf Simulators 2026](${SITE}/guides/best-home-golf-simulators-2026/)
- [Launch Monitor Deals Comparison](${SITE}/guides/launch-monitor-deals-comparison/)
- [All Buying Guides](${SITE}/guides/)
- [Best Garage Golf Simulator Setups by Budget (2027)](${SITE}/guides/best-garage-golf-simulator-setups-2027/)
- [Best Basement & Low-Ceiling Golf Simulator Setups (8ft–9ft)](${SITE}/guides/best-basement-golf-simulator-low-ceilings/)
- [Best Golf GPS Watches & Wearable Golf Tech (2027)](${SITE}/guides/best-golf-gps-watches-wearable-tech-2027/)
- [Wearable Golf Tech deals](${SITE}/range-golf-tech/#cat-wearable)

## All ${products.length} Product Price Comparisons
${products.map((p) => { const b = bestOffer(p); return `- [${p.name}](${SITE}/products/${p.slug}/): best verified price ${b ? (b.from ? "from " : "") + money(b.price) + " at " + rname(b.retailer) : "n/a"}`; }).join("\n")}

## About & Compliance
- [About & Verification Methodology](${SITE}/about/)
- [Affiliate Disclosure](${SITE}/affiliate-disclosure/)
- [Privacy Policy](${SITE}/privacy/)
`, { indexable: false });
}

// ---------- run ----------
homePage();
hubPage({
  dir: "simulators", lane: "sim",
  title: "Home Golf Simulator & Launch Monitor Prices | Golf Sim Tracker",
  h1: "Home Simulators & Launch Monitors",
  description: `Compare home golf simulator, launch monitor, studio package, enclosure, mat and projector prices across retailers. Checked ${CHECKED}.`,
  intro: "Side-by-side verified prices for launch monitors, turnkey studio packages, enclosures and impact screens, hitting mats, and golf simulator projectors.",
  cats: ["launch-monitor", "portable-lm", "studio-package", "enclosure", "mat", "projector"]
});
hubPage({
  dir: "range-golf-tech", lane: "range",
  title: "Golf GPS Watch, Wearable Golf Tech, Rangefinder & Portable Launch Monitor Deals | Golf Sim Tracker",
  h1: "Range & Golf Tech",
  description: `Deals on laser rangefinders, golf GPS watches, portable launch monitors and practice gear. Checked ${CHECKED}.`,
  intro: "Golf tech for every season: wearable golf tech (GPS watches and shot trackers), portable launch monitors, laser rangefinders, GPS handhelds, and practice bundles.",
  cats: ["wearable", "portable-lm", "launch-monitor", "rangefinder", "gps", "practice"]
});
products.forEach(productPage);
compareHub();
COMPARISONS.forEach(comparePage);
toolsPages();
guideBest();
guideDeals();
guidesHub();
guideGarage();
guideBasement();
guideWearable();
staticPages();
seoFiles();

const offerCount = products.reduce((n, p) => n + p.offers.length, 0);
console.log(`Generated ${written.length} files (${indexableUrls.length} indexable HTML pages): ${products.length} product pages, ${COMPARISONS.length} comparison pages, 2 calculators, ${GUIDES.length} guides + guides hub, ${redirects.size} /go/ redirects, ${offerCount} retailer offers.`);
