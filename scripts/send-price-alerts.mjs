#!/usr/bin/env node
// Invoked after the twice-weekly price-check deploy to notify confirmed price-alert subscribers.
// Usage:
//   GST_ALERT_TRIGGER_SECRET="<secret>" node scripts/send-price-alerts.mjs [--dry-run]
// Or reads secret from /workspace/.gst-alert-secret if env var is not set.

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dryRun = process.argv.includes("--dry-run");

let secret = process.env.GST_ALERT_TRIGGER_SECRET || "";
if (!secret && fs.existsSync("/workspace/.gst-alert-secret")) {
  secret = fs.readFileSync("/workspace/.gst-alert-secret", "utf8").trim();
}
if (!secret) {
  console.error("Missing GST_ALERT_TRIGGER_SECRET (env var or /workspace/.gst-alert-secret).");
  process.exit(1);
}

const code = fs.readFileSync(path.join(ROOT, "data/products.js"), "utf8");
const ctx = { window: {} };
vm.runInNewContext(code, ctx);
const { products, retailers } = ctx.window.GST_DATA;

const payloadProducts = [];
for (const p of products) {
  const avail = (p.offers || []).filter((o) => o.stock === "in" && o.price != null);
  if (!avail.length) continue;
  avail.sort((a, b) => a.price - b.price);
  const best = avail[0];
  payloadProducts.push({
    slug: p.slug,
    name: p.name,
    bestPrice: best.price,
    was: best.was ?? null,
    retailer: retailers[best.retailer]?.name || best.retailer,
  });
}

const endpoint = process.env.GST_ALERT_ENDPOINT || "https://golfsimtracker.com/api/alerts/trigger";
const res = await fetch(endpoint, {
  method: "POST",
  headers: {
    "Authorization": "Bearer " + secret,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ dryRun, products: payloadProducts }),
});

const out = await res.json();
console.log(JSON.stringify(out, null, 2));
if (!res.ok) process.exit(1);
