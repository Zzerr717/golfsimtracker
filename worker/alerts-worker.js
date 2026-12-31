// Golf Sim Tracker — Price-Drop Alert Worker (Cloudflare Workers + D1, $0 Free Tier)
// Routes: https://golfsimtracker.com/api/alerts/*
// Compliance: Double opt-in, one-click RFC 8058 unsubscribe, CAN-SPAM postal address gate.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SLUG_RE = /^[a-z0-9-]{2,120}$/;

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

function htmlPage(title, heading, bodyHtml, status = 200) {
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="robots" content="noindex,nofollow">
  <title>${escapeHtml(title)} | Golf Sim Tracker</title>
  <style>
    body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f7f8f6;color:#14231c;line-height:1.55}
    .box{max-width:560px;margin:48px auto;padding:28px 24px;background:#fff;border:1px solid #d9e2dc;border-radius:14px;box-shadow:0 6px 24px rgba(13,43,29,.06)}
    .brand{font-weight:800;color:#0d3b26;font-size:.95rem;letter-spacing:.02em;text-transform:uppercase;margin:0 0 12px}
    h1{margin:0 0 12px;font-size:1.5rem;color:#0d3b26}
    p{margin:0 0 14px;color:#31433a}
    .btn{display:inline-block;padding:10px 16px;border-radius:8px;background:#0d3b26;color:#fff;text-decoration:none;font-weight:600;margin-right:8px}
    .btn-ghost{background:#eef3f0;color:#0d3b26}
  </style>
</head>
<body>
  <main class="box">
    <p class="brand">Golf Sim Tracker</p>
    <h1>${escapeHtml(heading)}</h1>
    ${bodyHtml}
  </main>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function money(n) {
  if (n == null || Number.isNaN(Number(n))) return "N/A";
  const num = Number(n);
  return "$" + num.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

function randomToken(bytes = 24) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hashIp(ip) {
  const data = new TextEncoder().encode("gst-rl:" + (ip || "unknown"));
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest)).slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sendResendEmail(env, { to, subject, html, text, unsubscribeUrl }) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + env.RESEND_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.FROM_EMAIL || "Golf Sim Tracker Alerts <alerts@golfsimtracker.com>",
      to: [to],
      subject,
      html,
      text,
      headers: {
        "List-Unsubscribe": `<${unsubscribeUrl}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Resend HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }
  return res.json();
}

async function checkRateLimit(env, ipHash) {
  const now = Math.floor(Date.now() / 1000);
  const windowSec = 900; // 15 minutes
  const cutoff = now - windowSec;
  await env.DB.prepare("DELETE FROM rate_limits WHERE created_at < ?").bind(cutoff).run();
  const row = await env.DB.prepare("SELECT COUNT(*) as cnt FROM rate_limits WHERE ip_hash = ? AND created_at >= ?")
    .bind(ipHash, cutoff)
    .first();
  if ((row?.cnt || 0) >= 8) return false;
  await env.DB.prepare("INSERT INTO rate_limits (ip_hash, created_at) VALUES (?, ?)").bind(ipHash, now).run();
  return true;
}

function getCorsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const siteUrl = (env.SITE_URL || "https://golfsimtracker.com").replace(/\/$/, "");
  const allowed = origin === siteUrl || origin === "https://www.golfsimtracker.com" || origin.endsWith(".golfsimtracker.pages.dev");
  return allowed ? {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
  } : {};
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = getCorsHeaders(request, env);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    const path = url.pathname.replace(/\/+$/, "");

    // Health check (no secrets exposed)
    if (path === "/api/alerts/health" && request.method === "GET") {
      return json({
        ok: true,
        alertsEnabled: env.ALERTS_ENABLED === "true",
        hasPostalAddress: Boolean(env.POSTAL_ADDRESS && env.POSTAL_ADDRESS.trim().length > 5),
        hasEmailProvider: Boolean(env.RESEND_API_KEY && env.RESEND_API_KEY.trim().length > 5),
      }, 200, cors);
    }

    // Subscribe: POST /api/alerts/subscribe
    if (path === "/api/alerts/subscribe" && request.method === "POST") {
      let body;
      try {
        const ct = request.headers.get("Content-Type") || "";
        if (ct.includes("application/json")) {
          body = await request.json();
        } else {
          const fd = await request.formData();
          body = Object.fromEntries(fd.entries());
        }
      } catch {
        return json({ ok: false, error: "Invalid request body." }, 400, cors);
      }

      // Honeypot check: silently succeed without storing if bot filled hidden field
      if (body.website && String(body.website).trim() !== "") {
        return json({ ok: true, status: "accepted", message: "Thanks! Check your inbox." }, 200, cors);
      }

      const email = String(body.email || "").trim().toLowerCase();
      const productSlug = String(body.product_slug || body.slug || "").trim().toLowerCase();
      const productName = String(body.product_name || productSlug).trim().slice(0, 140);
      const baselinePrice = body.baseline_price != null && body.baseline_price !== "" && !Number.isNaN(Number(body.baseline_price))
        ? Number(body.baseline_price)
        : null;

      if (!EMAIL_RE.test(email) || email.length > 254) {
        return json({ ok: false, error: "Please enter a valid email address." }, 400, cors);
      }
      if (!SLUG_RE.test(productSlug)) {
        return json({ ok: false, error: "Please choose a valid product to track." }, 400, cors);
      }

      const ip = request.headers.get("CF-Connecting-IP") || "";
      const ipHash = await hashIp(ip);
      const allowed = await checkRateLimit(env, ipHash);
      if (!allowed) {
        return json({ ok: false, error: "Too many requests. Please try again in a few minutes." }, 429, cors);
      }

      const nowIso = new Date().toISOString();
      const confirmToken = randomToken(24);
      const unsubscribeToken = randomToken(24);

      const existing = await env.DB.prepare(
        "SELECT id, status, confirm_token, unsubscribe_token FROM subscriptions WHERE email = ? AND product_slug = ?"
      ).bind(email, productSlug).first();

      let activeConfirmToken = confirmToken;
      let activeUnsubToken = unsubscribeToken;

      if (existing) {
        if (existing.status === "confirmed") {
          return json({
            ok: true,
            status: "already_confirmed",
            message: `You're already subscribed to price-drop alerts for ${productName}.`,
          }, 200, cors);
        }
        // Re-subscribe or refresh pending confirmation
        activeConfirmToken = existing.confirm_token || confirmToken;
        activeUnsubToken = existing.unsubscribe_token || unsubscribeToken;
        await env.DB.prepare(
          `UPDATE subscriptions
           SET product_name = ?, baseline_price = COALESCE(?, baseline_price),
               status = 'pending_confirm', confirm_token = ?, unsubscribe_token = ?,
               unsubscribed_at = NULL, ip_hash = ?
           WHERE id = ?`
        ).bind(productName, baselinePrice, activeConfirmToken, activeUnsubToken, ipHash, existing.id).run();
      } else {
        await env.DB.prepare(
          `INSERT INTO subscriptions
           (email, product_slug, product_name, baseline_price, status, confirm_token, unsubscribe_token, created_at, ip_hash)
           VALUES (?, ?, ?, ?, 'pending_confirm', ?, ?, ?, ?)`
        ).bind(email, productSlug, productName, baselinePrice, activeConfirmToken, activeUnsubToken, nowIso, ipHash).run();
      }

      const siteUrl = (env.SITE_URL || "https://golfsimtracker.com").replace(/\/$/, "");
      const confirmUrl = `${siteUrl}/api/alerts/confirm?token=${activeConfirmToken}`;
      const unsubUrl = `${siteUrl}/api/alerts/unsubscribe?token=${activeUnsubToken}`;

      // Send double opt-in confirmation email (purely transactional) if email provider is configured
      if (env.RESEND_API_KEY && env.RESEND_API_KEY.trim().length > 5) {
        try {
          const priceNote = baselinePrice != null ? ` (currently ${money(baselinePrice)})` : "";
          const postalFooter = env.POSTAL_ADDRESS && env.POSTAL_ADDRESS.trim()
            ? `<p style="font-size:12px;color:#66786e;margin-top:16px">${escapeHtml(env.POSTAL_ADDRESS.trim())}</p>`
            : "";
          await sendResendEmail(env, {
            to: email,
            subject: `Confirm your price-drop alert for ${productName}`,
            unsubscribeUrl: unsubUrl,
            html: `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:540px;margin:0 auto;color:#14231c">
              <h2 style="color:#0d3b26">Confirm your Golf Sim Tracker price alert</h2>
              <p>You asked to be notified when the verified best price drops on <strong>${escapeHtml(productName)}</strong>${escapeHtml(priceNote)}.</p>
              <p style="margin:22px 0"><a href="${confirmUrl}" style="display:inline-block;padding:12px 20px;background:#0d3b26;color:#fff;text-decoration:none;border-radius:8px;font-weight:600">Confirm Price Alert</a></p>
              <p style="font-size:13px;color:#4f6358">We only email you when a verified retailer price drops. No newsletters, no spam.</p>
              <p style="font-size:12px;color:#66786e">Didn't request this? Ignore this email or <a href="${unsubUrl}">unsubscribe with one click</a>.</p>
              ${postalFooter}
            </div>`,
            text: `Confirm your Golf Sim Tracker price alert for ${productName}${priceNote}:\n\n${confirmUrl}\n\nWe only email when a verified retailer price drops.\nUnsubscribe: ${unsubUrl}`,
          });
          return json({
            ok: true,
            status: "confirmation_sent",
            message: `Check your inbox to confirm your price-drop alert for ${productName}.`,
          }, 200, cors);
        } catch (err) {
          return json({
            ok: true,
            status: "queued",
            message: `You're on the list for ${productName}! We'll email your confirmation link shortly.`,
          }, 200, cors);
        }
      }

      // Email provider not yet connected — subscription safely saved in D1
      return json({
        ok: true,
        status: "queued",
        message: `You're on the list for ${productName}! We'll send a confirmation email as soon as price-drop delivery is activated.`,
      }, 200, cors);
    }

    // Confirm double opt-in: GET /api/alerts/confirm?token=...
    if (path === "/api/alerts/confirm" && request.method === "GET") {
      const token = (url.searchParams.get("token") || "").trim();
      if (!token) {
        return htmlPage("Invalid Link", "Invalid confirmation link", "<p>That confirmation link is missing a token.</p><p><a class=\"btn\" href=\"/\">Back to Golf Sim Tracker</a></p>", 400);
      }
      const row = await env.DB.prepare(
        "SELECT id, product_slug, product_name, status, unsubscribe_token FROM subscriptions WHERE confirm_token = ?"
      ).bind(token).first();
      if (!row) {
        return htmlPage("Link Not Found", "Confirmation link not found", "<p>This confirmation link has expired or does not exist.</p><p><a class=\"btn\" href=\"/\">Back to Golf Sim Tracker</a></p>", 404);
      }
      if (row.status !== "confirmed") {
        await env.DB.prepare(
          "UPDATE subscriptions SET status = 'confirmed', confirmed_at = ? WHERE id = ?"
        ).bind(new Date().toISOString(), row.id).run();
      }
      const prodHref = `/products/${encodeURIComponent(row.product_slug)}/`;
      const unsubHref = `/api/alerts/unsubscribe?token=${encodeURIComponent(row.unsubscribe_token)}`;
      return htmlPage(
        "Alert Confirmed",
        "Price-drop alert confirmed",
        `<p>You're all set. We'll email you if the verified best price drops on <strong>${escapeHtml(row.product_name)}</strong> during our Tuesday &amp; Friday price checks.</p>
         <p><a class="btn" href="${prodHref}">View ${escapeHtml(row.product_name)}</a> <a class="btn btn-ghost" href="/">All Deals</a></p>
         <p style="font-size:.85rem;color:#5a6e63;margin-top:20px">Changed your mind? <a href="${unsubHref}">Unsubscribe in one click</a>.</p>`,
        200
      );
    }

    // One-click unsubscribe: GET or POST /api/alerts/unsubscribe?token=...
    if (path === "/api/alerts/unsubscribe" && (request.method === "GET" || request.method === "POST")) {
      const token = (url.searchParams.get("token") || "").trim();
      if (!token) {
        return request.method === "POST"
          ? json({ ok: false, error: "Missing token" }, 400)
          : htmlPage("Invalid Link", "Invalid unsubscribe link", "<p>Missing unsubscribe token.</p><p><a class=\"btn\" href=\"/\">Back to Golf Sim Tracker</a></p>", 400);
      }
      const row = await env.DB.prepare(
        "SELECT id, product_name FROM subscriptions WHERE unsubscribe_token = ?"
      ).bind(token).first();
      if (!row) {
        return request.method === "POST"
          ? json({ ok: false, error: "Not found" }, 404)
          : htmlPage("Not Found", "Subscription not found", "<p>That unsubscribe link is no longer active.</p><p><a class=\"btn\" href=\"/\">Back to Golf Sim Tracker</a></p>", 404);
      }
      await env.DB.prepare(
        "UPDATE subscriptions SET status = 'unsubscribed', unsubscribed_at = ? WHERE id = ?"
      ).bind(new Date().toISOString(), row.id).run();

      if (request.method === "POST") {
        return json({ ok: true, unsubscribed: true });
      }
      return htmlPage(
        "Unsubscribed",
        "You've been unsubscribed",
        `<p>You will no longer receive price-drop alerts for <strong>${escapeHtml(row.product_name)}</strong>.</p>
         <p><a class="btn" href="/">Back to Golf Sim Tracker</a></p>`,
        200
      );
    }

    // Trigger price-drop alerts: POST /api/alerts/trigger (Bearer secret required)
    if (path === "/api/alerts/trigger" && request.method === "POST") {
      const auth = request.headers.get("Authorization") || "";
      const expected = env.ALERT_TRIGGER_SECRET ? "Bearer " + env.ALERT_TRIGGER_SECRET : "";
      if (!expected || auth !== expected) {
        return json({ ok: false, error: "Unauthorized" }, 401);
      }

      let payload;
      try {
        payload = await request.json();
      } catch {
        return json({ ok: false, error: "Invalid JSON payload" }, 400);
      }

      const dryRun = Boolean(payload.dryRun);
      const products = Array.isArray(payload.products) ? payload.products : [];
      const priceMap = new Map();
      for (const p of products) {
        if (p && p.slug && p.bestPrice != null && !Number.isNaN(Number(p.bestPrice))) {
          priceMap.set(String(p.slug), {
            name: String(p.name || p.slug),
            price: Number(p.bestPrice),
            retailer: String(p.retailer || ""),
            was: p.was != null ? Number(p.was) : null,
          });
        }
      }

      const alertsEnabled = env.ALERTS_ENABLED === "true";
      const postalAddress = (env.POSTAL_ADDRESS || "").trim();
      const hasProvider = Boolean(env.RESEND_API_KEY && env.RESEND_API_KEY.trim().length > 5);

      if (!dryRun && (!alertsEnabled || !postalAddress || !hasProvider)) {
        return json({
          ok: false,
          held: true,
          reason: !alertsEnabled
            ? "ALERTS_ENABLED is false (held pending CAN-SPAM postal address & go-live)"
            : !postalAddress
              ? "POSTAL_ADDRESS Worker secret is not set (required by CAN-SPAM)"
              : "RESEND_API_KEY Worker secret is not set",
          alertsEnabled,
          hasPostalAddress: Boolean(postalAddress),
          hasEmailProvider: hasProvider,
        }, 200);
      }

      const { results: subs } = await env.DB.prepare(
        "SELECT id, email, product_slug, product_name, baseline_price, last_alerted_price, unsubscribe_token FROM subscriptions WHERE status = 'confirmed'"
      ).all();

      const maxPerRun = Math.min(Number(env.MAX_EMAILS_PER_RUN || 80), 95);
      const siteUrl = (env.SITE_URL || "https://golfsimtracker.com").replace(/\/$/, "");
      const seenKey = new Set();
      const matched = [];
      let sent = 0;
      const errors = [];

      for (const sub of subs || []) {
        const cur = priceMap.get(sub.product_slug);
        if (!cur) continue;
        const refPrice = sub.last_alerted_price != null ? Number(sub.last_alerted_price) : (sub.baseline_price != null ? Number(sub.baseline_price) : null);
        if (refPrice == null || cur.price >= refPrice) continue;
        // Require at least a $1 drop to avoid rounding noise
        if (refPrice - cur.price < 1) continue;

        const dedupeKey = `${sub.email}|${sub.product_slug}|${cur.price}`;
        if (seenKey.has(dedupeKey)) continue;
        seenKey.add(dedupeKey);

        matched.push({
          email: sub.email,
          slug: sub.product_slug,
          name: cur.name,
          previousPrice: refPrice,
          newPrice: cur.price,
          savings: Math.round((refPrice - cur.price) * 100) / 100,
          retailer: cur.retailer,
        });

        if (dryRun || sent >= maxPerRun) continue;

        const prodUrl = `${siteUrl}/products/${encodeURIComponent(sub.product_slug)}/`;
        const unsubUrl = `${siteUrl}/api/alerts/unsubscribe?token=${encodeURIComponent(sub.unsubscribe_token)}`;
        const dropAmt = money(refPrice - cur.price);

        try {
          await sendResendEmail(env, {
            to: sub.email,
            subject: `Price Drop: ${cur.name} is now ${money(cur.price)} (down ${dropAmt})`,
            unsubscribeUrl: unsubUrl,
            html: `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;color:#14231c">
              <p style="font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#0d3b26;margin:0 0 8px">Golf Sim Tracker &middot; Verified Price Drop</p>
              <h2 style="margin:0 0 12px;color:#0d3b26">${escapeHtml(cur.name)} dropped to ${money(cur.price)}</h2>
              <p>Our latest verified price check spotted a drop of <strong>${dropAmt}</strong> (down from ${money(refPrice)}) at <strong>${escapeHtml(cur.retailer)}</strong>.</p>
              <p style="margin:22px 0"><a href="${prodUrl}" style="display:inline-block;padding:12px 20px;background:#0d3b26;color:#fff;text-decoration:none;border-radius:8px;font-weight:600">Compare Verified Retailer Offers</a></p>
              <p style="font-size:12px;color:#66786e">Prices and availability can change at any time. Golf Sim Tracker may earn an affiliate commission on qualifying purchases.</p>
              <p style="font-size:12px;color:#66786e"><a href="${unsubUrl}">Unsubscribe from ${escapeHtml(cur.name)} alerts</a></p>
              <p style="font-size:12px;color:#66786e">${escapeHtml(postalAddress)}</p>
            </div>`,
            text: `Price Drop: ${cur.name} is now ${money(cur.price)} (down ${dropAmt} from ${money(refPrice)}) at ${cur.retailer}.\n\nCompare offers: ${prodUrl}\n\nUnsubscribe: ${unsubUrl}\n${postalAddress}`,
          });
          await env.DB.prepare(
            "UPDATE subscriptions SET last_alerted_price = ?, last_alerted_at = ? WHERE id = ?"
          ).bind(cur.price, new Date().toISOString(), sub.id).run();
          sent++;
        } catch (err) {
          errors.push({ slug: sub.product_slug, error: String(err.message || err) });
        }
      }

      await env.DB.prepare(
        "INSERT INTO alert_runs (ran_at, products_checked, drops_found, emails_sent, dry_run, notes) VALUES (?, ?, ?, ?, ?, ?)"
      ).bind(new Date().toISOString(), priceMap.size, matched.length, sent, dryRun ? 1 : 0, errors.length ? JSON.stringify(errors) : null).run();

      return json({
        ok: true,
        dryRun,
        productsChecked: priceMap.size,
        confirmedSubscribers: (subs || []).length,
        dropsFound: matched.length,
        emailsSent: sent,
        capped: matched.length > maxPerRun,
        matches: dryRun ? matched : undefined,
        errors: errors.length ? errors : undefined,
      });
    }

    return json({ ok: false, error: "Not found" }, 404, cors);
  },
};
