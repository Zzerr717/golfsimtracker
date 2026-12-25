#!/usr/bin/env node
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

const D = loadData("data/products.js").GST_DATA;
const A = loadData("data/affiliates.js").GST_AFFILIATES;
const { products, retailers, categories } = D;
const CHECKED = D.checkedLabel;
const CHECKED_ISO = D.checked;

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
  "garmin-approach-z30": { tech: "Laser Rangefinder + Range Relay", space: "On-course / Range", use: "Outdoor Course & Range", sub: "No subscription required (syncs with Garmin Approach watches/app)" }
};

function getSpecs(p) {
  if (PRODUCT_SPECS[p.slug]) return PRODUCT_SPECS[p.slug];
  if (p.category === "studio-package") return { tech: "Turnkey Simulator Bundle", space: "Confirm enclosure width/height & LM depth before ordering", use: "Indoor Home Simulator", sub: "Check bundle listing for included software trials/memberships" };
  if (p.category === "enclosure") return { tech: "Impact Screen / Enclosure System", space: "Verify ceiling height (8.5'–10'+) & room width", use: "Indoor Simulator Bay", sub: "No subscription required" };
  if (p.category === "mat") return { tech: "Commercial-Grade Hitting Mat", space: "Fits standard simulator bay footprints", use: "Indoor & Outdoor Practice", sub: "No subscription required" };
  if (p.category === "projector") return { tech: "Short-Throw Golf Sim Projector", space: "Short-throw ratio for ceiling/floor mount above hitting zone", use: "Indoor Simulator Bay", sub: "No subscription required" };
  if (p.category === "rangefinder") return { tech: "Laser Golf Rangefinder", space: "On-course / Driving Range", use: "Outdoor Golf", sub: "No subscription required" };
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
  }
];

// ---------- layout ----------
const NAV = [
  ["", "Deal Tracker"],
  ["simulators/", "Home Simulators"],
  ["range-golf-tech/", "Range & Golf Tech"],
  ["compare/", "Compare"],
  ["tools/", "Tools"],
  ["guides/best-home-golf-simulators-2026/", "Guides"],
  ["about/", "About"]
];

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
  <link rel="stylesheet" href="${prefix}assets/css/styles.css">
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
  <div class="ftc-bar" role="note" aria-label="Affiliate disclosure">
    <div class="wrap">
      <p><strong>Affiliate disclosure:</strong> Golf Sim Tracker may earn a commission from qualifying purchases at no extra cost to you. As an Amazon Associate I earn from qualifying purchases. <a href="${prefix}affiliate-disclosure/">Full disclosure</a> &middot; <a href="${prefix}about/#methodology">How we verify prices</a></p>
    </div>
  </div>
  <main id="main">
