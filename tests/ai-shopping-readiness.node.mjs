import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import {
  MAX_INPUT_CHARS,
  FRESHNESS_THRESHOLDS,
  DOCUMENTED_SOURCES,
  SYNTHETIC_SCENARIOS,
  EFFORT_FIELD_ID_MAP,
  EFFORT_PRESETS,
  EVAL_FIXTURES,
  AVAILABILITY_SCHEMA_URLS,
  normalizeAvailability,
  normalizeUrl,
  parseSafeJsonLd,
  buildJsonLdView,
  auditProductReadiness,
  checkStatus,
  generateSanitizedJsonLd,
  generateSanitizedCsv,
  escapeJsonLdForScript,
  syncSourcesFromTruth,
  evaluateSyntheticFixtures,
  validateEffortInputs,
  calculateImplementationEffort,
  formatUsd,
  formatSignedUsd,
  formatHours,
  formatCount,
  initAiShoppingReadiness,
} from "../artifacts/ai-shopping-readiness/auditor.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const auditorPath = path.join(
  here,
  "..",
  "artifacts",
  "ai-shopping-readiness",
  "auditor.js",
);

function clonedScenario(key) {
  return JSON.parse(JSON.stringify(SYNTHETIC_SCENARIOS[key]));
}

function withScenario(key, overrides = {}) {
  const base = clonedScenario(key);
  return {
    ...base,
    ...overrides,
    truth: { ...base.truth, ...(overrides.truth ?? {}) },
    page: { ...base.page, ...(overrides.page ?? {}) },
    feed: { ...base.feed, ...(overrides.feed ?? {}) },
    crawler: { ...base.crawler, ...(overrides.crawler ?? {}) },
    jsonldRaw: overrides.jsonldRaw ?? base.jsonldRaw,
  };
}

function jsonldOf(state) {
  return JSON.parse(state.jsonldRaw);
}

test("documents four primary sources verified on 2026-11-28", () => {
  assert.equal(DOCUMENTED_SOURCES.length, 4);
  const urls = DOCUMENTED_SOURCES.map((source) => source.url);
  assert.deepEqual(urls, [
    "https://developers.openai.com/commerce/guides/submit-product-feeds",
    "https://chatgpt.com/merchants/",
    "https://developers.google.com/search/docs/appearance/structured-data/merchant-listing",
    "https://support.google.com/merchants/answer/7052112",
  ]);
  for (const source of DOCUMENTED_SOURCES) {
    assert.equal(source.verifiedOn, "2026-11-28");
    assert.ok(source.scope.length > 40);
  }
});

test("exposes the documented input and freshness limits", () => {
  assert.equal(MAX_INPUT_CHARS, 25000);
  assert.deepEqual(FRESHNESS_THRESHOLDS, { warnHours: 24, failHours: 72 });
});

test("ships four fictional .example scenarios with the documented products", () => {
  const keys = Object.keys(SYNTHETIC_SCENARIOS);
  assert.deepEqual(keys, [
    "consistent-ready",
    "price-stock-conflict",
    "variant-crawler-broken",
    "malformed-adversarial",
  ]);
  const mug = SYNTHETIC_SCENARIOS["consistent-ready"];
  assert.equal(mug.truth.sku, "SYN-SKU-MUG-16-GRN");
  assert.equal(mug.truth.gtin, "0012345678905");
  assert.equal(mug.truth.price, "34.00");
  assert.equal(mug.truth.currency, "USD");
  assert.equal(mug.truth.variantGroup, "SYN-GRP-MUG-16");
  assert.equal(mug.truth.variantLabel, "16oz / Forest Green");
  assert.equal(mug.truth.shipping, "Free standard US shipping (3-5 business days)");
  assert.equal(mug.truth.returns, "30-day unused returns");
  assert.equal(mug.feed.feedAgeHours, 1.5);
  assert.ok(mug.truth.url.includes(".example/"));

  const coffee = SYNTHETIC_SCENARIOS["price-stock-conflict"];
  assert.equal(coffee.truth.price, "42.00");
  assert.equal(coffee.truth.availability, "out_of_stock");
  assert.equal(coffee.feed.price, "38.00");
  assert.equal(coffee.feed.currency, "CAD");
  assert.equal(coffee.feed.feedAgeHours, 96);
  assert.equal(jsonldOf(coffee).offers.url, undefined);
  assert.equal(jsonldOf(coffee).offers.shippingDetails, undefined);
  assert.equal(jsonldOf(coffee).offers.hasMerchantReturnPolicy, undefined);

  const knife = SYNTHETIC_SCENARIOS["variant-crawler-broken"];
  assert.equal(knife.truth.customHandmade, true);
  assert.equal(knife.truth.gtin, "");
  assert.equal(knife.feed.url, "http://foundry-workshop.example/old-knife");
  assert.equal(knife.feed.imageUrl, "/img/knife.png");
  assert.equal(knife.feed.feedAgeHours, 168);
  assert.equal(knife.crawler.htmlMode, "js-only-client");
  assert.equal(knife.crawler.httpStatus, "301-mismatch");
  assert.equal(knife.crawler.robotsOpenAI, "blocked");
  assert.equal(knife.crawler.imageStatus, "404");

  const malformed = SYNTHETIC_SCENARIOS["malformed-adversarial"];
  assert.ok(malformed.jsonldRaw.includes("<script>window.__shopXss=1</script>"));
  assert.ok(malformed.truth.title.includes("onerror="));
  assert.ok(malformed.truth.description.includes("onerror="));
});

