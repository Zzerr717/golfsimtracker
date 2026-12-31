/* Golf Sim Tracker — v2 client script (zero dependencies) */
(function () {
  "use strict";

  // 1. Mobile navigation toggle
  var toggle = document.querySelector(".nav-toggle");
  var nav = document.getElementById("site-nav");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  // 2. Affiliate link safety pass (keeps /go/ non-Amazon redirects intact; enforces Amazon tag)
  var aff = window.GST_AFFILIATES;
  if (aff && aff.programs) {
    document.querySelectorAll("a[data-retailer]").forEach(function (a) {
      var r = a.getAttribute("data-retailer");
      var href = a.getAttribute("href") || "";
      if (r === "amazon" && aff.programs.amazon && aff.programs.amazon.status === "active" && aff.programs.amazon.trackingId) {
        try {
          var u = new URL(href);
          if (u.hostname.indexOf("amazon.com") !== -1) {
            u.searchParams.set("tag", aff.programs.amazon.trackingId);
            a.setAttribute("href", u.toString());
          }
        } catch (_) {}
      }
      a.setAttribute("rel", "sponsored nofollow noopener noreferrer");
    });
  }

  // 3. Sticky mobile bottom deal bar on product pages
  var mobileBar = document.getElementById("mobile-deal-bar");
  var pageHero = document.querySelector(".page-hero");
  if (mobileBar && pageHero) {
    document.body.classList.add("has-mobile-bar");
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) {
            mobileBar.classList.add("is-visible");
          } else {
            mobileBar.classList.remove("is-visible");
          }
        });
      }, { threshold: 0 });
      io.observe(pageHero);
    } else {
      mobileBar.classList.add("is-visible");
    }
  }

  // 4. Homepage Deal Tracker + 2-Click "Find Your Setup" selector
  var grid = document.getElementById("deal-grid");
  if (grid) {
    var cards = Array.prototype.slice.call(grid.querySelectorAll(".deal"));
    var state = { lane: "all", q: "", cat: "", retailer: "", budget: "", setupSpace: "", dropsOnly: false, sort: "pct" };
    var countEl = document.getElementById("result-count");
    var noRes = document.getElementById("no-results");
    var setupCountEl = document.getElementById("setup-match-count");

    var q = document.getElementById("f-search");
    var cat = document.getElementById("f-category");
    var ret = document.getElementById("f-retailer");
    var sort = document.getElementById("f-sort");

    function matchesBudget(price, budget) {
      if (!budget) return true;
      if (!isFinite(price)) return false;
      if (budget === "u1000") return price < 1000;
      if (budget === "1k-3k") return price >= 1000 && price <= 3000;
      if (budget === "3k-7k") return price > 3000 && price <= 7000;
      if (budget === "7k+") return price > 7000;
      if (budget === "u500") return price < 500;
      if (budget === "500-2000") return price >= 500 && price <= 2000;
      if (budget === "2000-5000") return price > 2000 && price <= 5000;
      if (budget === "5000+") return price > 5000;
      return true;
    }

    function matchesSetupSpace(el, space) {
      if (!space) return true;
      var spaces = (el.getAttribute("data-spaces") || "").split(" ");
      return spaces.indexOf(space) !== -1;
    }

    function apply() {
      var term = state.q.toLowerCase();
      var visible = [];
      cards.forEach(function (el) {
        var lanes = (el.getAttribute("data-lanes") || "").split(" ");
        var elCat = el.getAttribute("data-category") || "";
        var elRets = (el.getAttribute("data-retailers") || "").split(" ");
        var price = parseFloat(el.getAttribute("data-price"));
        var search = (el.getAttribute("data-search") || "").toLowerCase();

        var ok = true;
        if (state.lane !== "all" && lanes.indexOf(state.lane) === -1) ok = false;
        if (ok && state.cat && elCat !== state.cat) ok = false;
        if (ok && state.retailer && elRets.indexOf(state.retailer) === -1) ok = false;
        if (ok && !matchesBudget(price, state.budget)) ok = false;
        if (ok && !matchesSetupSpace(el, state.setupSpace)) ok = false;
        if (ok && state.dropsOnly && !(parseFloat(el.getAttribute("data-pct")) > 0)) ok = false;
        if (ok && term && search.indexOf(term) === -1) ok = false;

        el.hidden = !ok;
        if (ok) visible.push(el);
      });

      visible.sort(function (a, b) {
        if (state.sort === "price-asc") return (parseFloat(a.getAttribute("data-price")) || 1e9) - (parseFloat(b.getAttribute("data-price")) || 1e9);
        if (state.sort === "price-desc") return (parseFloat(b.getAttribute("data-price")) || 0) - (parseFloat(a.getAttribute("data-price")) || 0);
        if (state.sort === "savings") return (parseFloat(b.getAttribute("data-savings")) || 0) - (parseFloat(a.getAttribute("data-savings")) || 0);
        if (state.sort === "name") return (a.getAttribute("data-name") || "").localeCompare(b.getAttribute("data-name") || "");
        return (parseFloat(b.getAttribute("data-pct")) || 0) - (parseFloat(a.getAttribute("data-pct")) || 0) ||
               (parseFloat(b.getAttribute("data-savings")) || 0) - (parseFloat(a.getAttribute("data-savings")) || 0);
      });
      visible.forEach(function (el) { grid.appendChild(el); });

      if (countEl) countEl.textContent = "Showing " + visible.length + " of " + cards.length + " products";
      if (setupCountEl) setupCountEl.textContent = visible.length + " matching product" + (visible.length === 1 ? "" : "s");
      if (noRes) noRes.hidden = visible.length > 0;
    }

    document.querySelectorAll(".lane-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.lane = btn.getAttribute("data-lane") || "all";
        document.querySelectorAll(".lane-btn").forEach(function (x) {
          x.setAttribute("aria-pressed", x === btn ? "true" : "false");
        });
        apply();
      });
    });

    document.querySelectorAll(".chip[data-budget]").forEach(function (chip) {
      chip.addEventListener("click", function () {
        var val = chip.getAttribute("data-budget") || "";
        state.budget = state.budget === val ? "" : val;
        document.querySelectorAll(".chip[data-budget], .setup-pill[data-setup-budget]").forEach(function (x) {
          var v = x.getAttribute("data-budget") || x.getAttribute("data-setup-budget");
          x.setAttribute("aria-pressed", v === state.budget ? "true" : "false");
        });
        apply();
      });
    });

    // 2-click "Find Your Setup" selector
    var trackerEl = document.getElementById("tracker");
    document.querySelectorAll(".setup-pill[data-setup-budget]").forEach(function (pill) {
      pill.addEventListener("click", function () {
        var val = pill.getAttribute("data-setup-budget") || "";
        state.budget = state.budget === val ? "" : val;
        document.querySelectorAll(".setup-pill[data-setup-budget], .chip[data-budget]").forEach(function (x) {
          var v = x.getAttribute("data-setup-budget") || x.getAttribute("data-budget");
          x.setAttribute("aria-pressed", v === state.budget ? "true" : "false");
        });
        apply();
        if (state.budget && state.setupSpace && trackerEl) {
          trackerEl.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    });

    document.querySelectorAll(".setup-pill[data-setup-space]").forEach(function (pill) {
      pill.addEventListener("click", function () {
        var val = pill.getAttribute("data-setup-space") || "";
        state.setupSpace = state.setupSpace === val ? "" : val;
        document.querySelectorAll(".setup-pill[data-setup-space]").forEach(function (x) {
          x.setAttribute("aria-pressed", x.getAttribute("data-setup-space") === state.setupSpace ? "true" : "false");
        });
        if (state.setupSpace === "outdoor") {
          state.lane = "range";
        } else if (state.setupSpace === "full-sim" || state.setupSpace === "compact") {
          state.lane = "sim";
        } else {
          state.lane = "all";
        }
        document.querySelectorAll(".lane-btn").forEach(function (x) {
          x.setAttribute("aria-pressed", x.getAttribute("data-lane") === state.lane ? "true" : "false");
        });
        apply();
        if (trackerEl && (state.budget || state.setupSpace)) {
          trackerEl.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    });

    var setupReset = document.getElementById("setup-reset");
    if (setupReset) {
      setupReset.addEventListener("click", function () {
        state = { lane: "all", q: "", cat: "", retailer: "", budget: "", setupSpace: "", dropsOnly: false, sort: "pct" };
      var dbEl = document.getElementById("f-drops-only"); if (dbEl) dbEl.setAttribute("aria-pressed", "false");
        if (q) q.value = "";
        if (cat) cat.value = "";
        if (ret) ret.value = "";
        if (sort) sort.value = "pct";
        document.querySelectorAll(".lane-btn").forEach(function (x) { x.setAttribute("aria-pressed", x.getAttribute("data-lane") === "all" ? "true" : "false"); });
        document.querySelectorAll(".chip[data-budget], .setup-pill").forEach(function (x) { x.setAttribute("aria-pressed", "false"); });
        apply();
      });
    }

    if (q) q.addEventListener("input", function () { state.q = q.value.trim(); apply(); });
    if (cat) cat.addEventListener("change", function () { state.cat = cat.value; apply(); });
    if (ret) ret.addEventListener("change", function () { state.retailer = ret.value; apply(); });
    if (sort) sort.addEventListener("change", function () { state.sort = sort.value; apply(); });

    var dropsBtn = document.getElementById("f-drops-only");
    if (dropsBtn) {
      dropsBtn.addEventListener("click", function () {
        state.dropsOnly = !state.dropsOnly;
        dropsBtn.setAttribute("aria-pressed", state.dropsOnly ? "true" : "false");
        apply();
      });
    }
    var urlQ = new URLSearchParams(window.location.search).get("q");
    if (urlQ) {
      var qInput = document.getElementById("f-search");
      state.q = urlQ;
      if (qInput) qInput.value = urlQ;
    }
    var reset = document.getElementById("f-reset");
    if (reset) reset.addEventListener("click", function () {
      state = { lane: "all", q: "", cat: "", retailer: "", budget: "", setupSpace: "", dropsOnly: false, sort: "pct" };
      var dbEl = document.getElementById("f-drops-only"); if (dbEl) dbEl.setAttribute("aria-pressed", "false");
      if (q) q.value = ""; if (cat) cat.value = ""; if (ret) ret.value = ""; if (sort) sort.value = "pct";
      document.querySelectorAll(".lane-btn").forEach(function (x) { x.setAttribute("aria-pressed", x.getAttribute("data-lane") === "all" ? "true" : "false"); });
      document.querySelectorAll(".chip[data-budget], .setup-pill").forEach(function (x) { x.setAttribute("aria-pressed", "false"); });
      apply();
    });

    var hash = location.hash;
    if (hash === "#lane-range" || hash === "#lane-sim") {
      state.lane = hash === "#lane-range" ? "range" : "sim";
      document.querySelectorAll(".lane-btn").forEach(function (x) { x.setAttribute("aria-pressed", x.getAttribute("data-lane") === state.lane ? "true" : "false"); });
    }
    apply();
  }

  // Helper for calculators
  function formatMoney(n) {
    if (n == null || !isFinite(n)) return "—";
    return "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
  }
  function getBestOffer(p) {
    var av = (p.offers || []).filter(function (o) { return o.stock === "in" && o.price != null; });
    if (!av.length) return null;
    var minP = Math.min.apply(null, av.map(function (o) { return o.price; }));
    var spec = { ros: 1, pb: 1, sig: 1, carls: 1, bushnell: 1 };
    return av.slice().sort(function (a, b) {
      if (a.price !== b.price) return a.price - b.price;
      if (minP >= 500) return (spec[a.retailer] ? 0 : 1) - (spec[b.retailer] ? 0 : 1);
      return 0;
    })[0];
  }

  // 5. Room Size & Space Fit Calculator (/tools/room-size-calculator/)
  var roomCalc = document.getElementById("room-size-calc");
  if (roomCalc && window.GST_DATA) {
    var D = window.GST_DATA;
    var elH = document.getElementById("rc-height");
    var elW = document.getElementById("rc-width");
    var elD = document.getElementById("rc-depth");
    var elHand = document.getElementById("rc-handedness");
    var outH = document.getElementById("rc-height-val");
    var outW = document.getElementById("rc-width-val");
    var outD = document.getElementById("rc-depth-val");
    var statusBox = document.getElementById("rc-status");
    var lmGrid = document.getElementById("rc-lm-matches");
    var encGrid = document.getElementById("rc-enc-matches");
    var lmCount = document.getElementById("rc-lm-count");
    var encCount = document.getElementById("rc-enc-count");

    // Factual manufacturer tracking types & typical indoor depth minimums (ft)
    var lmMeta = {
      "skytrak-st-max": { tech: "Photometric + Radar (side)", minDepth: 12, indoorOk: true },
      "skytrak-plus": { tech: "Photometric + Radar (side)", minDepth: 12, indoorOk: true },
      "uneekor-eye-mini": { tech: "Photometric Camera (side)", minDepth: 12, indoorOk: true },
      "uneekor-eye-mini-lite": { tech: "Photometric Camera (side)", minDepth: 12, indoorOk: true },
      "uneekor-eye-mini-core": { tech: "Photometric Camera (side)", minDepth: 12, indoorOk: true },
      "garmin-approach-r50": { tech: "3-Camera Photometric (side)", minDepth: 12, indoorOk: true },
      "bushnell-launch-pro": { tech: "3-Camera Photometric (side)", minDepth: 12, indoorOk: true },
      "foresight-gc3": { tech: "3-Camera Photometric (side)", minDepth: 12, indoorOk: true },
      "flightscope-mevo-gen2": { tech: "Radar (behind ball)", minDepth: 16, indoorOk: true },
      "flightscope-mevo-plus": { tech: "Radar (behind ball)", minDepth: 16, indoorOk: true },
      "garmin-approach-r10": { tech: "Radar (behind ball)", minDepth: 16, indoorOk: true },
      "rapsodo-mlm2pro": { tech: "Radar + Camera (behind ball)", minDepth: 16, indoorOk: true },
      "rapsodo-mlm2xpro": { tech: "Radar + Camera (behind ball)", minDepth: 16, indoorOk: true }
    };
    var encMeta = {
      "sig8-enclosure": { minW: 9, minH: 8.5, note: "Compact ~8 ft 4 in wide frame" },
      "sig10-enclosure": { minW: 11.5, minH: 9, note: "Standard ~10 ft 10 in wide frame" },
      "sig12-enclosure": { minW: 13, minH: 9.5, note: "Wide ~12 ft 2 in frame" },
      "carls-diy-enclosure-kit": { minW: 9, minH: 8.5, note: "Configurable sizes (8x8 to 9x15+)" },
      "carls-pro-enclosure-kit": { minW: 11, minH: 9, note: "Configurable heavy-duty sizes" },
      "sigpro-premium-impact-screen": { minW: 8.5, minH: 8, note: "Impact screen only (custom frame)" },
      "carls-premium-impact-screen": { minW: 8.5, minH: 8, note: "Impact screen only (custom frame)" }
    };

    function updateRoom() {
      var h = parseFloat(elH.value);
      var w = parseFloat(elW.value);
      var d = parseFloat(elD.value);
      var bothHands = elHand.value === "both";

      outH.textContent = h.toFixed(1) + " ft";
      outW.textContent = w.toFixed(1) + " ft";
      outD.textContent = d.toFixed(1) + " ft";

      var minWidthFull = bothHands ? 13 : 10;
      var statusCls = "status-ready";
      var statusTitle = "Full Swing Ready";
      var statusMsg = "";

      if (h < 8.5 || d < 11 || w < 9) {
        statusCls = "status-tight";
        statusTitle = "Too Tight for Full Indoor Swing";
        statusMsg = "With " + h.toFixed(1) + "' ceiling, " + w.toFixed(1) + "' width, and " + d.toFixed(1) + "' depth, a full indoor driver swing is likely restricted. Consider outdoor range tech, a backyard net setup, or verifying swing clearance carefully with your longest club.";
      } else if (h < 9.0 || w < minWidthFull || d < 12) {
        statusCls = "status-compact";
        statusTitle = "Irons / Compact Sim Fit";
        statusMsg = "Your room can fit a compact camera-based simulator, though tall golfers or drivers may feel tight" + (bothHands && w < 13 ? " (center-hitting for both right- and left-handed players generally needs 13'+ width)" : "") + ". Side-mounted photometric units (~12–14 ft depth) fit far better here than rear radar units (~16–20 ft depth).";
      } else {
        var radarNote = d >= 16
          ? "Your " + d.toFixed(1) + "' depth supports both side-mounted photometric/camera units (~12–14 ft) and rear-mounted radar units (~16–20 ft)."
          : "Your " + d.toFixed(1) + "' depth is ideal for side-mounted photometric/camera units (~12–14 ft), while rear-mounted radar units typically need 16–20 ft of total depth.";
        statusMsg = "Great dimensions for a full-swing indoor simulator" + (bothHands ? " with comfortable room for right- and left-handed players." : ".") + " " + radarNote;
      }

      statusBox.className = "status-banner " + statusCls;
      statusBox.innerHTML = "<strong>" + statusTitle + "</strong><p style='margin:6px 0 0'>" + statusMsg + "</p>";

      var lms = D.products.filter(function (p) { return p.category === "launch-monitor" || p.category === "portable-lm"; });
      var fitLms = lms.filter(function (p) {
        var m = lmMeta[p.slug] || { minDepth: 12 };
        return d >= m.minDepth && h >= 8.5 && w >= 9;
      });
      lmCount.textContent = fitLms.length + " compatible launch monitor" + (fitLms.length === 1 ? "" : "s");
      if (!fitLms.length) {
        lmGrid.innerHTML = '<p class="note-small">No indoor launch monitors fit these exact dimensions. Try increasing depth to at least 12 ft (for camera units) or 16 ft (for radar units), or explore our <a href="../../range-golf-tech/">Outdoor Range &amp; Golf Tech</a> hub.</p>';
      } else {
        lmGrid.innerHTML = fitLms.map(function (p) {
          var b = getBestOffer(p);
          var m = lmMeta[p.slug] || { tech: "Launch Monitor", minDepth: 12 };
          return '<div class="match-card">' +
            '<a class="match-name" href="../../products/' + p.slug + '/">' + p.name + '</a>' +
            '<span class="note-small">' + m.tech + ' &middot; Min depth ~' + m.minDepth + ' ft</span>' +
            '<div class="price-row"><span class="price" style="font-size:1.1rem">' + (b ? formatMoney(b.price) : "—") + '</span>' +
            '<a class="btn btn-outline btn-sm" href="../../products/' + p.slug + '/">Compare Deals</a></div>' +
          '</div>';
        }).join("");
      }

      var encs = D.products.filter(function (p) { return p.category === "enclosure"; });
      var fitEncs = encs.filter(function (p) {
        var m = encMeta[p.slug] || { minW: 9, minH: 8.5 };
        return w >= m.minW && h >= m.minH;
      });
      encCount.textContent = fitEncs.length + " compatible enclosure / screen option" + (fitEncs.length === 1 ? "" : "s");
      if (!fitEncs.length) {
        encGrid.innerHTML = '<p class="note-small">Room width or ceiling height is below standard enclosure frame minimums (typically 8.5 ft+ ceiling and 9 ft+ width).</p>';
      } else {
        encGrid.innerHTML = fitEncs.map(function (p) {
          var b = getBestOffer(p);
          var m = encMeta[p.slug] || { note: "Enclosure / screen" };
          return '<div class="match-card">' +
            '<a class="match-name" href="../../products/' + p.slug + '/">' + p.name + '</a>' +
            '<span class="note-small">' + m.note + '</span>' +
            '<div class="price-row"><span class="price" style="font-size:1.1rem">' + (b ? (b.from ? "From " : "") + formatMoney(b.price) : "—") + '</span>' +
            '<a class="btn btn-outline btn-sm" href="../../products/' + p.slug + '/">Compare Deals</a></div>' +
          '</div>';
        }).join("");
      }
    }

    [elH, elW, elD, elHand].forEach(function (el) {
      if (el) el.addEventListener("input", updateRoom);
      if (el) el.addEventListener("change", updateRoom);
    });
    updateRoom();
  }

  // 6. True 3-Year Total Cost & Subscription Calculator (/tools/total-cost-calculator/)
  // The <option> lists and initial totals are pre-rendered in the static HTML, so the
  // dropdowns are usable even before this script runs (e.g. iOS Safari on a slow link).
  // This block refreshes the options from the live product data when available and
  // recomputes totals on load and on every change/input.
  var costCalc = document.getElementById("total-cost-calc");
  if (costCalc) {
    var D2 = window.GST_DATA && window.GST_DATA.products ? window.GST_DATA : null;
    var bySlug = {};
    if (D2) D2.products.forEach(function (p) { bySlug[p.slug] = p; });

    var selLm = document.getElementById("tc-lm");
    var selEnc = document.getElementById("tc-enc");
    var selMat = document.getElementById("tc-mat");
    var selProj = document.getElementById("tc-proj");
    var selSoft = document.getElementById("tc-soft");
    var customSoft = document.getElementById("tc-soft-custom");

    var outUpfront = document.getElementById("tc-upfront");
    var outAnnual = document.getElementById("tc-annual");
    var outThreeYr = document.getElementById("tc-3yr");
    var outBreakdown = document.getElementById("tc-breakdown");

    function escHtml(s) {
      return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }

    function populateSelect(sel, cats, defaultSlug, skipLabel) {
      if (!sel || !D2) return; // keep the pre-rendered options
      var current = sel.options.length ? sel.value : defaultSlug;
      var opts = '<option value="" data-price="0">' + escHtml(skipLabel) + ' ($0)</option>';
      var values = [""];
      D2.products.filter(function (p) { return cats.indexOf(p.category) !== -1; }).forEach(function (p) {
        var b = getBestOffer(p);
        if (!b) return;
        values.push(p.slug);
        opts += '<option value="' + escHtml(p.slug) + '" data-price="' + b.price + '"' + (b.from ? ' data-from="1"' : "") + '>' + escHtml(p.name) + ' &mdash; ' + (b.from ? "From " : "") + formatMoney(b.price) + '</option>';
      });
      if (values.length < 2) return; // nothing usable in data; keep pre-rendered options
      sel.innerHTML = opts;
      sel.value = values.indexOf(current) !== -1 ? current : (values.indexOf(defaultSlug) !== -1 ? defaultSlug : "");
    }

    populateSelect(selLm, ["launch-monitor", "portable-lm"], "skytrak-st-max", "None / Skip Launch Monitor (already own)");
    populateSelect(selEnc, ["enclosure"], "carls-diy-enclosure-kit", "None / Skip Enclosure (already own or practice net)");
    populateSelect(selMat, ["mat"], "carls-hotshot-mat-system", "None / Skip Hitting Mat (already own)");
    populateSelect(selProj, ["projector"], "benq-tk710sti", "None / Skip Projector (use TV, tablet or monitor)");

    function selectedItem(sel) {
      if (!sel) return null;
      var slug = sel.value;
      if (!slug) return null;
      var opt = sel.options[sel.selectedIndex];
      var p = bySlug[slug];
      var b = p ? getBestOffer(p) : null;
      if (b) return { slug: slug, name: p.name, price: b.price, from: !!b.from };
      // Fallback: price embedded on the pre-rendered <option>
      var dp = opt ? parseFloat(opt.getAttribute("data-price")) : NaN;
      if (!isFinite(dp)) return null;
      var label = opt ? opt.textContent.replace(/\s+[\u2014-]\s+(From\s+)?\$[\d,.]+\s*$/, "") : slug;
      return { slug: slug, name: label, price: dp, from: !!(opt && opt.getAttribute("data-from")) };
    }

    function updateCost() {
      var items = [
        { label: "Launch Monitor", sel: selLm },
        { label: "Enclosure / Screen", sel: selEnc },
        { label: "Hitting Mat", sel: selMat },
        { label: "Projector", sel: selProj }
      ];

      var upfront = 0;
      var rows = [];
      items.forEach(function (it) {
        var s = selectedItem(it.sel);
        if (!s) {
          rows.push('<tr><td>' + it.label + '</td><td>Skipped / Already own</td><td class="num">$0</td></tr>');
          return;
        }
        upfront += s.price;
        rows.push('<tr><td>' + it.label + '</td><td><a href="../../products/' + escHtml(s.slug) + '/">' + escHtml(s.name) + '</a></td><td class="num">' + (s.from ? "From " : "") + formatMoney(s.price) + '</td></tr>');
      });

      var annualSoft = 0;
      if (selSoft) annualSoft = selSoft.value === "custom" ? Math.max(0, parseFloat(customSoft && customSoft.value) || 0) : parseFloat(selSoft.value) || 0;
      if (customSoft && selSoft) customSoft.disabled = selSoft.value !== "custom";
      var threeYrSoft = annualSoft * 3;
      var threeYrTotal = upfront + threeYrSoft;

      rows.push('<tr><td>Software (3 Years)</td><td>Estimated annual subscription (' + formatMoney(annualSoft) + '/yr &times; 3)</td><td class="num">' + formatMoney(threeYrSoft) + '</td></tr>');

      if (outUpfront) outUpfront.textContent = formatMoney(upfront);
      if (outAnnual) outAnnual.textContent = formatMoney(annualSoft) + "/yr";
      if (outThreeYr) outThreeYr.textContent = formatMoney(threeYrTotal);
      if (outBreakdown) outBreakdown.innerHTML = rows.join("");
    }

    [selLm, selEnc, selMat, selProj, selSoft, customSoft].forEach(function (el) {
      if (!el) return;
      el.addEventListener("change", updateCost);
      el.addEventListener("input", updateCost);
    });
    updateCost();
  }

  // ---------- Price-drop email alert forms ----------
  var alertForms = document.querySelectorAll("form[data-alert-form]");
  alertForms.forEach(function (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var btn = form.querySelector('button[type="submit"]');
      var msg = form.parentElement ? form.parentElement.querySelector(".alert-msg") : null;
      var emailEl = form.querySelector('input[name="email"]');
      var hpEl = form.querySelector('input[name="website"]');
      var slugEl = form.querySelector('[name="product_slug"]');
      var nameEl = form.querySelector('[name="product_name"]');
      var priceEl = form.querySelector('[name="baseline_price"]');

      var email = emailEl ? emailEl.value.trim() : "";
      var slug = slugEl ? slugEl.value.trim() : "";
      var pname = nameEl ? nameEl.value.trim() : "";
      var bprice = priceEl ? priceEl.value.trim() : "";

      if (slugEl && slugEl.tagName === "SELECT") {
        var opt = slugEl.options[slugEl.selectedIndex];
        if (opt) {
          pname = opt.getAttribute("data-name") || opt.textContent.trim();
          bprice = opt.getAttribute("data-price") || "";
        }
      }

      if (!email || email.indexOf("@") < 1) {
        if (msg) { msg.textContent = "Please enter a valid email address."; msg.className = "alert-msg is-err"; }
        return;
      }
      if (!slug) {
        if (msg) { msg.textContent = "Please pick a product to track."; msg.className = "alert-msg is-err"; }
        return;
      }

      if (btn) { btn.disabled = true; btn.dataset.orig = btn.textContent; btn.textContent = "Saving…"; }
      if (msg) { msg.textContent = ""; msg.className = "alert-msg"; }

      fetch("/api/alerts/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email,
          product_slug: slug,
          product_name: pname,
          baseline_price: bprice ? Number(bprice) : null,
          website: hpEl ? hpEl.value : ""
        })
      })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
      .then(function (res) {
        if (res.ok && res.data && res.data.ok) {
          if (msg) { msg.textContent = res.data.message || "You're on the list!"; msg.className = "alert-msg"; }
          if (emailEl) emailEl.value = "";
        } else {
          if (msg) { msg.textContent = (res.data && res.data.error) || "Could not save alert. Please try again."; msg.className = "alert-msg is-err"; }
        }
      })
      .catch(function () {
        if (msg) { msg.textContent = "Network error. Please try again in a moment."; msg.className = "alert-msg is-err"; }
      })
      .finally(function () {
        if (btn) { btn.disabled = false; btn.textContent = btn.dataset.orig || "Notify Me"; }
      });
    });
  });

})();
