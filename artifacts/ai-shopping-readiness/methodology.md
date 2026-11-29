# AI Shopping Readiness Methodology — Product Data Consistency & Discovery Preparation

**Evidence level:** `synthetic-test` (deterministic client-side validation and cross-source comparison run on clearly labeled fictional merchant scenarios using `.example` domains — never live website crawling, merchant account access, LLM ranking simulation, or guaranteed AI visibility).

## 1. Primary-Source Platform Documentation (Verified 2026-11-28)

This artifact strictly separates **documented platform requirements**, **conditional requirements**, **optional enhancements**, and **general engineering best practices**:

1. **OpenAI ChatGPT Shopping & Product Feeds**
   - Sources: `https://developers.openai.com/commerce/guides/submit-product-feeds`, `https://chatgpt.com/merchants/`, and `https://platform.openai.com/docs/bots`.
   - Documented core feed attributes: `item_id`, `title`, `description`, `url`, `brand`, `seller_name`, `image_url`, `availability` (`in_stock`, `out_of_stock`, `pre_order`, `backorder`, `unknown`), `price` (numeric + ISO 4217 currency code, e.g. `34.00 USD`), plus geo fields `target_countries` and `store_country` (and conditional variant grouping such as `item_group_id` when items have variations).
   - Crawler note: `OAI-SearchBot` controls search/shopping discovery independently of `GPTBot` (model training). Blocking `OAI-SearchBot` in `robots.txt` or serving 403/404 responses on pages or images creates a technical discovery barrier.
   - Non-guarantee: Submitting a feed or permitting `OAI-SearchBot` removes technical barriers to eligibility but never guarantees inclusion, display, or ranking order.
2. **Google Search Central — Merchant Listing Structured Data**
   - Sources: `https://developers.google.com/search/docs/appearance/structured-data/merchant-listing` and `https://developers.google.com/search/docs/appearance/structured-data/product-variants`.
   - Required properties for Merchant Listings: `Product` (`name`, `image`) with a direct `Offer` (not `AggregateOffer`) containing numeric `price`, ISO 4217 `priceCurrency`, and standard Schema.org `availability` (`https://schema.org/InStock`, `OutOfStock`, `PreOrder`, `BackOrder`, etc.) accessible in initial HTML.
   - Recommended / optional enhancements: `shippingDetails`, `hasMerchantReturnPolicy`, `ProductGroup` / `hasVariant` for multi-variant pages, `brand`, `sku`, and identifiers. Omitting optional properties generates Search Console warnings (`WARN`), not hard eligibility failures (`FAIL`).
   - Consistency requirement: Structured data price and availability must match the visible landing page and connected Merchant Center feed.
3. **Google Merchant Center — Product Data Specification**
   - Source: `https://support.google.com/merchants/answer/7052112`.
   - Universally required feed attributes: `id`, `title`, `description`, `link`, `image_link`, `availability`, `price` (amount + ISO 4217 currency).
   - Conditionally required: `brand` (for almost all new non-custom items), `gtin` (when a manufacturer-assigned GTIN exists), `mpn` (when no GTIN exists), or `identifier_exists: no` for custom/handmade items without manufacturer identifiers (never fabricate GTINs!).

## 2. Four Fictional Scenarios

1. **`consistent-ready`** — Northpine Outdoor Goods (Synthetic): Insulated Camp Mug 16oz — Forest Green (`https://northpine-goods.example/products/insulated-camp-mug-16oz-forest`, `$34.00 USD`, `in_stock`, fresh `1.5h` feed, SSR initial HTML, `OAI-SearchBot` & `Googlebot` allowed, HTTP `200`). Zero `FAIL` checks; AI discovery outcome remains `UNKNOWN` (unguaranteed).
2. **`price-stock-conflict`** — Harbor Coffee Roasters (Synthetic): Single-Origin Espresso Beans 2lb (`https://harbor-roasters.example/products/espresso-beans-2lb`). Canonical truth and visible page show `$42.00 USD` / `out_of_stock`, while JSON-LD shows stale `$38.00 USD` / `InStock` (and omits optional shipping/return properties → `WARN`, not `FAIL`), and the feed shows `$38.00 CAD` / `in_stock` at `96h` stale.
3. **`variant-crawler-broken`** — Foundry Craft Workshop (Synthetic): Hand-Forged Chef Knife — 8-Inch Walnut (`customHandmade: true` so missing GTIN is `NOT APPLICABLE` when `identifier_exists: no`). Has variant/parent canonical URL mismatch, insecure `http:` redirect link in feed, relative `/img/knife.png` image path, `168h` stale feed, simulated JS-only rendering (JSON-LD missing from initial HTML), and `OAI-SearchBot` blocked in `robots.txt`.
4. **`malformed-adversarial`** — Invalid JSON + embedded `<script>`/`<img onerror>` markup in pasted product data, proving distinct `jsonld-syntax-invalid` diagnosis, safe `textContent`-only rendering, input length capping (`25,000` chars), and `</script>` escaping in generated JSON-LD.