${body}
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
            <li><a href="${prefix}guides/best-home-golf-simulators-2026/">Best Home Golf Simulators 2026</a></li>
            <li><a href="${prefix}guides/launch-monitor-deals-comparison/">Launch Monitor Deals Comparison</a></li>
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
        <p>&copy; 2026 Golf Sim Tracker &middot; golfsimtracker.com &middot; Prices checked ${CHECKED} EST</p>
      </div>
    </div>
  </footer>
  <script src="${prefix}data/products.js" defer></script>
  <script src="${prefix}data/affiliates.js" defer></script>
  <script src="${prefix}assets/js/site.js" defer></script>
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
        <div class="rc-chips">${chips.map((c) => `<span class="rc-chip">${esc(c)}</span>`).join("")}</div>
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
        <div>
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

  const catOptions = Object.entries(categories).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("");
  const retOptions = Object.values(retailers).map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join("");

  const body = `    <section class="hero">
      <div class="wrap">
        <span class="eyebrow"><span class="dot" aria-hidden="true"></span>Prices Verified ${CHECKED} EST &middot; Updated Twice Weekly</span>
        <h1>Home Golf Simulator &amp; Launch Monitor Deal Tracker</h1>
        <p class="lede">Side-by-side verified prices across 6 golf simulator and golf tech retailers. Compare launch monitors, turnkey studio packages, enclosures, mats, projectors, and range tech—with zero fluff and transparent price history.</p>
        <div class="hero-actions">
          <a class="btn btn-gold" href="#tracker">Browse All ${products.length} Deals</a>
          <a class="btn btn-ghost" href="tools/room-size-calculator/">Room Size Fit Calculator</a>
          <a class="btn btn-ghost" href="tools/total-cost-calculator/">3-Year Cost Calculator</a>
          <a class="btn btn-ghost" href="compare/">Head-to-Head Comparisons</a>
        </div>
        <div class="hero-stats">
          <div class="stat"><b>${products.length}</b><span>Dedicated product pages</span></div>
          <div class="stat"><b>${offerCount}</b><span>Verified retailer prices</span></div>
          <div class="stat"><b>${dropCount}</b><span>Active verified price drops</span></div>
          <div class="stat"><b>6</b><span>Retailers tracked side by side</span></div>
        </div>
      </div>
    </section>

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

        <div class="budget-chips" role="group" aria-label="Budget filter">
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

    <section class="section" aria-labelledby="compare-h">
      <div class="wrap">
        <div class="section-head">
          <div><p class="kicker">Head-to-Head Matchups</p><h2 id="compare-h">Popular Launch Monitor &amp; Rangefinder Comparisons</h2></div>
          <p><a href="compare/">View all 5 comparisons &rarr;</a></p>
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
        </div>
      </div>
    </section>`;

  write("index.html", layout({
    title: "Golf Sim Tracker | Home Golf Simulator & Launch Monitor Deals",
    description: `Verified home golf simulator, launch monitor, and golf tech prices across 6 retailers. Compare 46 products, room fit, 3-year costs, and price history. Checked ${CHECKED}.`,
    canonical: "/", prefix, current: "", body,
    jsonld: [
      { "@context": "https://schema.org", "@type": "WebSite", name: "Golf Sim Tracker", url: SITE + "/", description: "Independent deal tracker for home golf simulators, launch monitors, and golf tech." },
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
${sections}`;
  write(`${dir}/index.html`, layout({
    title, description, canonical: `/${dir}/`, prefix, current: `${dir}/`, body,
    jsonld: [breadcrumbLd([[`${dir}/`, h1]]), itemListLd(h1, list, `/${dir}/`)]
  }), { canonical: `/${dir}/` });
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
    brand: { "@type": "Brand", name: p.brand },
    category: categories[p.category],
    description: p.summary,
    url: `${SITE}/products/${p.slug}/`
  };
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
        seller: { "@type": "Organization", name: rname(o.retailer) }
      }))
    };
  }

  const related = products
    .filter((q) => q.slug !== p.slug && (q.category === p.category || q.lanes.some((l) => p.lanes.includes(l))))
    .sort((a, b) => (a.category === p.category ? -1 : 1))
    .slice(0, 4);

  const relatedComparisons = COMPARISONS.filter((c) => c.a === p.slug || c.b === p.slug);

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
        <h1>${esc(p.name)} Price Comparison &amp; Deals</h1>
        <p>${esc(p.summary)}</p>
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
    </section>`;

  write(`products/${p.slug}/index.html`, layout({
    title: `${p.name} Price & Deals (${CHECKED}) | Golf Sim Tracker`,
    description: `${p.name} prices compared across ${p.offers.length} retailer${p.offers.length === 1 ? "" : "s"}${best ? `. Best verified price ${money(best.price)} at ${rname(best.retailer)}` : ""}. Checked ${CHECKED}.`,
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
    title: `${c.title} (${CHECKED}) | Golf Sim Tracker`,
    description: `${c.title}: verified prices (${money(ba?.price)} vs ${money(bb?.price)}), specs, room fit, and software comparison. Checked ${CHECKED}.`,
    canonical: `/compare/${c.slug}/`, prefix, current: "compare/", body, ogType: "article",
    jsonld: [articleLd, breadcrumbLd([["compare/", "Compare"], [`compare/${c.slug}/`, c.title]]), faqLd(c.faqs)]
  }), { canonical: `/compare/${c.slug}/` });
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
              <select id="tc-lm"></select>
            </div>
            <div class="calc-control">
              <label for="tc-enc" style="display:block;font-weight:700;margin-bottom:6px">Enclosure &amp; Impact Screen</label>
              <select id="tc-enc"></select>
            </div>
            <div class="calc-control">
              <label for="tc-mat" style="display:block;font-weight:700;margin-bottom:6px">Hitting Mat</label>
              <select id="tc-mat"></select>
            </div>
            <div class="calc-control">
              <label for="tc-proj" style="display:block;font-weight:700;margin-bottom:6px">Short-Throw Projector</label>
              <select id="tc-proj"></select>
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
              <div class="cost-kpi"><span>Upfront Hardware</span><strong id="tc-upfront">—</strong></div>
              <div class="cost-kpi"><span>Est. Annual Software</span><strong id="tc-annual">—</strong></div>
              <div class="cost-kpi is-total"><span>True 3-Year Total</span><strong id="tc-3yr">—</strong></div>
            </div>

            <div class="card-box">
              <h2 style="font-size:1.18rem;margin-bottom:10px">Selected Build Breakdown</h2>
              <div class="table-wrap">
                <table>
                  <thead><tr><th>Component</th><th>Selected Product</th><th class="num">Verified Cost</th></tr></thead>
                  <tbody id="tc-breakdown"></tbody>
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
      <p>The <a href="${prefix}products/skytrak-st-max/">SkyTrak ST MAX</a> is ${money(bestOffer(bySlug["skytrak-st-max"]).price)}, $1,300 below its $2,995 regular price. The <a href="${prefix}products/flightscope-mevo-gen2/">FlightScope Mevo Gen2</a> is ${money(bestOffer(bySlug["flightscope-mevo-gen2"]).price)}. The <a href="${prefix}products/uneekor-eye-mini-lite/">Uneekor EYE MINI LITE</a> is ${money(bestOffer(bySlug["uneekor-eye-mini-lite"]).price)} (compare <a href="${prefix}compare/skytrak-st-max-vs-uneekor-eye-mini-lite/">SkyTrak ST MAX vs. EYE MINI LITE</a>). The <a href="${prefix}products/uneekor-eye-mini/">Uneekor EYE MINI</a> is ${money(bestOffer(bySlug["uneekor-eye-mini"]).price)} at Rain or Shine, and the <a href="${prefix}products/bushnell-launch-pro/">Bushnell Launch Pro</a> is ${money(bestOffer(bySlug["bushnell-launch-pro"]).price)}.</p>

      <h2>Premium: $3,000 and up</h2>
      <p>The <a href="${prefix}products/foresight-gc3/">Foresight GC3</a> is ${money(bestOffer(bySlug["foresight-gc3"]).price)}, $3,000 below its $6,999 regular price. The <a href="${prefix}products/garmin-approach-r50/">Garmin Approach R50</a> is ${money(bestOffer(bySlug["garmin-approach-r50"]).price)}, $500 off (read <a href="${prefix}compare/garmin-approach-r50-vs-foresight-gc3/">Garmin R50 vs. Foresight GC3</a>).</p>

      <h2>Plan your space &amp; 3-year budget</h2>
      <p>Before ordering, check your ceiling height and depth with the <a href="${prefix}tools/room-size-calculator/">Room Size &amp; Space Fit Calculator</a> and estimate hardware plus annual subscriptions with the <a href="${prefix}tools/total-cost-calculator/">True 3-Year Cost Calculator</a>.</p>

      <h2>Frequently asked questions</h2>
      ${faqBlock(faqs)}
    </div></section>`;
  const articleLd = { "@context": "https://schema.org", "@type": "Article", headline: "Best Home Golf Simulators 2026: Prices & Buying Guide", dateModified: CHECKED_ISO, author: { "@type": "Organization", name: "Golf Sim Tracker" } };
  write("guides/best-home-golf-simulators-2026/index.html", layout({
    title: "Best Home Golf Simulators 2026: Prices & Buying Guide | Golf Sim Tracker",
    description: `Compare 2026 home golf simulator and launch monitor prices, from budget portable units to premium studio packages. Prices checked ${CHECKED}.`,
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
    <p>Cloudflare Pages may process standard HTTP request metadata (such as IP address, user agent, and requested URL) for security, DDoS protection, and delivery performance.</p>`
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
  Cache-Control: public, max-age=86400

/data/*
  Cache-Control: public, max-age=3600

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
${uniqueUrls.map((u) => `  <url><loc>${SITE}${u}</loc><lastmod>${CHECKED_ISO}</lastmod></url>`).join("\n")}
</urlset>
`;
  write("sitemap.xml", sitemapXml, { indexable: false });

  // llms.txt
  write("llms.txt", `# Golf Sim Tracker
> Verified home golf simulator, launch monitor, and golf tech deal tracker across 6 retailers. Prices checked ${CHECKED} EST.

## Main Hubs & Tools
- [Deal Tracker](${SITE}/): All ${products.length} tracked products with filters and Top 3 Verified Drops
- [Home Simulators & Launch Monitors](${SITE}/simulators/): Launch monitors, studio packages, enclosures, mats, and projectors
- [Range & Golf Tech](${SITE}/range-golf-tech/): Portable launch monitors, rangefinders, GPS watches, and practice bundles
- [Head-to-Head Comparisons](${SITE}/compare/): 5 flagship launch monitor & rangefinder matchups
- [Room Size & Space Fit Calculator](${SITE}/tools/room-size-calculator/): Interactive garage/basement dimension matcher
- [True 3-Year Cost Calculator](${SITE}/tools/total-cost-calculator/): Hardware + software subscription estimator

## Guides
- [Best Home Golf Simulators 2026](${SITE}/guides/best-home-golf-simulators-2026/)
- [Launch Monitor Deals Comparison](${SITE}/guides/launch-monitor-deals-comparison/)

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
  title: "Golf Rangefinder, GPS Watch & Portable Launch Monitor Deals | Golf Sim Tracker",
  h1: "Range & Golf Tech",
  description: `Deals on laser rangefinders, golf GPS watches, portable launch monitors and practice gear. Checked ${CHECKED}.`,
  intro: "Spring and summer golf tech: portable launch monitors, laser rangefinders, GPS watches and handhelds, and practice bundles.",
  cats: ["portable-lm", "launch-monitor", "rangefinder", "gps", "practice"]
});
products.forEach(productPage);
compareHub();
COMPARISONS.forEach(comparePage);
toolsPages();
guideBest();
guideDeals();
staticPages();
seoFiles();

const offerCount = products.reduce((n, p) => n + p.offers.length, 0);
console.log(`Generated ${written.length} files (${indexableUrls.length} indexable HTML pages): ${products.length} product pages, ${COMPARISONS.length} comparison pages, 2 calculators, ${redirects.size} /go/ redirects, ${offerCount} retailer offers.`);