test("normalizes schema.org, short-form, and feed availability tokens", () => {
  assert.equal(normalizeAvailability("https://schema.org/InStock"), "in_stock");
  assert.equal(
    normalizeAvailability("http://schema.org/OutOfStock"),
    "out_of_stock",
  );
  assert.equal(normalizeAvailability("PreOrder"), "pre_order");
  assert.equal(normalizeAvailability("BackOrder"), "backorder");
  assert.equal(normalizeAvailability("in_stock"), "in_stock");
  assert.equal(normalizeAvailability("in stock"), "in_stock");
  assert.equal(normalizeAvailability("out_of_stock"), "out_of_stock");
  assert.equal(normalizeAvailability("preorder"), "pre_order");
  assert.equal(normalizeAvailability("pre_order"), "pre_order");
  assert.equal(normalizeAvailability("backorder"), "backorder");
  assert.equal(normalizeAvailability("LimitedAvailability"), "unknown");
  assert.equal(normalizeAvailability(""), "unknown");
  assert.equal(normalizeAvailability(undefined), "unknown");
  assert.deepEqual(Object.keys(AVAILABILITY_SCHEMA_URLS).sort(), [
    "backorder",
    "in_stock",
    "out_of_stock",
    "pre_order",
  ]);
});

test("normalizes URLs and rejects relative, javascript:, and http: variants", () => {
  const absolute = normalizeUrl("https://northpine-goods.example/products/mug");
  assert.equal(absolute.valid, true);
  assert.equal(absolute.isHttps, true);
  assert.equal(absolute.isAbsolute, true);
  assert.equal(
    absolute.normalized,
    "https://northpine-goods.example/products/mug",
  );

  const slashed = normalizeUrl("https://northpine-goods.example/products/mug/");
  assert.equal(slashed.normalized, absolute.normalized);

  const relative = normalizeUrl("/img/knife.png");
  assert.equal(relative.valid, false);
  assert.match(relative.reason, /relative/);

  const insecure = normalizeUrl("http://foundry-workshop.example/old-knife");
  assert.equal(insecure.valid, true);
  assert.equal(insecure.isHttps, false);
  assert.match(insecure.reason, /http:/);

  const scripted = normalizeUrl("javascript:window.__xss=1");
  assert.equal(scripted.valid, false);
  assert.match(scripted.reason, /unsupported scheme/);

  assert.equal(normalizeUrl("data:text/html,<script>1</script>").valid, false);
  assert.equal(normalizeUrl("").valid, false);
  assert.equal(normalizeUrl("   ").reason, "empty");
});

test("consistent scenario passes every required check with zero FAIL", () => {
  const result = auditProductReadiness(clonedScenario("consistent-ready"));
  assert.equal(result.failCount, 0);
  assert.equal(result.warnCount, 0);
  assert.equal(result.naCount, 0);
  assert.equal(result.requiredPass, 11);
  assert.equal(result.requiredTotal, 11);
  assert.equal(result.overallState, "clean");
  assert.equal(result.freshnessStatus, "Fresh");
  assert.equal(result.hasUnsafeAlert, false);
  for (const check of result.checks) {
    if (check.id === "ai-discovery-outcome") {
      assert.equal(check.status, "UNKNOWN");
    } else {
      assert.equal(check.status, "PASS", `${check.id} should PASS`);
    }
  }
  assert.equal(checkStatus(result, "variant-identity"), "PASS");
  assert.equal(checkStatus(result, "optional-shipping-returns"), "PASS");
  assert.equal(result.optionalPresent, 2);
  assert.equal(result.optionalTotal, 2);
});

test("AI discovery outcome is always UNKNOWN and unguaranteed", () => {
  const result = auditProductReadiness(clonedScenario("consistent-ready"));
  const outcome = result.checks.find(
    (check) => check.id === "ai-discovery-outcome",
  );
  assert.equal(outcome.status, "UNKNOWN");
  assert.equal(outcome.category, "outcome");
  assert.equal(
    outcome.evidence,
    "Verified technical consistency removes barriers to eligibility but does not guarantee ChatGPT or Google AI shopping appearance, placement, or ranking.",
  );
});

test("flags price mismatches across page, JSON-LD Offer, and feed", () => {
  const state = withScenario("consistent-ready", {
    page: { price: "39.00" },
    feed: { price: "38.00" },
  });
  const parsed = jsonldOf(state);
  parsed.offers.price = "37.00";
  state.jsonldRaw = JSON.stringify(parsed, null, 2);
  const result = auditProductReadiness(state);
  assert.equal(checkStatus(result, "price-consistency"), "FAIL");
  const check = result.checks.find((entry) => entry.id === "price-consistency");
  assert.match(check.evidence, /38\.00/);
  assert.match(check.evidence, /37\.00/);
  assert.ok(result.failCount >= 1);
});

