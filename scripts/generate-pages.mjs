#!/usr/bin/env node
/* Golf Sim Tracker — static page generator (zero runtime build).
 * Usage: node scripts/generate-pages.mjs
 * Reads data/products.js + data/affiliates.js and writes the static HTML pages,
 * product detail pages, sitemap.xml, robots.txt and llms.txt.
 * Re-run after editing prices in data/products.js.
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://golfsimtracker.com";
const REL = "sponsored nofollow noopener noreferrer";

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

// ---------- helpers ----------
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const money = (n) => n == null ? "—" : "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
const pct = (o) => (o && o.was && o.price != null && o.was > o.price) ? Math.round(((o.was - o.price) / o.was) * 100) : 0;
const savings = (o) => (o && o.was && o.price != null && o.was > o.price) ? o.was - o.price : 0;
const available = (o) => o.stock === "in" && o.price != null;
const bySlug = Object.fromEntries(products.map((p) => [p.slug, p]));

function bestOffer(p) {
  const av = p.offers.filter(available);
  if (!av.length) return null;
  return av.slice().sort((a, b) => a.price - b.price)[0];
}
function bestDrop(p) {
  // offer with the largest % drop among available offers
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
const out = (retailer, url, label, cls = "") =>
  `<a class="${cls} ext" href="${esc(affiliateUrl(retailer, url))}" data-retailer="${esc(retailer)}" rel="${REL}" target="_blank">${label}</a>`;
const rname = (id) => retailers[id]?.name || id;
const productHref = (p, prefix) => p.detail ? `${prefix}products/${p.slug}/` : null;
const laneLabel = (p) => p.lanes.includes("sim") && p.lanes.includes("range") ? "Simulators + Range" : p.lanes.includes("sim") ? "Home Simulators" : "Range & Golf Tech";

function stockLabel(o) {
  if (o.stock === "out") return '<span class="badge badge-out">Out of stock</span>';
  if (o.stock === "eol") return '<span class="badge badge-out">End of life</span>';
  if (o.stock === "discontinued") return '<span class="badge badge-out">Discontinued</span>';
  return "";
}

// ---------- layout ----------
const NAV = [
  ["", "Deal Tracker"],
  ["simulators/", "Home Simulators"],
  ["range-golf-tech/", "Range & Golf Tech"],
  ["guides/best-home-golf-simulators-2026/", "Buying Guide"],
  ["guides/launch-monitor-deals-comparison/", "Deal Comparison"],
  ["about/", "About"]
];

function layout({ title, description, canonical, prefix, current, body, jsonld = [], ogType = "website" }) {
  const nav = NAV.map(([href, label]) => `<li><a href="${prefix}${href}"${current === href ? ' aria-current="page"' : ""}>${label}</a></li>`).join("");
  const ld = jsonld.map((j) => `<script type="application/ld+json">${JSON.stringify(j)}</script>`).join("\n  ");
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
  <meta name="twitter:card" content="summary">
  <meta name="theme-color" content="#0F3D2E">
  <link rel="icon" href="${prefix}favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="${prefix}assets/css/styles.css">
  ${ld}
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="site-header">
    <div class="wrap">
      <a class="brand" href="${prefix || "./"}"><img src="${prefix}assets/logo.svg" alt="" width="36" height="36"><span>Golf Sim <em>Tracker</em></span></a>
      <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav">Menu</button>
      <nav class="site-nav" id="site-nav" aria-label="Primary">
        <ul>${nav}</ul>
      </nav>
    </div>
  </header>
  <main id="main">
${body}
  </main>
  <footer class="site-footer">
    <div class="wrap">
      <div class="footer-grid">
        <div>
          <h2>Golf Sim Tracker</h2>
          <p>Independent price tracking for home golf simulators, launch monitors and golf tech. Prices are checked by hand on retailer sites and dated. Prices and availability change often, so confirm the price on the retailer's page before you buy.</p>
        </div>
        <div>
          <h2>Explore</h2>
          <ul>
            <li><a href="${prefix || "./"}">Deal Tracker</a></li>
            <li><a href="${prefix}simulators/">Home Simulators &amp; Launch Monitors</a></li>
            <li><a href="${prefix}range-golf-tech/">Range &amp; Golf Tech</a></li>
            <li><a href="${prefix}guides/best-home-golf-simulators-2026/">Best Home Golf Simulators 2026</a></li>
            <li><a href="${prefix}guides/launch-monitor-deals-comparison/">Launch Monitor Deals Comparison</a></li>
          </ul>
        </div>
        <div>
          <h2>Site</h2>
          <ul>
            <li><a href="${prefix}about/">About</a></li>
            <li><a href="${prefix}affiliate-disclosure/">Affiliate Disclosure</a></li>
            <li><a href="${prefix}privacy/">Privacy</a></li>
          </ul>
        </div>
      </div>
      <div class="footer-disclosure">
        <p><strong>Affiliate transparency:</strong> ${esc(A.disclosureShort)} Amazon links on this site are affiliate links that use our Amazon Associates tracking ID. Links to other retailers are direct, untracked links until each program approves the site. Our prices and picks are not influenced by commissions. See the <a href="${prefix}affiliate-disclosure/">affiliate disclosure</a>.</p>
        <p>As an Amazon Associate, Golf Sim Tracker earns from qualifying purchases.</p>
        <p>&copy; 2026 Golf Sim Tracker &middot; golfsimtracker.com &middot; Prices checked ${CHECKED}</p>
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
  return { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Home", item: SITE + "/" }, ...items.map(([href, label], i) => ({ "@type": "ListItem", position: i + 2, name: label, item: SITE + "/" + href }))] };
}

// ---------- components ----------
function offerList(p, limit = 4) {
  const best = bestOffer(p);
  const sorted = p.offers.slice().sort((a, b) => (available(b) - available(a)) || ((a.price ?? 1e9) - (b.price ?? 1e9)));
  return `<ul class="offers">${sorted.slice(0, limit).map((o) => `<li class="${o === best ? "is-best" : ""}${available(o) ? "" : " unavailable"}">
        <span class="r">${esc(rname(o.retailer))}</span>
        <span class="p">${o.was && pct(o) && available(o) ? `<span class="was">${money(o.was)}</span>` : ""}<b>${o.from && o.price != null ? "From " : ""}${money(o.price)}</b>${stockLabel(o)}${available(o) ? out(o.retailer, o.url, '<span class="sr-only">View at ' + esc(rname(o.retailer)) + '</span>', "btn btn-outline btn-sm") : ""}</span>
      </li>`).join("")}</ul>`;
}

function dealCard(p, prefix) {
  const best = bestOffer(p);
  const drop = bestDrop(p);
  const href = productHref(p, prefix) || `${prefix}${p.lanes.includes("sim") ? "simulators" : "range-golf-tech"}/#${p.slug}`;
  const title = href ? `<a href="${href}">${esc(p.name)}</a>` : esc(p.name);
  const search = [p.name, p.brand, categories[p.category], ...p.offers.map((o) => rname(o.retailer))].join(" ");
  const dropBadge = drop ? `<span class="badge badge-drop">${pct(drop)}% off &middot; save ${money(savings(drop))}</span>` : "";
  return `<article class="deal" data-lanes="${p.lanes.join(" ")}" data-category="${p.category}" data-retailers="${[...new Set(p.offers.filter(available).map((o) => o.retailer))].join(" ")}" data-price="${best ? best.price : ""}" data-pct="${drop ? pct(drop) : 0}" data-savings="${drop ? savings(drop) : 0}" data-name="${esc(p.name)}" data-search="${esc(search)}">
      <div class="deal-top">
        <div class="deal-meta"><span class="cat">${esc(categories[p.category])}</span>${dropBadge}</div>
        <h3>${title}</h3>
        ${best ? `<div class="best"><span class="price">${best.from ? "From " : ""}${money(best.price)}</span>${best.was && pct(best) ? `<span class="was">${money(best.was)}</span>` : ""}<span class="at">best price at ${esc(rname(best.retailer))}</span></div>` : `<div class="best"><span class="badge badge-out">No current offer</span></div>`}
        <p class="summary">${esc(p.summary)}</p>
      </div>
      ${offerList(p)}
      <div class="deal-foot">
        ${href ? `<a class="btn btn-outline btn-sm" href="${href}">Price comparison &amp; notes</a>` : ""}
        ${best ? out(best.retailer, best.url, "View at " + esc(retailers[best.retailer].short), "btn btn-primary btn-sm") : ""}
      </div>
    </article>`;
}

function comparisonTable(p, prefix) {
  const best = bestOffer(p);
  const rows = p.offers.slice().sort((a, b) => (available(b) - available(a)) || ((a.price ?? 1e9) - (b.price ?? 1e9))).map((o) => {
    const drop = available(o) ? pct(o) : 0;
    return `<tr>
        <td data-label="Retailer">${esc(rname(o.retailer))}${o === best ? ' <span class="badge badge-best">Lowest</span>' : ""}</td>
        <td class="num${o === best ? " best-cell" : ""}" data-label="Price">${o.from && o.price != null ? "From " : ""}${money(o.price)} ${stockLabel(o)}</td>
        <td class="num" data-label="Regular / list">${o.was ? money(o.was) : "—"}</td>
        <td class="num" data-label="Savings">${drop ? `<span class="badge badge-drop">${money(savings(o))} (${drop}%)</span>` : "—"}</td>
        <td data-label="Link">${available(o) || o.stock !== "in" ? out(o.retailer, o.url, "View at " + esc(retailers[o.retailer].short)) : ""}${o.note ? `<div class="note-small">${esc(o.note)}</div>` : ""}</td>
      </tr>`;
  }).join("");
  const href = productHref(p, prefix) || `${prefix}${p.lanes.includes("sim") ? "simulators" : "range-golf-tech"}/#${p.slug}`;
  return `<div class="cmp-product" id="${p.slug}">
      <div class="cmp-head"><h3>${href ? `<a href="${href}">${esc(p.name)}</a>` : esc(p.name)}</h3><span class="note-small">${esc(categories[p.category])} &middot; checked ${CHECKED}</span></div>
      <div class="table-wrap"><table class="stack">
        <thead><tr><th>Retailer</th><th class="num">Price</th><th class="num">Regular / list</th><th class="num">Savings</th><th>Link</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
    </div>`;
}

function faqBlock(faqs) {
  return `<div class="faq">${faqs.map((f) => `<details><summary>${esc(f.q)}</summary><p>${f.a}</p></details>`).join("")}</div>`;
}
function faqLd(faqs) {
  return { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a.replace(/<[^>]+>/g, "") } })) };
}
function itemListLd(name, list, prefixPath) {
  return { "@context": "https://schema.org", "@type": "ItemList", name, numberOfItems: list.length, itemListElement: list.map((p, i) => ({ "@type": "ListItem", position: i + 1, name: p.name, url: p.detail ? `${SITE}/products/${p.slug}/` : `${SITE}${p.lanes.includes("sim") ? "/simulators/" : "/range-golf-tech/"}#${p.slug}` })) };
}

// ---------- pages ----------
const written = [];
function write(rel, content) {
  const file = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  written.push(rel);
}

function homePage() {
  const prefix = "";
  const dropProducts = products.filter((p) => bestDrop(p));
  const offerCount = products.reduce((n, p) => n + p.offers.length, 0);
  const spotlightSlugs = ["skytrak-st-max", "foresight-gc3", "uneekor-eye-mini", "skytrak-plus"];
  const spots = spotlightSlugs.map((s) => bySlug[s]).filter(Boolean).map((p) => {
    const drop = bestDrop(p) || bestOffer(p);
    const href = productHref(p, prefix) || `${prefix}${p.lanes.includes("sim") ? "simulators" : "range-golf-tech"}/#${p.slug}`;
    return `<article class="spot spot-compact">
        <div class="spot-main">
          <span class="brand-name">${esc(p.brand)}</span>
          <h3>${href ? `<a href="${href}">${esc(p.name)}</a>` : esc(p.name)}</h3>
          <div class="price-row"><span class="price">${money(drop.price)}</span>${drop.was ? `<span class="was">${money(drop.was)}</span>` : ""}${pct(drop) ? `<span class="badge badge-drop">${pct(drop)}% off · save ${money(savings(drop))}</span>` : ""}</div>
          <div class="retailer">at ${esc(rname(drop.retailer))}</div>
        </div>
        <div class="actions">${out(drop.retailer, drop.url, "View deal", "btn btn-primary btn-sm")}${href ? `<a class="btn btn-outline btn-sm" href="${href}">Compare</a>` : ""}</div>
      </article>`;
  }).join("");

  const heroDrops = spotlightSlugs.map((sl) => bySlug[sl]).filter(Boolean).map((p) => {
    const d = bestDrop(p) || bestOffer(p);
    const href = productHref(p, prefix) || `${p.lanes.includes("sim") ? "simulators" : "range-golf-tech"}/#${p.slug}`;
    return `<a class="hero-drop" href="${href}"><b>${esc(p.name)}</b> <span class="price">${money(d.price)}</span>${d.was ? ` <span class="was">${money(d.was)}</span>` : ""}${pct(d) ? ` <span class="badge badge-drop">${pct(d)}% off</span>` : ""}</a>`;
  }).join("");

  const cats = Object.entries(categories);
  const catOptions = cats.map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("");
  const retOptions = Object.values(retailers).map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join("");
  const sorted = products.slice().sort((a, b) => { const da = bestDrop(a), db = bestDrop(b); return (db ? pct(db) : 0) - (da ? pct(da) : 0); });

  const body = `    <section class="hero">
      <div class="wrap">
        <span class="eyebrow"><span class="dot" aria-hidden="true"></span>Prices Checked ${CHECKED}</span>
        <h1>Home golf simulator &amp; golf tech deal tracker</h1>
        <p class="lede">Verified prices on launch monitors, studio packages, enclosures, mats and projectors, plus rangefinders and GPS watches for the season. Compare the same product across Rain or Shine Golf, PlayBetter, Carl's Place, Shop Indoor Golf, Bushnell and Amazon.</p>
        <div class="hero-actions">
          <a class="btn btn-gold" href="#deals">Browse all deals</a>
          <a class="btn btn-ghost" href="simulators/">Home simulators</a>
          <a class="btn btn-ghost" href="range-golf-tech/">Range &amp; golf tech</a>
        </div>
        <div class="hero-drops" aria-label="Standout year-end price drops">
          <span class="hero-drops-label">Standout year-end drops</span>
          ${heroDrops}
        </div>
        <div class="hero-stats">
          <div class="stat"><b>${products.length}</b><span>products tracked</span></div>
          <div class="stat"><b>${offerCount}</b><span>retailer prices checked</span></div>
          <div class="stat"><b>${dropProducts.length}</b><span>products with a verified price drop</span></div>
          <div class="stat"><b>6</b><span>retailers compared</span></div>
        </div>
      </div>
    </section>

    <section class="section" id="deals" aria-labelledby="deals-h">
      <div class="wrap">
        <div class="section-head"><div><p class="kicker">Deal tracker</p><h2 id="deals-h">All tracked deals</h2></div><p>Filter by lane, category, retailer or budget.</p></div>
        <div class="lanes" role="group" aria-label="Choose a lane">
          <button class="lane-btn" type="button" data-lane="all" aria-pressed="true">All Deals</button>
          <button class="lane-btn" type="button" data-lane="sim" aria-pressed="false">Home Simulators &amp; Launch Monitors</button>
          <button class="lane-btn" type="button" data-lane="range" aria-pressed="false">Range &amp; Golf Tech</button>
        </div>
        <form class="filters" role="search" onsubmit="return false">
          <div class="field"><label for="f-search">Search</label><input id="f-search" type="search" placeholder="e.g. Garmin, projector, Bushnell" autocomplete="off"></div>
          <div class="field"><label for="f-category">Category</label><select id="f-category"><option value="">All categories</option>${catOptions}</select></div>
          <div class="field"><label for="f-retailer">Retailer</label><select id="f-retailer"><option value="">All retailers</option>${retOptions}</select></div>
          <div class="field"><label for="f-sort">Sort by</label><select id="f-sort"><option value="pct">Biggest % off</option><option value="savings">Highest savings ($)</option><option value="price">Lowest price</option><option value="name">Name (A–Z)</option></select></div>
          <button class="btn btn-outline" type="button" id="f-reset">Reset</button>
        </form>
        <div class="budget" role="group" aria-label="Budget tiers">
          <span class="label">Budget:</span>
          <button class="chip" type="button" data-budget="u500" aria-pressed="false">Under $500</button>
          <button class="chip" type="button" data-budget="500-1500" aria-pressed="false">$500 – $1,500</button>
          <button class="chip" type="button" data-budget="1500-3000" aria-pressed="false">$1,500 – $3,000</button>
          <button class="chip" type="button" data-budget="3000-6000" aria-pressed="false">$3,000 – $6,000</button>
          <button class="chip" type="button" data-budget="6000p" aria-pressed="false">$6,000+</button>
        </div>
        <p class="result-count" id="result-count" aria-live="polite">${products.length} products shown</p>
        <div class="deal-grid" id="deal-grid">
          ${sorted.map((p) => dealCard(p, prefix)).join("\n          ")}
        </div>
        <p id="no-results" class="callout" hidden>No products match those filters. Try resetting the filters.</p>
      </div>
    </section>

    <section class="section" aria-labelledby="spot-h">
      <div class="wrap">
        <div class="section-head"><div><p class="kicker">Year-end drops</p><h2 id="spot-h">Standout year-end price drops</h2></div><p>Retailer-listed regular prices, checked ${CHECKED}.</p></div>
        <div class="spot-grid">${spots}</div>
      </div>
    </section>


    <section class="section" aria-labelledby="guides-h">
      <div class="wrap">
        <div class="section-head"><div><p class="kicker">Guides</p><h2 id="guides-h">Buying &amp; deal guides</h2></div></div>
        <div class="guide-cards">
          <a class="guide-card" href="guides/best-home-golf-simulators-2026/"><b>Best Home Golf Simulators 2026</b><br><span>How the current launch monitors and studio packages compare on price, and what to check before you buy.</span></a>
          <a class="guide-card" href="guides/launch-monitor-deals-comparison/"><b>Launch Monitor Deals Comparison</b><br><span>Every tracked launch monitor side by side, with the lowest verified price and the biggest drop at each retailer.</span></a>
        </div>
      </div>
    </section>`;

  write("index.html", layout({
    title: "Golf Sim Tracker | Home Golf Simulator & Launch Monitor Deals",
    description: `Verified home golf simulator, launch monitor and golf tech prices across 6 retailers. Prices checked ${CHECKED}.`,
    canonical: "/", prefix, current: "", body,
    jsonld: [
      { "@context": "https://schema.org", "@type": "WebSite", name: "Golf Sim Tracker", url: SITE + "/", description: "Deal tracker for home golf simulators, launch monitors and golf tech." },
      itemListLd("Tracked golf simulator and golf tech deals", sorted, "/")
    ]
  }));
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
        <span class="eyebrow"><span class="dot" aria-hidden="true"></span>Prices Checked ${CHECKED}</span>
        <h1>${esc(h1)}</h1>
        <p>${intro}</p>
      </div>
    </section>
    <section class="section"><div class="wrap"><div class="tiles">${tiles}</div></div></section>
${sections}`;
  write(`${dir}/index.html`, layout({
    title, description, canonical: `/${dir}/`, prefix, current: `${dir}/`, body,
    jsonld: [breadcrumbLd([[`${dir}/`, h1]]), itemListLd(h1, list, `/${dir}/`)]
  }));
}

function productPage(p) {
  const prefix = "../../";
  const best = bestOffer(p);
  const drop = bestDrop(p);
  const laneDir = p.lanes.includes("sim") ? "simulators/" : "range-golf-tech/";
  const laneName = p.lanes.includes("sim") ? "Home Simulators" : "Range & Golf Tech";
  const avail = p.offers.filter(available);
  const ld = {
    "@context": "https://schema.org", "@type": "Product",
    name: p.name, brand: { "@type": "Brand", name: p.brand }, description: p.summary,
    url: `${SITE}/products/${p.slug}/`
  };
  if (avail.length) {
    ld.offers = {
      "@type": "AggregateOffer", priceCurrency: "USD",
      lowPrice: Math.min(...avail.map((o) => o.price)), highPrice: Math.max(...avail.map((o) => o.price)),
      offerCount: avail.length,
      offers: avail.map((o) => ({ "@type": "Offer", price: o.price, priceCurrency: "USD", url: o.url, availability: "https://schema.org/InStock", seller: { "@type": "Organization", name: rname(o.retailer) } }))
    };
  }
  const related = products.filter((q) => q.detail && q.slug !== p.slug && q.lanes.some((l) => p.lanes.includes(l))).slice(0, 4);
  const body = `    <section class="page-hero">
      <div class="wrap">
        ${crumbs(prefix, [[laneDir, laneName], ["", p.name]])}
        <span class="eyebrow"><span class="dot" aria-hidden="true"></span>Prices Checked ${CHECKED}</span>
        <h1>${esc(p.name)} price comparison</h1>
        <p>${esc(p.summary)}</p>
      </div>
    </section>
    <section class="section">
      <div class="wrap product-summary">
        <div>
          ${comparisonTable(p, prefix)}
          <p class="note-small">"Regular / list" is the crossed-out or regular price shown by that retailer. Savings are calculated from those two numbers. Confirm the current price on the retailer's page.</p>
        </div>
        <aside class="best-box" aria-label="Best current price">
          <p class="kicker">Best verified price</p>
          ${best ? `<div class="price-row"><span class="price">${best.from ? "From " : ""}${money(best.price)}</span>${best.was && pct(best) ? `<span class="was">${money(best.was)}</span>` : ""}</div>
          <p>at <strong>${esc(rname(best.retailer))}</strong>${drop ? ` &middot; <span class="badge badge-drop">biggest drop ${pct(drop)}% at ${esc(rname(drop.retailer))}</span>` : ""}</p>
          ${out(best.retailer, best.url, "View at " + esc(retailers[best.retailer].short), "btn btn-primary")}` : "<p>No current offer.</p>"}
          <p class="note-small" style="margin-top:10px">Checked ${CHECKED}. ${avail.length} retailer${avail.length === 1 ? "" : "s"} with a current price.</p>
        </aside>
      </div>
    </section>
    ${p.notes && p.notes.length ? `<section class="section"><div class="wrap"><div class="card prose"><h2>Verified notes</h2><ul class="notes">${p.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul><p class="note-small">Notes are taken from retailer product pages checked ${CHECKED}.</p></div></div></section>` : ""}
    <section class="section"><div class="wrap">
      <div class="section-head"><h2>Related price comparisons</h2></div>
      <div class="guide-cards">${related.map((q) => { const b = bestOffer(q); return `<a class="guide-card" href="${prefix}products/${q.slug}/"><b>${esc(q.name)}</b><br><span>${b ? "Best price " + money(b.price) + " at " + esc(rname(b.retailer)) : ""}</span></a>`; }).join("")}</div>
    </div></section>`;
  write(`products/${p.slug}/index.html`, layout({
    title: `${p.name} Price & Deals | Golf Sim Tracker`,
    description: `${p.name} prices compared across retailers${best ? `. Best verified price ${money(best.price)} at ${rname(best.retailer)}` : ""}. Checked ${CHECKED}.`,
    canonical: `/products/${p.slug}/`, prefix, current: laneDir, body, ogType: "product",
    jsonld: [ld, breadcrumbLd([[laneDir, laneName], [`products/${p.slug}/`, p.name]])]
  }));
}

function guideBest() {
  const prefix = "../../";
  const picks = ["garmin-approach-r10", "rapsodo-mlm2pro", "skytrak-st-max", "uneekor-eye-mini-lite", "uneekor-eye-mini", "bushnell-launch-pro", "foresight-gc3", "garmin-approach-r50", "flightscope-mevo-gen2"].map((s) => bySlug[s]);
  const rows = picks.map((p) => {
    const b = bestOffer(p);
    const d = bestDrop(p);
    return `<tr><td data-label="Product"><a href="${productHref(p, prefix) || `${prefix}simulators/#${p.slug}`}">${esc(p.name)}</a></td><td class="num" data-label="Best price">${money(b?.price)}</td><td data-label="Retailer">${b ? esc(rname(b.retailer)) : ""}</td><td class="num" data-label="Biggest drop">${d ? `<span class="badge badge-drop">${pct(d)}% off</span>` : "—"}</td></tr>`;
  }).join("");
  const faqs = [
    { q: "How much does a home golf simulator cost in 2026?", a: `It depends on the launch monitor and whether you buy a full studio package. On ${CHECKED}, tracked launch monitors ranged from ${money(bestOffer(bySlug["garmin-approach-r10"]).price)} for the Garmin Approach R10 to ${money(bestOffer(bySlug["garmin-approach-r50"]).price)} for the Garmin Approach R50, and studio packages such as the Garmin R50 SIG DIY Studio Package were ${money(bestOffer(bySlug["garmin-r50-sig-diy-studio-package"]).price)}.` },
    { q: "What happened to the SkyTrak+?", a: "PlayBetter lists the SkyTrak+ as officially out of stock and points shoppers to the SkyTrak ST MAX. Rain or Shine still listed the SkyTrak Plus (ST+) in stock at $1,995 when we checked." },
    { q: "Do launch monitors need a subscription?", a: "Some features do. Retailers note, for example, that Garmin Home Tee Hero courses need a Garmin Golf membership, that Uneekor third-party software needs a Pro membership or above, and that Bushnell and Foresight sell Foresight+ tiers. Check the software costs for the unit you choose." },
    { q: "Why do prices differ between retailers?", a: "Retailers run their own promotions and list different regular prices. For example, the Uneekor EYE MINI was $2,499 at Rain or Shine and $4,500 at PlayBetter when we checked." }
  ];
  const body = `    <section class="page-hero"><div class="wrap">
      ${crumbs(prefix, [["", "Best Home Golf Simulators 2026"]])}
      <span class="eyebrow"><span class="dot" aria-hidden="true"></span>Prices Checked ${CHECKED}</span>
      <h1>Best Home Golf Simulators 2026: Prices &amp; Buying Guide</h1>
      <p>A price-first guide to the launch monitors and studio packages people compare when building a home golf simulator, using prices checked on retailer sites.</p>
    </div></section>
    <section class="section"><div class="wrap prose">
      <h2>Launch monitor prices at a glance</h2>
      <div class="table-wrap"><table class="stack"><thead><tr><th>Product</th><th class="num">Best price</th><th>Retailer</th><th class="num">Biggest drop</th></tr></thead><tbody>${rows}</tbody></table></div>

      <h2>Budget picks: under $1,000</h2>
      <p>The <a href="${prefix}simulators/#garmin-approach-r10">Garmin Approach R10</a> is ${money(bestOffer(bySlug["garmin-approach-r10"]).price)} at the golf retailers we checked. The <a href="${prefix}products/rapsodo-mlm2pro/">Rapsodo MLM2PRO</a> is ${money(bestOffer(bySlug["rapsodo-mlm2pro"]).price)}. The newer <a href="${prefix}simulators/#uneekor-eye-mini-core">Uneekor EYE MINI CORE</a> is ${money(bestOffer(bySlug["uneekor-eye-mini-core"]).price)} at Carl's Place.</p>

      <h2>Mid-range: $1,000 to $3,000</h2>
      <p>The <a href="${prefix}products/skytrak-st-max/">SkyTrak ST MAX</a> is ${money(bestOffer(bySlug["skytrak-st-max"]).price)}, $1,300 below its $2,995 regular price; Rain or Shine says that price runs through December 31. The <a href="${prefix}products/flightscope-mevo-gen2/">FlightScope Mevo Gen2</a> is ${money(bestOffer(bySlug["flightscope-mevo-gen2"]).price)}. The <a href="${prefix}products/uneekor-eye-mini-lite/">Uneekor EYE MINI LITE</a> is ${money(bestOffer(bySlug["uneekor-eye-mini-lite"]).price)} and is indoor only. The <a href="${prefix}products/uneekor-eye-mini/">Uneekor EYE MINI</a> is ${money(bestOffer(bySlug["uneekor-eye-mini"]).price)} at Rain or Shine, and the <a href="${prefix}products/bushnell-launch-pro/">Bushnell Launch Pro (Circle B)</a> is ${money(bestOffer(bySlug["bushnell-launch-pro"]).price)}.</p>

      <h2>Premium: $3,000 and up</h2>
      <p>The <a href="${prefix}products/foresight-gc3/">Foresight GC3</a> is ${money(bestOffer(bySlug["foresight-gc3"]).price)}, $3,000 below its $6,999 regular price. The <a href="${prefix}products/garmin-approach-r50/">Garmin Approach R50</a> is ${money(bestOffer(bySlug["garmin-approach-r50"]).price)}, $500 off.</p>

      <h2>Studio packages, enclosures and projectors</h2>
      <p>If you want everything in one box, studio packages bundle the launch monitor with an enclosure, screen and often a projector and mat. Examples checked ${CHECKED}: the Garmin R10 SIG DIY Studio Package at ${money(bestOffer(bySlug["garmin-r10-sig-diy-studio-package"]).price)}, the Rapsodo MLM2PRO SIG DIY Studio Package at ${money(bestOffer(bySlug["rapsodo-mlm2pro-sig-diy-studio-package"]).price)}, and the Garmin R50 SIG DIY Studio Package at ${money(bestOffer(bySlug["garmin-r50-sig-diy-studio-package"]).price)}. To build your own, Carl's DIY Enclosure Kit with Impact Screen starts at ${money(bestOffer(bySlug["carls-diy-enclosure-kit"]).price)}, and the BenQ AK700ST 4K projector is ${money(bestOffer(bySlug["benq-ak700st"]).price)}. See all of them on the <a href="${prefix}simulators/">Home Simulators hub</a>.</p>

      <h2>What to check before you buy</h2>
      <ul class="notes">
        <li><strong>Software costs.</strong> Some course play and third-party software needs a paid membership. Retailer notes are listed on each product page.</li>
        <li><strong>Model changes.</strong> Several lines have newer models: SkyTrak ST MAX after the SkyTrak+, FlightScope Mevo Gen2 after the Mevo+, and Bushnell Tour V7 Shift after the V6 Shift.</li>
        <li><strong>Compare retailers.</strong> The same product can differ by hundreds or thousands of dollars between stores.</li>
        <li><strong>Confirm before checkout.</strong> Holiday pricing can end without notice.</li>
      </ul>

      <h2>Frequently asked questions</h2>
      ${faqBlock(faqs)}
    </div></section>`;
  write("guides/best-home-golf-simulators-2026/index.html", layout({
    title: "Best Home Golf Simulators 2026: Prices & Buying Guide | Golf Sim Tracker",
    description: `Compare 2026 home golf simulator and launch monitor prices, from budget portable units to premium studio packages. Prices checked ${CHECKED}.`,
    canonical: "/guides/best-home-golf-simulators-2026/", prefix, current: "guides/best-home-golf-simulators-2026/", body, ogType: "article",
    jsonld: [itemListLd("Best home golf simulators 2026", picks, "/simulators/"), faqLd(faqs), breadcrumbLd([["guides/best-home-golf-simulators-2026/", "Best Home Golf Simulators 2026"]])]
  }));
}

function guideDeals() {
  const prefix = "../../";
  const lms = products.filter((p) => p.category === "launch-monitor" || p.category === "portable-lm");
  const ranked = lms.slice().sort((a, b) => { const da = bestDrop(a), db = bestDrop(b); return (db ? pct(db) : 0) - (da ? pct(da) : 0); });
  const rows = ranked.map((p) => {
    const b = bestOffer(p);
    const d = bestDrop(p);
    const name = `<a href="${productHref(p, prefix) || `${prefix}${p.lanes.includes("sim") ? "simulators" : "range-golf-tech"}/#${p.slug}`}">${esc(p.name)}</a>`;
    return `<tr><td data-label="Launch monitor">${name}</td><td class="num" data-label="Lowest price">${money(b?.price)}</td><td data-label="Lowest at">${b ? esc(rname(b.retailer)) : ""}</td><td class="num" data-label="Regular price">${d && d.was ? money(d.was) : "—"}</td><td class="num" data-label="Savings">${d ? money(savings(d)) : "—"}</td><td class="num" data-label="% off">${d ? `<span class="badge badge-drop">${pct(d)}%</span>` : "—"}</td><td class="num" data-label="Retailers">${p.offers.filter(available).length}</td></tr>`;
  }).join("");
  const faqs = [
    { q: "Which launch monitor has the biggest discount right now?", a: (() => { const p = ranked[0]; const d = bestDrop(p); return d ? `By percentage off the retailer's regular price, the ${p.name} leads at ${pct(d)}% off (${money(d.price)} vs ${money(d.was)}) as checked ${CHECKED}.` : "No verified drops right now."; })() },
    { q: "How often are prices checked?", a: `Every price on this page was checked on ${CHECKED}. The check date is shown at the top of each page.` },
    { q: "Are these affiliate links?", a: "Amazon links are affiliate links. Links to other retailers are direct, untracked links until each affiliate program approves the site. Affiliate links never change the price you pay." }
  ];
  const body = `    <section class="page-hero"><div class="wrap">
      ${crumbs(prefix, [["", "Launch Monitor Deals Comparison"]])}
      <span class="eyebrow"><span class="dot" aria-hidden="true"></span>Prices Checked ${CHECKED}</span>
      <h1>Launch Monitor Deals Comparison</h1>
      <p>Every launch monitor we track, ranked by the biggest verified discount off the retailer's own regular price, with the lowest price and where to find it.</p>
    </div></section>
    <section class="section"><div class="wrap">
      <div class="table-wrap"><table class="stack"><thead><tr><th>Launch monitor</th><th class="num">Lowest price</th><th>Lowest at</th><th class="num">Regular price</th><th class="num">Savings</th><th class="num">% off</th><th class="num">Retailers</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="note-small" style="margin-top:8px">"Regular price" is the retailer's own crossed-out or regular price for the offer with the biggest drop. Out-of-stock and end-of-life offers are excluded from lowest-price calculations.</p>
    </div></section>
    <section class="section"><div class="wrap prose">
      <h2>Retailer-by-retailer prices</h2>
      <p>Open any product for the full comparison, or see each retailer's price below.</p>
    </div>
    <div class="wrap">${ranked.map((p) => comparisonTable(p, prefix)).join("\n      ")}</div></section>
    <section class="section"><div class="wrap prose"><h2>Frequently asked questions</h2>${faqBlock(faqs)}</div></section>`;
  write("guides/launch-monitor-deals-comparison/index.html", layout({
    title: "Launch Monitor Deals Comparison: Lowest Prices by Retailer | Golf Sim Tracker",
    description: `Launch monitor deals compared side by side across Rain or Shine, PlayBetter, Carl's Place, Shop Indoor Golf, Bushnell and Amazon. Checked ${CHECKED}.`,
    canonical: "/guides/launch-monitor-deals-comparison/", prefix, current: "guides/launch-monitor-deals-comparison/", body, ogType: "article",
    jsonld: [itemListLd("Launch monitor deals comparison", ranked, "/simulators/"), faqLd(faqs), breadcrumbLd([["guides/launch-monitor-deals-comparison/", "Launch Monitor Deals Comparison"]])]
  }));
}

function simplePage({ dir, title, h1, description, content, current }) {
  const prefix = dir ? "../" : "";
  const body = `    <section class="page-hero"><div class="wrap">${crumbs(prefix, [["", h1]])}<h1>${esc(h1)}</h1></div></section>
    <section class="section"><div class="wrap prose">${content}</div></section>`;
  write(dir ? `${dir}/index.html` : "index.html", layout({ title, description, canonical: dir ? `/${dir}/` : "/", prefix, current, body, jsonld: [breadcrumbLd([[dir ? `${dir}/` : "", h1]])] }));
}

function staticPages() {
  simplePage({
    dir: "about", current: "about/", title: "About Golf Sim Tracker", h1: "About Golf Sim Tracker",
    description: "How Golf Sim Tracker checks and compares home golf simulator, launch monitor and golf tech prices.",
    content: `<p>Golf Sim Tracker follows prices on home golf simulators, launch monitors, enclosures, mats and projectors, plus rangefinders and golf GPS devices for the spring and summer season.</p>
      <h2>How we check prices</h2>
      <ul class="notes">
        <li>Prices are read from the retailer's own product page or store listing and dated. The current check date is <strong>${CHECKED}</strong>.</li>
        <li>We only show a "regular" price and a discount when the retailer itself shows a crossed-out, regular or list price.</li>
        <li>Out-of-stock, end-of-life and discontinued offers are labeled and left out of "best price" calculations.</li>
        <li>Prices marked "From" are the lowest listed price for configurable kits or packages.</li>
      </ul>
      <h2>Retailers we track</h2>
      <ul class="notes">${Object.values(retailers).map((r) => `<li>${esc(r.name)}</li>`).join("")}</ul>
      <h2>Independence</h2>
      <p>Golf Sim Tracker is not owned by any retailer or manufacturer. See our <a href="../affiliate-disclosure/">affiliate disclosure</a> for how the site may earn money.</p>`
  });
  simplePage({
    dir: "affiliate-disclosure", current: "", title: "Affiliate Disclosure | Golf Sim Tracker", h1: "Affiliate Disclosure",
    description: "How Golf Sim Tracker uses retailer links and affiliate programs.",
    content: `<p>${esc(A.disclosureShort)}</p>
      <h2>Current status</h2>
      <p>Amazon links on Golf Sim Tracker are <strong>affiliate links</strong>: they include our Amazon Associates tracking ID (<code>golfsimtracker-20</code>). Links to other retailers are <strong>direct, untracked links</strong> for now. When a program approves the site, links to that retailer may become affiliate links. This page will be updated when that happens.</p>
      <h2>Programs we plan to use</h2>
      <div class="table-wrap"><table class="stack"><thead><tr><th>Retailer</th><th>Program / network</th><th>Status</th></tr></thead><tbody>
      ${Object.values(A.programs).map((p) => `<tr><td data-label="Retailer">${esc(retailers[p.retailer].name)}</td><td data-label="Program">${esc(p.network)}</td><td data-label="Status">${p.status === "active" ? "Active" : "Not active yet"}</td></tr>`).join("")}
      </tbody></table></div>
      <h2>Amazon</h2>
      <p>As an Amazon Associate, Golf Sim Tracker earns from qualifying purchases.</p>
      <h2>Our promise</h2>
      <ul class="notes"><li>Commissions never change the price you pay.</li><li>Prices and rankings are based on verified retailer prices, not on commission rates.</li><li>Outbound retailer links are marked with <code>rel="sponsored nofollow"</code>.</li></ul>`
  });
  simplePage({
    dir: "privacy", current: "", title: "Privacy Policy | Golf Sim Tracker", h1: "Privacy Policy",
    description: "Privacy policy for Golf Sim Tracker.",
    content: `<p>Last updated ${CHECKED}.</p>
      <h2>What we collect</h2>
      <p>Golf Sim Tracker does not require an account and does not ask for personal information. We do not use advertising cookies or analytics trackers on this site.</p>
      <h2>Local storage</h2>
      <p>Filters on the deal tracker run in your browser and are not saved or sent anywhere.</p>
      <h2>Hosting</h2>
      <p>The site is hosted on Cloudflare, which may process standard technical request data (such as IP address and browser type) to deliver and protect the site.</p>
      <h2>Retailer links</h2>
      <p>When you click a link to a retailer, you leave this site. The retailer's own privacy policy applies there. If affiliate tracking is added later, affiliate networks may use cookies to credit referrals; this page will be updated.</p>`
  });

  // 404
  const body404 = `    <section class="page-hero"><div class="wrap"><h1>Page not found</h1><p>That page doesn't exist or has moved.</p></div></section>
    <section class="section"><div class="wrap prose"><p>Try the <a href="/">deal tracker</a>, <a href="/simulators/">home simulators</a> or <a href="/range-golf-tech/">range &amp; golf tech</a>.</p></div></section>`;
  write("404.html", layout({ title: "Page not found | Golf Sim Tracker", description: "Page not found.", canonical: "/404.html", prefix: "/", current: "", body: body404 }).replace('<meta name="robots" content="index, follow, max-image-preview:large">', '<meta name="robots" content="noindex">'));
}

function seoFiles() {
  const urls = [
    ["/", "1.0"], ["simulators/", "0.9"], ["range-golf-tech/", "0.9"],
    ["guides/best-home-golf-simulators-2026/", "0.8"], ["guides/launch-monitor-deals-comparison/", "0.8"],
    ...products.filter((p) => p.detail).map((p) => [`products/${p.slug}/`, "0.8"]),
    ["about/", "0.4"], ["affiliate-disclosure/", "0.3"], ["privacy/", "0.3"]
  ];
  write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([u, pr]) => `  <url><loc>${SITE}/${u}</loc><lastmod>${D.checked}</lastmod><priority>${pr}</priority></url>`).join("\n")}
</urlset>
`);
  write("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
  const detail = products.filter((p) => p.detail);
  write("llms.txt", `# Golf Sim Tracker

> Independent deal tracker for home golf simulators, launch monitors and golf tech. Prices are checked on retailer sites and dated. Current check: ${CHECKED}.

## Main pages
- [Deal Tracker](${SITE}/): all tracked products with lane, category, retailer and budget filters
- [Home Simulators & Launch Monitors](${SITE}/simulators/): Lane 1 hub with multi-retailer price comparisons
- [Range & Golf Tech](${SITE}/range-golf-tech/): Lane 2 hub for portable launch monitors, rangefinders, GPS and practice gear
- [Best Home Golf Simulators 2026](${SITE}/guides/best-home-golf-simulators-2026/): buying guide
- [Launch Monitor Deals Comparison](${SITE}/guides/launch-monitor-deals-comparison/): launch monitors ranked by verified discount

## Product price comparisons
${detail.map((p) => { const b = bestOffer(p); return `- [${p.name}](${SITE}/products/${p.slug}/): best verified price ${money(b?.price)} at ${b ? rname(b.retailer) : "n/a"}`; }).join("\n")}

## About
- [About](${SITE}/about/)
- [Affiliate Disclosure](${SITE}/affiliate-disclosure/)
- [Privacy](${SITE}/privacy/)
`);
}

// ---------- run ----------
homePage();
hubPage({
  dir: "simulators", lane: "sim",
  title: "Home Golf Simulator & Launch Monitor Prices | Golf Sim Tracker",
  h1: "Home Simulators & Launch Monitors",
  description: `Compare home golf simulator, launch monitor, studio package, enclosure, mat and projector prices across retailers. Checked ${CHECKED}.`,
  intro: "Side-by-side prices for launch monitors, turnkey studio packages, enclosures and impact screens, hitting mats and golf simulator projectors.",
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
products.filter((p) => p.detail).forEach(productPage);
guideBest();
guideDeals();
staticPages();
seoFiles();

const offerCount = products.reduce((n, p) => n + p.offers.length, 0);
console.log(`Generated ${written.length} files: ${products.length} products, ${offerCount} retailer offers, ${products.filter((p) => p.detail).length} product pages.`);
