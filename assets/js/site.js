/* Golf Sim Tracker — v1 client script (no build step). */
(function () {
  "use strict";
  var REL = "sponsored nofollow noopener noreferrer";

  // Mobile nav
  var toggle = document.querySelector(".nav-toggle");
  var nav = document.getElementById("site-nav");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  // Affiliate link builder: only rewrites when a program is active and configured.
  function affiliateUrl(retailer, url) {
    var cfg = window.GST_AFFILIATES && window.GST_AFFILIATES.programs && window.GST_AFFILIATES.programs[retailer];
    if (!cfg || cfg.status !== "active") return url;
    try {
      var u = new URL(url);
      if (cfg.format === "amazon" && cfg.trackingId) { u.searchParams.set("tag", cfg.trackingId); return u.toString(); }
      if (cfg.format === "param" && cfg.param && cfg.value) { u.searchParams.set(cfg.param, cfg.value); return u.toString(); }
      if (cfg.format === "wrap" && cfg.prefix) { return cfg.prefix + encodeURIComponent(url); }
    } catch (e) { return url; }
    return url;
  }
  document.querySelectorAll("a[data-retailer]").forEach(function (a) {
    a.setAttribute("rel", REL);
    a.setAttribute("target", "_blank");
    var next = affiliateUrl(a.getAttribute("data-retailer"), a.getAttribute("href"));
    if (next !== a.getAttribute("href")) a.setAttribute("href", next);
  });

  // Deal tracker filters (home page)
  var grid = document.getElementById("deal-grid");
  if (!grid) return;
  var cards = Array.prototype.slice.call(grid.querySelectorAll(".deal"));
  var state = { lane: "all", q: "", cat: "", retailer: "", budget: "", sort: "pct" };
  var count = document.getElementById("result-count");
  var empty = document.getElementById("no-results");

  function num(el, attr) { var v = parseFloat(el.getAttribute(attr)); return isNaN(v) ? 0 : v; }

  function apply() {
    var visible = cards.filter(function (c) {
      var lanes = (c.getAttribute("data-lanes") || "").split(" ");
      if (state.lane !== "all" && lanes.indexOf(state.lane) === -1) return false;
      if (state.cat && c.getAttribute("data-category") !== state.cat) return false;
      if (state.retailer && (c.getAttribute("data-retailers") || "").split(" ").indexOf(state.retailer) === -1) return false;
      var price = num(c, "data-price");
      if (state.budget === "u500" && !(price < 500)) return false;
      if (state.budget === "500-1500" && !(price >= 500 && price < 1500)) return false;
      if (state.budget === "1500-3000" && !(price >= 1500 && price < 3000)) return false;
      if (state.budget === "3000-6000" && !(price >= 3000 && price < 6000)) return false;
      if (state.budget === "6000p" && !(price >= 6000)) return false;
      if (state.q) {
        var hay = (c.getAttribute("data-search") || "").toLowerCase();
        var terms = state.q.toLowerCase().split(/\s+/).filter(Boolean);
        for (var i = 0; i < terms.length; i++) if (hay.indexOf(terms[i]) === -1) return false;
      }
      return true;
    });
    var sorted = visible.slice().sort(function (a, b) {
      if (state.sort === "price") return num(a, "data-price") - num(b, "data-price");
      if (state.sort === "savings") return num(b, "data-savings") - num(a, "data-savings");
      if (state.sort === "name") return (a.getAttribute("data-name") || "").localeCompare(b.getAttribute("data-name") || "");
      return num(b, "data-pct") - num(a, "data-pct") || num(b, "data-savings") - num(a, "data-savings");
    });
    cards.forEach(function (c) { c.hidden = true; });
    sorted.forEach(function (c) { c.hidden = false; grid.appendChild(c); });
    if (count) count.textContent = visible.length + (visible.length === 1 ? " product" : " products") + " shown";
    if (empty) empty.hidden = visible.length !== 0;
  }

  document.querySelectorAll(".lane-btn").forEach(function (b) {
    b.addEventListener("click", function () {
      state.lane = b.getAttribute("data-lane");
      document.querySelectorAll(".lane-btn").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      apply();
    });
  });
  document.querySelectorAll(".chip[data-budget]").forEach(function (b) {
    b.addEventListener("click", function () {
      var v = b.getAttribute("data-budget");
      state.budget = state.budget === v ? "" : v;
      document.querySelectorAll(".chip[data-budget]").forEach(function (x) { x.setAttribute("aria-pressed", x.getAttribute("data-budget") === state.budget ? "true" : "false"); });
      apply();
    });
  });
  var q = document.getElementById("f-search");
  var cat = document.getElementById("f-category");
  var ret = document.getElementById("f-retailer");
  var sort = document.getElementById("f-sort");
  if (q) q.addEventListener("input", function () { state.q = q.value.trim(); apply(); });
  if (cat) cat.addEventListener("change", function () { state.cat = cat.value; apply(); });
  if (ret) ret.addEventListener("change", function () { state.retailer = ret.value; apply(); });
  if (sort) sort.addEventListener("change", function () { state.sort = sort.value; apply(); });
  var reset = document.getElementById("f-reset");
  if (reset) reset.addEventListener("click", function () {
    state = { lane: "all", q: "", cat: "", retailer: "", budget: "", sort: "pct" };
    if (q) q.value = ""; if (cat) cat.value = ""; if (ret) ret.value = ""; if (sort) sort.value = "pct";
    document.querySelectorAll(".lane-btn").forEach(function (x) { x.setAttribute("aria-pressed", x.getAttribute("data-lane") === "all" ? "true" : "false"); });
    document.querySelectorAll(".chip[data-budget]").forEach(function (x) { x.setAttribute("aria-pressed", "false"); });
    apply();
  });

  // Deep links such as /#lane-range
  var hash = location.hash;
  if (hash === "#lane-range" || hash === "#lane-sim") {
    state.lane = hash === "#lane-range" ? "range" : "sim";
    document.querySelectorAll(".lane-btn").forEach(function (x) { x.setAttribute("aria-pressed", x.getAttribute("data-lane") === state.lane ? "true" : "false"); });
  }
  apply();
})();