test("flags ISO 4217 currency mismatches between USD and CAD", () => {
  const state = withScenario("consistent-ready", {
    feed: { currency: "CAD" },
  });
  const result = auditProductReadiness(state);
  assert.equal(checkStatus(result, "currency-consistency"), "FAIL");
  const check = result.checks.find(
    (entry) => entry.id === "currency-consistency",
  );
  assert.match(check.evidence, /CAD/);
  assert.match(check.evidence, /USD/);
});

test("flags availability conflicts between out_of_stock and InStock", () => {
  const state = withScenario("price-stock-conflict");
  const result = auditProductReadiness(state);
  assert.equal(checkStatus(result, "availability-consistency"), "FAIL");
  const check = result.checks.find(
    (entry) => entry.id === "availability-consistency",
  );
  assert.match(check.evidence, /out_of_stock/);
  assert.match(check.evidence, /in_stock/);
});

test("applies 24h / 72h freshness thresholds exactly", () => {
  const at24 = auditProductReadiness(
    withScenario("consistent-ready", { feed: { feedAgeHours: 24 } }),
  );
  assert.equal(checkStatus(at24, "feed-freshness"), "PASS");
  assert.equal(at24.freshnessStatus, "Fresh");

  const at48 = auditProductReadiness(
    withScenario("consistent-ready", { feed: { feedAgeHours: 48 } }),
  );
  assert.equal(checkStatus(at48, "feed-freshness"), "WARN");
  assert.equal(at48.freshnessStatus, "Stale (WARN)");

  const at96 = auditProductReadiness(
    withScenario("consistent-ready", { feed: { feedAgeHours: 96 } }),
  );
  assert.equal(checkStatus(at96, "feed-freshness"), "FAIL");
  assert.equal(at96.freshnessStatus, "Critically stale (FAIL)");

  const at72 = auditProductReadiness(
    withScenario("consistent-ready", { feed: { feedAgeHours: 72 } }),
  );
  assert.equal(checkStatus(at72, "feed-freshness"), "WARN");
});

test("treats optional shipping and return enhancements as WARN, never FAIL", () => {
  const state = clonedScenario("price-stock-conflict");
  const result = auditProductReadiness(state);
  const check = result.checks.find(
    (entry) => entry.id === "optional-shipping-returns",
  );
  assert.equal(check.status, "WARN");
  assert.equal(check.category, "optional");
  assert.match(
    check.evidence,
    /Optional enhancement — Google Search Console may show non-critical warnings, not hard disqualification/,
  );
  assert.equal(result.optionalPresent, 0);
  const optionalFails = result.checks.filter(
    (entry) => entry.category === "optional" && entry.status === "FAIL",
  );
  assert.deepEqual(optionalFails, []);
});

test("never fails a custom handmade item for a blank GTIN", () => {
  const handmade = auditProductReadiness(
    clonedScenario("variant-crawler-broken"),
  );
  assert.equal(checkStatus(handmade, "identifier-gtin-policy"), "NOT APPLICABLE");
  const handmadeCheck = handmade.checks.find(
    (entry) => entry.id === "identifier-gtin-policy",
  );
  assert.match(handmadeCheck.evidence, /identifier_exists: no/);
  assert.equal(
    handmade.checks.some(
      (entry) => entry.id === "identifier-gtin-policy" && entry.status === "FAIL",
    ),
    false,
  );

  const nonCustom = auditProductReadiness(
    withScenario("consistent-ready", { truth: { gtin: "" } }),
  );
  assert.equal(checkStatus(nonCustom, "identifier-gtin-policy"), "WARN");

  const invalidGtin = auditProductReadiness(
    withScenario("consistent-ready", { truth: { gtin: "12345" } }),
  );
  assert.equal(checkStatus(invalidGtin, "identifier-gtin-policy"), "WARN");
});

test("distinguishes invalid JSON syntax from valid JSON with missing fields", () => {
  const syntax = parseSafeJsonLd('{ "name": "Broken", "offers": { ');
  assert.equal(syntax.ok, false);
  assert.equal(syntax.errorType, "syntax-error");
  assert.match(syntax.errorMessage, /Invalid JSON syntax/);

  const validButEmpty = parseSafeJsonLd('{ "hello": "world" }');
  assert.equal(validButEmpty.ok, true);
  assert.equal(validButEmpty.errorType, null);
  assert.equal(validButEmpty.product, null);
  assert.equal(validButEmpty.offer.type, "missing");

  const empty = parseSafeJsonLd("   ");
  assert.equal(empty.errorType, "empty");

  const notObject = parseSafeJsonLd('"just a string"');
  assert.equal(notObject.errorType, "not-object");

  const syntaxAudit = auditProductReadiness(
    withScenario("malformed-adversarial"),
  );
  assert.equal(checkStatus(syntaxAudit, "jsonld-syntax"), "FAIL");
  assert.equal(syntaxAudit.jsonldParse.errorType, "syntax-error");
  assert.equal(syntaxAudit.hasUnsafeAlert, true);

  const missingFieldsAudit = auditProductReadiness(
    withScenario("consistent-ready", { jsonldRaw: '{ "hello": "world" }' }),
  );
  assert.equal(checkStatus(missingFieldsAudit, "jsonld-syntax"), "WARN");
  assert.equal(missingFieldsAudit.jsonldParse.errorType, null);
});