## 3. Reproducible 12-Case Synthetic Evaluation (`EVAL-SR01..SR12`)

Tests exact field comparison, URL normalization, freshness thresholds (`<= 24h` fresh, `> 24h && <= 72h` warn, `> 72h` fail), conditional GTIN non-failure on handmade goods, invalid JSON vs. missing fields, simulated crawler failures, XSS/script escaping, no-guarantee discovery status, and one explicit honest limitation (`EVAL-SR12`: semantically contradictory prose *"In stock now — ships in 6 to 8 weeks on special order"* while structured `availability: "in_stock"` agrees across all 4 sources, demonstrating why human spot checks remain essential).

## 4. Implementation-Effort & Cost-First Calculator Formulas

Let:
- $N$ = catalog size, $p$ = affected/broken item fraction (%), $m$ = cleanup minutes per affected item
- $w$ = staff hourly cost (\$/hr), $H_s$ = one-time setup hours
- $A$ = ongoing audits per year, $h_a$ = hours per audit, $C_t$ = monthly feed/sync software cost (\$/mo)
- $L$ = optional user-supplied monthly incremental gross margin (\$/mo; default **$0 — Unproven / cost-only planning**)

Formulas:
- $\text{affectedItems} = \text{round}(N \cdot p / 100)$
- $\text{cleanupHours} = (\text{affectedItems} \cdot m) / 60$
- $\text{cleanupCost} = \text{cleanupHours} \cdot w$
- $\text{setupCost} = H_s \cdot w$
- $\text{oneTimeTotalCost} = \text{cleanupCost} + \text{setupCost}$
- $\text{annualAuditHours} = A \cdot h_a$
- $\text{annualAuditCost} = \text{annualAuditHours} \cdot w$
- $\text{annualToolCost} = C_t \cdot 12$
- $\text{annualOngoingCost} = \text{annualAuditCost} + \text{annualToolCost}$
- $\text{firstYearTotalCost} = \text{oneTimeTotalCost} + \text{annualOngoingCost}$
- $\text{breakEvenMonthlyMarginRequired} = \text{firstYearTotalCost} / 12$
- If $L = 0$: `mode = "cost-only"`, `firstYearNetValue = null`, `paybackMonths = null`.
- If $L > 0$: `monthlyNetAfterOngoing = L - annualOngoingCost / 12`, `firstYearNetValue = 12 * L - firstYearTotalCost`, `paybackMonths = monthlyNetAfterOngoing > 0 ? (oneTimeTotalCost > 0 ? oneTimeTotalCost / monthlyNetAfterOngoing : 0) : null`.

### Documented Presets
- **`boutique-catalog`** (`N=250, p=35%, m=6, w=$45, H_s=14, A=12, h_a=2.5, C_t=$49, L=$0`): 88 affected items, `8.8` cleanup hrs, `$1,026.00` one-time, `$1,938.00` annual ongoing, `$2,964.00` Year 1 total cost, `$247.00/mo` break-even margin required (`cost-only` / `caution`).
- **`midsize-dirty-feed`** (`N=1200, p=55%, m=8, w=$50, H_s=24, A=24, h_a=3, C_t=$149, L=$0`): 660 affected items, `88.0` cleanup hrs, `$5,600.00` one-time, `$5,388.00` annual ongoing, `$10,988.00` Year 1 total cost, `$915.67/mo` break-even margin required (`cost-only` / `caution`).
- **`small-shop-negative-test`** (`N=60, p=40%, m=6, w=$45, H_s=12, A=12, h_a=2, C_t=$79, L=$120`): 24 affected items, `$648.00` one-time, `$2,028.00` annual ongoing, `$2,676.00` Year 1 total cost, `-$1,236.00` Year 1 net on user-supplied `$120/mo` lift, `paybackMonths = null` (`negative`).
