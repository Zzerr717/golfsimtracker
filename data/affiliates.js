/* Golf Sim Tracker — affiliate configuration.
 * Every program defaults to "pending", so outbound links use the clean direct
 * retailer URL from data/products.js. When a program approves the site, set
 * status: "active" and fill in the fields its link format needs. The link
 * builder in assets/js/site.js (and scripts/generate-pages.mjs) only rewrites a
 * URL when status is "active" AND the required fields are filled.
 *
 * Link formats supported:
 *   amazon : https://www.amazon.com/dp/ASIN?tag=TRACKING_ID
 *   param  : append ?PARAM=VALUE (e.g. Shop Indoor Golf direct program uses ?aff=CODE)
 *   wrap   : PREFIX + encodeURIComponent(url)  (network deep links such as CJ / Impact / AvantLink)
 */
(function (root) {
  root.GST_AFFILIATES = {
    disclosureShort: "Golf Sim Tracker may earn a commission from qualifying purchases made through retailer links, at no extra cost to you.",
    programs: {
      amazon: {
        retailer: "amazon", name: "Amazon Associates", network: "Amazon Associates",
        status: "pending", format: "amazon", trackingId: "",
        notes: "Existing Amazon Associates account can add golfsimtracker.com and a new tracking ID. Sports category listed at 3% in 2026 rate tables; 24-hour cookie."
      },
      sig: {
        retailer: "sig", name: "Shop Indoor Golf (The Indoor Golf Shop)", network: "CJ Affiliate or Affiliatly",
        status: "pending", format: "param", param: "aff", value: "",
        notes: "CJ: 0-7.5%, 30-day cookie. Affiliatly: 0-10%, 30-day cookie. Partners may join only one. If approved through CJ, switch format to \"wrap\" with the CJ deep-link prefix."
      },
      pb: {
        retailer: "pb", name: "PlayBetter Partners", network: "Not stated on program page",
        status: "pending", format: "wrap", prefix: "",
        notes: "Entry-level 5%, up to 10%. Cookie window not published. Commissions valid 60 days after purchase."
      },
      ros: {
        retailer: "ros", name: "Rain or Shine Golf", network: "UpPromote (third-party sources)",
        status: "pending", format: "wrap", prefix: "",
        notes: "5% commission, 30-day cookie per third-party listings; confirm on approval."
      },
      bushnell: {
        retailer: "bushnell", name: "Bushnell Golf", network: "Impact",
        status: "pending", format: "wrap", prefix: "",
        notes: "Commission not published on official page (third-party figures 5-6%); 30-day cookie per third-party listing."
      },
      carls: {
        retailer: "carls", name: "Carl's Place", network: "AvantLink (program 29797)",
        status: "pending", format: "wrap", prefix: "",
        notes: "45-day cookie (official). Commission shown after approval. Hold until the site has traffic; an earlier AvantLink application for another site was declined as too new."
      }
    }
  };
})(typeof window !== "undefined" ? window : globalThis);