test("enforces MAX_INPUT_CHARS before parsing pasted JSON-LD", () => {
  const oversized = `{ "name": "${"x".repeat(MAX_INPUT_CHARS)}" }`;
  const parsed = parseSafeJsonLd(oversized);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.errorType, "too-large");

  const state = withScenario("consistent-ready", { jsonldRaw: oversized });
  const result = auditProductReadiness(state);
  assert.equal(result.inputTooLarge, true);
  assert.equal(result.hasUnsafeAlert, true);
  assert.equal(checkStatus(result, "jsonld-syntax"), "FAIL");
  assert.match(result.jsonldParse.errorMessage, /25000/);
});

test("fails simulated crawler checks for JS-only rendering and blocked bots", () => {
  const jsOnly = auditProductReadiness(
    withScenario("consistent-ready", {
      crawler: { htmlMode: "js-only-client", robotsOpenAI: "blocked" },
    }),
  );
  assert.equal(checkStatus(jsOnly, "crawler-initial-html"), "FAIL");
  assert.equal(checkStatus(jsOnly, "crawler-http-robots"), "FAIL");

  const redirect = auditProductReadiness(
    withScenario("variant-crawler-broken"),
  );
  assert.equal(checkStatus(redirect, "crawler-http-robots"), "FAIL");
  assert.equal(checkStatus(redirect, "crawler-initial-html"), "FAIL");
  assert.equal(checkStatus(redirect, "image-url-reachability"), "FAIL");
});

test("respects targetPlatform when evaluating robots and HTTP access", () => {
  const openAiOnly = auditProductReadiness(
    withScenario("variant-crawler-broken", {
      targetPlatform: "openai",
      crawler: { httpStatus: "200" },
    }),
  );
  const openAiCheck = openAiOnly.checks.find(
    (entry) => entry.id === "crawler-http-robots",
  );
  assert.equal(openAiCheck.status, "FAIL");
  assert.match(openAiCheck.evidence, /OAI-SearchBot/);
  assert.equal(openAiCheck.evidence.includes("Googlebot"), false);

  const googleOnly = auditProductReadiness(
    withScenario("variant-crawler-broken", {
      targetPlatform: "google",
      crawler: { httpStatus: "200" },
    }),
  );
  const googleCheck = googleOnly.checks.find(
    (entry) => entry.id === "crawler-http-robots",
  );
  assert.equal(googleCheck.status, "PASS");
  assert.match(googleCheck.evidence, /Googlebot/);
  assert.equal(googleCheck.evidence.includes("OAI-SearchBot"), false);

  const blockedGoogle = auditProductReadiness(
    withScenario("consistent-ready", {
      targetPlatform: "google",
      crawler: { robotsGoogle: "blocked" },
    }),
  );
  assert.equal(checkStatus(blockedGoogle, "crawler-http-robots"), "FAIL");
});

test("flags insecure, relative, and parent-vs-variant URLs", () => {
  const broken = auditProductReadiness(
    clonedScenario("variant-crawler-broken"),
  );
  const urlCheck = broken.checks.find(
    (entry) => entry.id === "url-canonical-consistency",
  );
  assert.equal(urlCheck.status, "FAIL");
  assert.match(urlCheck.evidence, /parent product page/);
  assert.match(urlCheck.evidence, /insecure http:/);

  const parentOnly = auditProductReadiness(
    withScenario("consistent-ready", {
      page: {
        canonicalUrl:
          "https://northpine-goods.example/products/insulated-camp-mug-16oz",
      },
    }),
  );
  assert.equal(checkStatus(parentOnly, "url-canonical-consistency"), "FAIL");

  const relative = auditProductReadiness(
    withScenario("consistent-ready", {
      jsonldRaw: JSON.stringify(
        {
          "@type": "Product",
          name: "Mug",
          image: "/img/x.png",
          offers: {
            "@type": "Offer",
            url: "/products/mug",
            price: "34.00",
            priceCurrency: "USD",
            availability: "https://schema.org/InStock",
          },
        },
        null,
        2,
      ),
    }),
  );
  assert.equal(checkStatus(relative, "image-url-reachability"), "FAIL");
  assert.equal(checkStatus(relative, "url-canonical-consistency"), "FAIL");
});

test("parses @graph, ProductGroup hasVariant, and AggregateOffer shapes", () => {
  const graph = parseSafeJsonLd(
    JSON.stringify({
      "@context": "https://schema.org",
      "@graph": [
        { "@type": "WebPage", name: "Product page" },
        {
          "@type": "Product",
          name: "Graph Mug",
          offers: {
            "@type": "Offer",
            price: "34.00",
            priceCurrency: "USD",
            availability: "https://schema.org/InStock",
          },
        },
      ],
    }),
  );
  assert.equal(graph.ok, true);
  assert.equal(buildJsonLdView(graph).name, "Graph Mug");
  assert.equal(buildJsonLdView(graph).price, "34.00");

  const group = parseSafeJsonLd(
    JSON.stringify({
      "@type": "ProductGroup",
      productGroupID: "GRP-1",
      hasVariant: [
        {
          "@type": "Product",
          name: "Variant A",
          offers: {
            "@type": "Offer",
            price: "12.00",
            priceCurrency: "USD",
            availability: "https://schema.org/InStock",
          },
        },
      ],
    }),
  );
  assert.equal(group.viaVariant, true);
  const groupView = buildJsonLdView(group);
  assert.equal(groupView.name, "Variant A");
  assert.equal(groupView.productGroupId, "GRP-1");

  const aggregate = parseSafeJsonLd(
    JSON.stringify({
      "@type": "Product",
      name: "Aggregate Product",
      offers: {
        "@type": "AggregateOffer",
        lowPrice: "10.00",
        priceCurrency: "USD",
        availability: "https://schema.org/InStock",
      },
    }),
  );
  assert.equal(aggregate.offer.type, "AggregateOffer");
  assert.equal(aggregate.offer.price, "10.00");

  const aggregateAudit = auditProductReadiness(
    withScenario("consistent-ready", {
      jsonldRaw: JSON.stringify({
        "@type": "Product",
        name: "Aggregate Product",
        image: "https://northpine-goods.example/images/x.jpg",
        offers: {
          "@type": "AggregateOffer",
          lowPrice: "34.00",
          priceCurrency: "USD",
          availability: "https://schema.org/InStock",
        },
      }),
    }),
  );
  assert.equal(checkStatus(aggregateAudit, "jsonld-syntax"), "FAIL");
  assert.match(
    aggregateAudit.checks.find((entry) => entry.id === "jsonld-syntax").evidence,
    /AggregateOffer/,
  );
});

test("generates safe JSON-LD without invented ratings, reviews, or GTINs", () => {
  const truth = clonedScenario("consistent-ready").truth;
  const output = generateSanitizedJsonLd(truth, { targetCountry: "US" });
  const parsed = JSON.parse(output);
  assert.equal(parsed["@type"], "Product");
  assert.equal(parsed.offers["@type"], "Offer");
  assert.equal(parsed.offers.price, "34.00");
  assert.equal(parsed.offers.priceCurrency, "USD");
  assert.equal(parsed.offers.availability, "https://schema.org/InStock");
  assert.equal(parsed.gtin13, "0012345678905");
  assert.equal("aggregateRating" in parsed, false);
  assert.equal("review" in parsed, false);
  assert.equal("ratingValue" in parsed, false);
  assert.equal(parsed.offers.shippingDetails.description, truth.shipping);
  assert.equal(
    parsed.offers.hasMerchantReturnPolicy.description,
    truth.returns,
  );

  const handmade = generateSanitizedJsonLd(
    clonedScenario("variant-crawler-broken").truth,
    { targetCountry: "US" },
  );
  const handmadeParsed = JSON.parse(handmade);
  for (const key of ["gtin8", "gtin12", "gtin13", "gtin14", "gtin"]) {
    assert.equal(key in handmadeParsed, false);
  }
  assert.equal("shippingDetails" in handmadeParsed.offers, true);

  const bare = generateSanitizedJsonLd(
    { title: "Plain mug", price: "12.00", currency: "USD" },
    { targetCountry: "GB" },
  );
  const bareParsed = JSON.parse(bare);
  assert.equal("shippingDetails" in bareParsed.offers, false);
  assert.equal("hasMerchantReturnPolicy" in bareParsed.offers, false);
  assert.equal("aggregateRating" in bareParsed, false);
});

test("escapes </script and <!-- so the example cannot break out of a script tag", () => {
  const truth = EVAL_FIXTURES.find(
    (fixture) => fixture.id === "EVAL-SR11",
  ).state.truth;
  const output = generateSanitizedJsonLd(truth, { targetCountry: "US" });
  assert.equal(output.includes("</script"), false);
  assert.equal(output.includes("<\\/script"), true);
  assert.equal(/<\/script/i.test(output), false);

  const comment = escapeJsonLdForScript('{"note":"<!-- comment -->"}');
  assert.equal(comment.includes("<\\!--"), true);
  assert.equal(comment.includes("<!--"), false);
});

test("quotes CSV per RFC 4180 and neutralizes formula injection", () => {
  const truth = clonedScenario("consistent-ready").truth;
  const csv = generateSanitizedCsv(truth, { targetCountry: "US" });
  const lines = csv.split("\n");
  assert.equal(lines.length, 2);
  assert.equal(
    lines[0],
    "item_id,title,brand,seller_name,price,availability,url,image_url,gtin,identifier_exists,target_countries,store_country",
  );
  const cells = lines[1].split(",");
  assert.equal(cells[0], "SYN-SKU-MUG-16-GRN");
  assert.equal(lines[1].includes("Insulated Camp Mug 16oz — Forest Green"), true);
  assert.equal(cells[4].includes("34.00 USD"), true);
  assert.equal(cells[8], "0012345678905");
  assert.equal(cells[9], "yes");
  assert.equal(cells[10], "US");
  assert.equal(cells[11], "US");

  const handmadeCsv = generateSanitizedCsv(
    clonedScenario("variant-crawler-broken").truth,
    { targetCountry: "CA" },
  );
  assert.equal(handmadeCsv.split("\n")[1].includes(",no,CA,CA"), true);

  const injected = generateSanitizedCsv(
    {
      ...truth,
      title: "=CMD(1)",
      description: "plain",
      brand: "+Sum",
      sellerName: "-Minus",
    },
    { targetCountry: "US" },
  );
  const row = injected.split("\n")[1];
  assert.equal(row.includes("'=CMD(1)"), true);
  assert.equal(row.includes("'+Sum"), true);
  assert.equal(row.includes("'-Minus"), true);

  const quoted = generateSanitizedCsv(
    { ...truth, title: 'Mug, "deluxe"' },
    { targetCountry: "US" },
  );
  assert.equal(quoted.includes('"Mug, ""deluxe"""'), true);

  const multiline = generateSanitizedCsv(
    { ...truth, title: "Mug\n16oz" },
    { targetCountry: "US" },
  );
  assert.equal(multiline.split("\n").length, 2);
});

test("syncs page, JSON-LD, and feed from canonical truth", () => {
  const scenario = clonedScenario("price-stock-conflict");
  const { nextState, changedFields } = syncSourcesFromTruth(scenario);
  const result = auditProductReadiness(nextState);
  assert.equal(checkStatus(result, "price-consistency"), "PASS");
  assert.equal(checkStatus(result, "currency-consistency"), "PASS");
  assert.equal(checkStatus(result, "availability-consistency"), "PASS");
  assert.equal(checkStatus(result, "url-canonical-consistency"), "PASS");
  assert.equal(checkStatus(result, "feed-freshness"), "PASS");
  assert.equal(nextState.feed.feedAgeHours, 0.5);
  assert.equal(nextState.page.price, "42.00");
  assert.equal(nextState.feed.currency, "USD");
  assert.ok(changedFields.length >= 5);
  const fields = changedFields.map((entry) => `${entry.layer}.${entry.field}`);
  assert.ok(fields.includes("Merchant feed.price"));
  assert.ok(fields.includes("JSON-LD.offers.price"));
  assert.ok(fields.includes("Merchant feed.feedAgeHours"));
  for (const entry of changedFields) {
    assert.equal(typeof entry.from, "string");
    assert.equal(typeof entry.to, "string");
  }
  assert.equal(JSON.parse(nextState.jsonldRaw).offers.price, "42.00");
});

test("sync keeps simulated crawler barriers visible until fixed at the source", () => {
  const scenario = clonedScenario("variant-crawler-broken");
  const { nextState, crawlerSnapshotPreserved } =
    syncSourcesFromTruth(scenario);
  assert.equal(crawlerSnapshotPreserved, true);
  assert.deepEqual(nextState.crawler, scenario.crawler);
  const result = auditProductReadiness(nextState);
  assert.equal(checkStatus(result, "url-canonical-consistency"), "PASS");
  assert.equal(checkStatus(result, "crawler-initial-html"), "FAIL");
  assert.equal(checkStatus(result, "crawler-http-robots"), "FAIL");
  assert.equal(checkStatus(result, "image-url-reachability"), "FAIL");
  assert.equal(checkStatus(result, "identifier-gtin-policy"), "NOT APPLICABLE");
});

test("reproduces the 12-case synthetic evaluation with one honest limitation", () => {
  const evaluation = evaluateSyntheticFixtures();
  assert.equal(evaluation.total, 12);
  assert.equal(evaluation.exactPasses, 11);
  assert.equal(evaluation.observableLimitations, 1);
  assert.equal(evaluation.noFalseOptionalFailCount, 12);
  assert.equal(evaluation.adversarialSafeCount, 12);
  assert.equal(evaluation.rows.length, 12);
  assert.deepEqual(
    evaluation.rows.map((row) => row.id),
    [
      "EVAL-SR01",
      "EVAL-SR02",
      "EVAL-SR03",
      "EVAL-SR04",
      "EVAL-SR05",
      "EVAL-SR06",
      "EVAL-SR07",
      "EVAL-SR08",
      "EVAL-SR09",
      "EVAL-SR10",
      "EVAL-SR11",
      "EVAL-SR12",
    ],
  );
  const limited = evaluation.rows.find((row) => row.id === "EVAL-SR12");
  assert.equal(limited.observableLimitation, true);
  assert.equal(limited.outcome, "limitation");
  const sr01 = evaluation.rows.find((row) => row.id === "EVAL-SR01");
  assert.equal(sr01.outcome, "pass");
  assert.match(sr01.ruleOutput, /0 FAIL/);
  assert.match(sr01.ruleOutput, /UNKNOWN/);
  assert.equal(EVAL_FIXTURES.length, 12);
  assert.ok(
    evaluation.failureNotes.some((note) => note.includes("EVAL-SR12")),
  );
});

test("EVAL-SR06 proves no false FAIL and EVAL-SR08 proves syntax isolation", () => {
  const handmade = EVAL_FIXTURES.find((fixture) => fixture.id === "EVAL-SR06");
  const handmadeResult = auditProductReadiness(handmade.state);
  assert.equal(checkStatus(handmadeResult, "identifier-gtin-policy"), "NOT APPLICABLE");
  assert.equal(handmadeResult.failCount, 0);
  assert.equal(handmadeResult.overallState, "clean");

  const syntax = EVAL_FIXTURES.find((fixture) => fixture.id === "EVAL-SR08");
  const syntaxResult = auditProductReadiness(syntax.state);
  assert.equal(checkStatus(syntaxResult, "jsonld-syntax"), "FAIL");
  assert.equal(syntaxResult.jsonldParse.errorType, "syntax-error");

  const conflicting = EVAL_FIXTURES.find(
    (fixture) => fixture.id === "EVAL-SR12",
  );
  const conflictingResult = auditProductReadiness(conflicting.state);
  assert.equal(checkStatus(conflictingResult, "availability-consistency"), "PASS");
  assert.equal(conflictingResult.failCount, 0);
  assert.equal(conflictingResult.warnCount, 0);
});

test("maps every effort field to its documented DOM id", () => {
  assert.deepEqual(EFFORT_FIELD_ID_MAP, {
    catalogSize: "eff-catalog-size",
    brokenFractionPct: "eff-broken-pct",
    fixMinutesPerItem: "eff-fix-min",
    staffHourlyRate: "eff-hourly-rate",
    setupHours: "eff-setup-hours",
    auditsPerYear: "eff-audits-year",
    hoursPerAudit: "eff-audit-hours",
    monthlyFeedToolCost: "eff-tool-cost",
    optionalMonthlyLiftUsd: "eff-optional-lift",
  });
  assert.deepEqual(Object.keys(EFFORT_PRESETS).sort(), [
    "boutique-catalog",
    "midsize-dirty-feed",
    "small-shop-negative-test",
  ]);
});

test("calculates the boutique catalog preset as cost-only caution", () => {
  const result = calculateImplementationEffort(EFFORT_PRESETS["boutique-catalog"]);
  assert.equal(result.valid, true);
  assert.equal(result.mode, "cost-only");
  assert.equal(result.affectedItems, 88);
  assert.equal(result.cleanupHours, 8.8);
  assert.equal(result.cleanupCost, 396);
  assert.equal(result.setupCost, 630);
  assert.equal(result.oneTimeTotalCost, 1026);
  assert.equal(result.annualAuditHours, 30);
  assert.equal(result.annualAuditCost, 1350);
  assert.equal(result.annualToolCost, 588);
  assert.equal(result.annualOngoingCost, 1938);
  assert.equal(result.firstYearTotalCost, 2964);
  assert.equal(result.breakEvenMonthlyMarginRequired, 247);
  assert.equal(result.firstYearNetValue, null);
  assert.equal(result.paybackMonths, null);
  assert.equal(result.verdict.state, "caution");
  assert.equal(formatUsd(result.firstYearTotalCost), "$2,964.00");
});

test("calculates the mid-size dirty feed preset at $10,988.00", () => {
  const result = calculateImplementationEffort(
    EFFORT_PRESETS["midsize-dirty-feed"],
  );
  assert.equal(result.affectedItems, 660);
  assert.equal(result.cleanupHours, 88);
  assert.equal(result.oneTimeTotalCost, 5600);
  assert.equal(result.annualOngoingCost, 5388);
  assert.equal(result.firstYearTotalCost, 10988);
  assert.equal(result.breakEvenMonthlyMarginRequired, 915.67);
  assert.equal(result.mode, "cost-only");
  assert.equal(result.firstYearNetValue, null);
  assert.equal(formatUsd(result.firstYearTotalCost), "$10,988.00");
  assert.equal(formatUsd(result.breakEvenMonthlyMarginRequired), "$915.67");
});

test("calculates the small-shop negative preset at -$1,236.00", () => {
  const result = calculateImplementationEffort(
    EFFORT_PRESETS["small-shop-negative-test"],
  );
  assert.equal(result.affectedItems, 24);
  assert.equal(result.oneTimeTotalCost, 648);
  assert.equal(result.annualOngoingCost, 2028);
  assert.equal(result.firstYearTotalCost, 2676);
  assert.equal(result.mode, "user-assumption");
  assert.equal(result.firstYearNetValue, -1236);
  assert.equal(result.paybackMonths, null);
  assert.equal(result.verdict.state, "negative");
  assert.equal(formatSignedUsd(result.firstYearNetValue), "-$1,236.00");
});

test("rejects invalid effort inputs with per-field messages", () => {
  const invalid = validateEffortInputs({
    catalogSize: 0,
    brokenFractionPct: "abc",
    fixMinutesPerItem: 0,
    staffHourlyRate: 5,
    setupHours: -1,
    auditsPerYear: 999,
    hoursPerAudit: 41,
    monthlyFeedToolCost: 6000,
    optionalMonthlyLiftUsd: -10,
  });
  assert.equal(invalid.valid, false);
  assert.deepEqual(Object.keys(invalid.errors).sort(), [
    "auditsPerYear",
    "brokenFractionPct",
    "catalogSize",
    "fixMinutesPerItem",
    "hoursPerAudit",
    "monthlyFeedToolCost",
    "optionalMonthlyLiftUsd",
    "setupHours",
    "staffHourlyRate",
  ]);
  assert.match(invalid.errors.catalogSize, /between 1 and 100000/);
  assert.match(invalid.errors.brokenFractionPct, /must be a number/);

  const stringy = validateEffortInputs({
    catalogSize: " 250 ",
    brokenFractionPct: "35",
    fixMinutesPerItem: "6",
    staffHourlyRate: "45",
    setupHours: "14",
    auditsPerYear: "12",
    hoursPerAudit: "2.5",
    monthlyFeedToolCost: "49",
    optionalMonthlyLiftUsd: "0",
  });
  assert.equal(stringy.valid, true);
  assert.equal(stringy.values.catalogSize, 250);
  assert.equal(stringy.values.hoursPerAudit, 2.5);
  assert.deepEqual(stringy.errors, {});
});

test("computes a positive verdict when the user assumes a large enough lift", () => {
  const result = calculateImplementationEffort({
    ...EFFORT_PRESETS["boutique-catalog"],
    optionalMonthlyLiftUsd: 500,
  });
  assert.equal(result.mode, "user-assumption");
  assert.equal(result.monthlyNetAfterOngoing, 338.5);
  assert.equal(result.firstYearNetValue, 3036);
  assert.equal(result.paybackMonths, 3.03);
  assert.equal(result.verdict.state, "positive");
});

test("formats USD, signed USD, hours, and counts consistently", () => {
  assert.equal(formatUsd(2964), "$2,964.00");
  assert.equal(formatUsd(915.666), "$915.67");
  assert.equal(formatUsd(null), "—");
  assert.equal(formatSignedUsd(3036), "+$3,036.00");
  assert.equal(formatSignedUsd(-1236), "-$1,236.00");
  assert.equal(formatSignedUsd(0), "$0.00");
  assert.equal(formatHours(8.8), "8.8 hrs");
  assert.equal(formatHours(Number.NaN), "—");
  assert.equal(formatCount(1200), "1,200");
  assert.equal(formatCount(87.5), "88");
});

test("returns a complete check contract with allowed statuses", () => {
  const result = auditProductReadiness(clonedScenario("consistent-ready"));
  const allowedStatuses = ["PASS", "FAIL", "WARN", "UNKNOWN", "NOT APPLICABLE"];
  const allowedCategories = [
    "required",
    "consistency",
    "crawler",
    "optional",
    "freshness",
    "outcome",
  ];
  assert.equal(result.checks.length, 15);
  for (const check of result.checks) {
    assert.equal(typeof check.id, "string");
    assert.equal(typeof check.label, "string");
    assert.ok(allowedCategories.includes(check.category));
    assert.ok(allowedStatuses.includes(check.status));
    assert.ok(check.platformBasis.length > 10);
    assert.ok(check.evidence.length > 10);
    assert.ok(check.fix.length > 10);
  }
});

test("keeps the module inert under Node with no document", () => {
  assert.equal(typeof document, "undefined");
  assert.equal(initAiShoppingReadiness(undefined), null);
  assert.equal(initAiShoppingReadiness(undefined), null);
});

test("contains zero network, storage, DOM-injection, or eval primitives", () => {
  const source = readFileSync(auditorPath, "utf8");
  const forbidden = [
    "fetch(",
    "XMLHttpRequest",
    "sendBeacon",
    "document.cookie",
    "localStorage",
    "sessionStorage",
    "navigator.credentials",
    "innerHTML",
    "outerHTML",
    "insertAdjacentHTML",
    "eval(",
    "mailto:",
  ];
  for (const needle of forbidden) {
    assert.equal(
      source.includes(needle),
      false,
      `auditor.js must not contain ${needle}`,
    );
  }
  assert.equal(/(^|[^A-Za-z])Function\s*\(/.test(source), false);
  assert.ok(source.includes("textContent"));
  assert.ok(source.includes("createElement"));
});

test("labels syntax failures with the jsonld-syntax-invalid evidence prefix", () => {
  const result = auditProductReadiness(clonedScenario("malformed-adversarial"));
  const check = result.checks.find((entry) => entry.id === "jsonld-syntax");
  assert.match(check.evidence, /jsonld-syntax-invalid \(syntax-error\)/);
  assert.match(check.evidence, /Invalid JSON syntax/);
  assert.match(
    result.jsonldParse.errorMessage,
    /Expected double-quoted property name/,
  );
  assert.equal(result.overallState, "blocked");
  assert.equal(result.hasUnsafeMarkup, true);
  assert.deepEqual(result.unsafePatterns, ["<script", "onerror="]);
});

test("never fails an optional enhancement across the four shipped scenarios", () => {
  for (const key of Object.keys(SYNTHETIC_SCENARIOS)) {
    const result = auditProductReadiness(clonedScenario(key));
    const optionalFails = result.checks.filter(
      (entry) => entry.category === "optional" && entry.status === "FAIL",
    );
    assert.deepEqual(
      optionalFails.map((entry) => entry.id),
      [],
      `${key} must not FAIL optional checks`,
    );
    if (key === "variant-crawler-broken") {
      assert.equal(
        checkStatus(result, "identifier-gtin-policy"),
        "NOT APPLICABLE",
      );
    }
  }
});
