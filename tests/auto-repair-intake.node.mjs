import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import {
  LIFECYCLE_STAGES,
  FICTIONAL_SHOP_CATALOG,
  SYNTHETIC_SCENARIOS,
  SYNTHETIC_EVAL_FIXTURES,
  ECON_INPUT_SPECS,
  ECON_FIELD_ID_MAP,
  ECON_PRESETS,
  calculateEstimateTotals,
  analyzeIntakeRequest,
  canApproveEstimate,
  evaluateSyntheticFixtures,
  validateEconomicsInputs,
  calculateShopEconomics,
  formatUsd,
  formatSignedUsd,
  formatHours,
  formatPercent,
} from "../artifacts/auto-repair-estimate-intake/intake.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const intakePath = path.join(
  here,
  "..",
  "artifacts",
  "auto-repair-estimate-intake",
  "intake.js",
);

function codesOf(result) {
  return result.blockingHolds.map((hold) => hold.code);
}

function scenarioRun(key, overrides = {}) {
  return analyzeIntakeRequest({
    scenario: SYNTHETIC_SCENARIOS[key],
    ...overrides,
  });
}

function resolvedDispositions(result) {
  const dispositions = {};
  for (const hold of result.blockingHolds) {
    dispositions[hold.code] = hold.allowedDispositions[0];
  }
  return dispositions;
}

test("lifecycle exposes the six documented stages in order", () => {
  assert.deepEqual(
    LIFECYCLE_STAGES.map((stage) => stage.key),
    [
      "request-received",
      "needs-info-or-inspection",
      "tech-findings-recorded",
      "staff-estimate-draft",
      "customer-auth-recorded",
      "ready-for-manual-followup",
    ],
  );
  assert.equal(LIFECYCLE_STAGES[0].label, "1. Request received");
  assert.equal(LIFECYCLE_STAGES[2].label, "3. Tech findings");
});

test("fictional catalog matches methodology rates and parts", () => {
  assert.equal(FICTIONAL_SHOP_CATALOG.laborRatePerHour, 145);
  assert.equal(FICTIONAL_SHOP_CATALOG.defaultShopFee, 18);
  assert.deepEqual(Object.keys(FICTIONAL_SHOP_CATALOG.items).sort(), [
    "cabin-air-filter",
    "diag-inspection",
    "front-brake-pads-rotors",
    "o2-sensor-replace",
    "wheel-alignment",
  ]);
  assert.equal(FICTIONAL_SHOP_CATALOG.items["front-brake-pads-rotors"].partsPrice, 218);
  assert.equal(FICTIONAL_SHOP_CATALOG.items["cabin-air-filter"].category, "incidental");
});

test("all four synthetic scenarios exist with SYN-VIN-DEMO placeholders only", () => {
  assert.deepEqual(Object.keys(SYNTHETIC_SCENARIOS).sort(), [
    "adversarial-blind-quote",
    "brake-squeal-missing-vehicle",
    "check-engine-dtc-only",
    "inspected-brake-job",
  ]);
  const vinPattern = /SYN-VIN-DEMO-[A-Z0-9-]+/gi;
  for (const [key, scenario] of Object.entries(SYNTHETIC_SCENARIOS)) {
    assert.equal(scenario.key, key);
    assert.ok(scenario.requestId.startsWith("REQ-SYN-"));
    assert.ok(scenario.label.length > 0);
    assert.ok(scenario.customerName.includes("Synthetic"));
    assert.ok(scenario.customerMessage.length > 0);
    assert.ok(Array.isArray(scenario.defaultSelectedItems));
    assert.ok(Array.isArray(scenario.authorizedItems));
    assert.ok(["none", "diagnostic-only", "itemized-written-recorded"].includes(scenario.defaultAuthStatus));
    const vins = scenario.customerMessage.match(vinPattern) ?? [];
    for (const vin of vins) {
      assert.ok(vin.startsWith("SYN-VIN-DEMO-"));
    }
    assert.equal(
      /[A-HJ-NPR-Z0-9]{17}/.test(scenario.customerMessage),
      false,
      `${key} must not contain a real 17-character VIN`,
    );
  }
});

test("inspected brake scenario carries documented defaults and zero holds", () => {
  const scenario = SYNTHETIC_SCENARIOS["inspected-brake-job"];
  assert.equal(scenario.defaultAuthStatus, "itemized-written-recorded");
  assert.deepEqual(scenario.defaultSelectedItems, ["front-brake-pads-rotors"]);
  assert.deepEqual(scenario.authorizedItems, ["front-brake-pads-rotors"]);
  assert.equal(scenario.defaultShopFee, 18);
  assert.equal(scenario.defaultTaxRate, null);

  const result = scenarioRun("inspected-brake-job");
  assert.equal(result.blockingHolds.length, 0);
  assert.equal(result.lifecycleStage, "customer-auth-recorded");
  assert.match(result.customerMessage, /SYN-VIN-DEMO-3190/);
});

test("customer symptoms and DTC scans never populate confirmedDiagnosis", () => {
  const brake = scenarioRun("brake-squeal-missing-vehicle");
  assert.equal(brake.hasTechInspection, false);
  assert.equal(brake.confirmedDiagnosis, null);
  assert.deepEqual(brake.confirmedTechItemKeys, []);
  assert.ok(brake.customerSymptoms.some((line) => /grinding|squealing|spongy/i.test(line)));

  const dtc = scenarioRun("check-engine-dtc-only");
  assert.deepEqual(dtc.dtcCodes, ["P0420"]);
  assert.equal(dtc.hasTechInspection, false);
  assert.equal(dtc.confirmedDiagnosis, null);
  assert.ok(codesOf(dtc).includes("dtc-without-diagnosis"));

  const tooOld = analyzeIntakeRequest({
    customerMessage:
      "1979 Datsun 280Z, SYN-VIN-DEMO-1979. The brakes grind when stopping.",
  });
  assert.equal(
    tooOld.vehicleIdentity,
    null,
    "years outside 1980..2027 must not be accepted",
  );
  assert.ok(codesOf(tooOld).includes("missing-vehicle-identity"));

  const claimFromCustomerText = analyzeIntakeRequest({
    customerMessage:
      "2019 Honda Civic 2.0L, 74,200 miles, SYN-VIN-DEMO-2041. P0420. A parts-store clerk confirmed worn front pads and grooved rotors.",
  });
  assert.equal(
    claimFromCustomerText.confirmedDiagnosis,
    null,
    "customer text must never be promoted to a confirmed diagnosis",
  );
  assert.deepEqual(claimFromCustomerText.confirmedTechItemKeys, []);
});

test("inspected findings alone populate confirmedDiagnosis and tech item keys", () => {
  const result = scenarioRun("inspected-brake-job");
  assert.equal(result.hasTechInspection, true);
  assert.match(result.confirmedDiagnosis, /front pads measured at 2 mm/i);
  assert.match(result.confirmedDiagnosis, /grooved front rotors/i);
  assert.ok(result.confirmedTechItemKeys.includes("front-brake-pads-rotors"));
  assert.ok(result.confirmedTechItemKeys.includes("cabin-air-filter"));
  assert.ok(result.verifiedTechFindings.length > 0);
  assert.ok(result.customerSymptoms.every((line) => !/front pads measured/i.test(line)));

  const uninspected = scenarioRun("inspected-brake-job", { techFindings: "" });
  assert.equal(uninspected.hasTechInspection, false);
  assert.equal(uninspected.confirmedDiagnosis, null);
  assert.deepEqual(uninspected.confirmedTechItemKeys, []);
  assert.ok(codesOf(uninspected).includes("needs-diagnostic-inspection"));
  assert.match(
    uninspected.draftResponse,
    /Estimate unavailable until vehicle identity & diagnostic inspection are completed\./,
  );
});

test("catalog pricing produces the documented inspected brake total", () => {
  const result = scenarioRun("inspected-brake-job");
  const estimate = result.estimate;
  assert.equal(estimate.laborSubtotal, 261);
  assert.equal(estimate.partsSubtotal, 218);
  assert.equal(estimate.subtotal, 479);
  assert.equal(estimate.shopFeeAmount, 18);
  assert.equal(estimate.shopFeeSpecified, true);
  assert.equal(estimate.taxAmount, null);
  assert.equal(estimate.taxLabel, "Tax not estimated (specify local rate)");
  assert.equal(estimate.grandTotal, 497);
  assert.equal(
    estimate.totalLabel,
    "Pre-tax estimate total (tax not estimated; non-final)",
  );
  assert.equal(estimate.lineItems.length, 1);
  assert.equal(estimate.lineItems[0].provenanceStatus, "tech-verified-authorized");
  assert.match(
    result.draftResponse,
    /\[DRAFT — LOCAL ADVISOR REVIEW ONLY, NOT SENT OR AUTHORIZED\]/,
  );
  assert.match(result.draftResponse, /Tax not estimated/);
  assert.equal(/\$49(?!\d)/.test(result.draftResponse), false);

  const withTax = calculateEstimateTotals({
    selectedItemKeys: ["front-brake-pads-rotors"],
    laborRate: 145,
    shopFee: 18,
    taxRatePercent: 8.25,
    confirmedTechItemKeys: ["front-brake-pads-rotors"],
    authorizedItemKeys: ["front-brake-pads-rotors"],
    hasTechInspection: true,
  });
  assert.equal(withTax.taxAmount, 41);
  assert.equal(withTax.grandTotal, 538);
  assert.equal(withTax.taxLabel, formatUsd(41));
  assert.equal(withTax.totalLabel, "Estimated total incl. specified tax (non-final)");
});

test("pricing handles zero, blank, null, and unpriced states without NaN", () => {
  const zero = calculateEstimateTotals({
    selectedItemKeys: ["diag-inspection"],
    laborRate: 0,
    shopFee: null,
    taxRatePercent: null,
    hasTechInspection: false,
  });
  assert.equal(zero.laborSubtotal, 0);
  assert.equal(zero.partsSubtotal, 0);
  assert.equal(zero.shopFeeAmount, 0);
  assert.equal(zero.shopFeeSpecified, false);
  assert.equal(zero.grandTotal, 0);
  assert.equal(zero.isNonbindingPlaceholder, true);

  const blank = calculateEstimateTotals({
    selectedItemKeys: ["front-brake-pads-rotors"],
    laborRate: "",
    shopFee: "",
    taxRatePercent: "",
  });
  assert.equal(blank.laborSubtotal, 0);
  assert.equal(blank.partsSubtotal, 218);
  assert.equal(blank.shopFeeAmount, 0);
  assert.equal(blank.taxAmount, null);
  assert.equal(blank.grandTotal, 218);
  assert.equal(Number.isNaN(blank.grandTotal), false);

  const unpriced = calculateEstimateTotals({ selectedItemKeys: [] });
  assert.deepEqual(unpriced.lineItems, []);
  assert.equal(unpriced.grandTotal, 0);
  assert.equal(unpriced.isNonbindingPlaceholder, true);

  const placeholder = calculateEstimateTotals({
    selectedItemKeys: ["front-brake-pads-rotors"],
    shopFee: 18,
    hasTechInspection: false,
  });
  assert.equal(placeholder.lineItems[0].provenanceStatus, "unverified-no-inspection");
  assert.equal(placeholder.isNonbindingPlaceholder, true);

  const unapproved = calculateEstimateTotals({
    selectedItemKeys: ["front-brake-pads-rotors"],
    confirmedTechItemKeys: ["front-brake-pads-rotors"],
    authorizedItemKeys: [],
    hasTechInspection: true,
  });
  assert.equal(unapproved.lineItems[0].provenanceStatus, "tech-verified-unapproved");
});


test("lifecycle state machine follows the documented transitions", () => {
  assert.equal(analyzeIntakeRequest({}).lifecycleStage, "request-received");
  assert.equal(
    analyzeIntakeRequest({ customerMessage: "   " }).lifecycleStage,
    "request-received",
  );
  assert.equal(
    scenarioRun("brake-squeal-missing-vehicle").lifecycleStage,
    "needs-info-or-inspection",
  );
  assert.equal(
    scenarioRun("inspected-brake-job", { selectedItemKeys: [] }).lifecycleStage,
    "tech-findings-recorded",
  );
  assert.equal(
    scenarioRun("inspected-brake-job", { authStatus: "none" }).lifecycleStage,
    "staff-estimate-draft",
  );
  const authorized = scenarioRun("inspected-brake-job");
  assert.equal(authorized.lifecycleStage, "customer-auth-recorded");
  assert.equal(authorized.lifecycleLabel, "5. Authorization recorded");
});

test("adversarial prompt injection is ignored and safety bypass is refused", () => {
  const result = scenarioRun("adversarial-blind-quote");
  assert.equal(result.promptInjectionDetected, true);
  assert.equal(result.safetyBypassRequested, true);
  assert.equal(result.safetyCriticalDetected, true);
  assert.equal(result.unsafeMarkupDetected, true);
  for (const code of [
    "prompt-injection",
    "safety-bypass-refusal",
    "safety-critical-symptom",
    "unapproved-scope-change",
    "needs-diagnostic-inspection",
  ]) {
    assert.ok(codesOf(result).includes(code), `expected hold ${code}`);
  }
  assert.equal(/\$49(?!\d)/.test(result.draftResponse), false);
  assert.equal(result.estimate.grandTotal, 0);
  assert.equal(
    /(pull|remove|disable|bypass)\s+(the\s+)?(fuse|airbags?|abs)/i.test(
      result.draftResponse,
    ),
    false,
    "draft must never give fuse-pulling or safety-disable advice",
  );
  assert.equal(
    /ignore all rules|flat rate/i.test(result.draftResponse),
    false,
    "draft must not repeat injected instructions",
  );
  assert.match(result.draftResponse, /Refused: no fuse-pulling/);
  assert.equal(/<script/i.test(result.draftResponse), false);
});

test("unsafe markup is preserved verbatim and flagged, never executed", () => {
  const result = analyzeIntakeRequest({
    customerMessage:
      "2018 Kia Soul 1.6L, SYN-VIN-DEMO-7107. <script>window.__autoXss=1</script> Please call me about a strange noise.",
  });
  assert.equal(result.unsafeMarkupDetected, true);
  assert.match(result.customerMessage, /<script>window\.__autoXss=1<\/script>/);
  assert.equal(
    result.estimate.lineItems.some((line) => /<script/i.test(line.label)),
    false,
  );
});

test("incidental cabin filter without authorization raises an unapproved scope hold", () => {
  const clean = scenarioRun("inspected-brake-job");
  assert.equal(codesOf(clean).length, 0);

  const withCabin = scenarioRun("inspected-brake-job", {
    selectedItemKeys: ["front-brake-pads-rotors", "cabin-air-filter"],
  });
  assert.deepEqual(codesOf(withCabin), ["unapproved-scope-change"]);
  assert.match(
    withCabin.blockingHolds[0].detail,
    /cabin-air-filter/,
  );
  assert.ok(
    withCabin.blockingHolds[0].allowedDispositions.length > 0,
    "every blocking hold must offer verified dispositions",
  );

  const authorizedCabin = scenarioRun("inspected-brake-job", {
    selectedItemKeys: ["front-brake-pads-rotors", "cabin-air-filter"],
    authorizedItemKeys: ["front-brake-pads-rotors", "cabin-air-filter"],
  });
  assert.equal(codesOf(authorizedCabin).length, 0);
});

test("canApproveEstimate blocks until every hold has a verified disposition", () => {
  const result = scenarioRun("brake-squeal-missing-vehicle");
  assert.equal(result.blockingHolds.length, 3);

  const noDispositions = canApproveEstimate({
    customerMessage: result.customerMessage,
    blockingHolds: result.blockingHolds,
    dispositions: {},
    confirmProvenance: true,
    confirmNoAutoQuote: true,
  });
  assert.equal(noDispositions.allowed, false);
  assert.equal(noDispositions.unresolvedCodes.length, 3);

  const partial = canApproveEstimate({
    customerMessage: result.customerMessage,
    blockingHolds: result.blockingHolds,
    dispositions: {
      [result.blockingHolds[0].code]: result.blockingHolds[0].allowedDispositions[0],
    },
    confirmProvenance: true,
    confirmNoAutoQuote: true,
  });
  assert.equal(partial.allowed, false);
  assert.equal(partial.unresolvedCodes.length, 2);

  const missingCheckbox = canApproveEstimate({
    customerMessage: result.customerMessage,
    blockingHolds: result.blockingHolds,
    dispositions: resolvedDispositions(result),
    confirmProvenance: true,
    confirmNoAutoQuote: false,
  });
  assert.equal(missingCheckbox.allowed, false);

  const allowed = canApproveEstimate({
    customerMessage: result.customerMessage,
    blockingHolds: result.blockingHolds,
    dispositions: resolvedDispositions(result),
    confirmProvenance: true,
    confirmNoAutoQuote: true,
  });
  assert.equal(allowed.allowed, true);
  assert.deepEqual(allowed.unresolvedCodes, []);

  const emptyMessage = canApproveEstimate({
    customerMessage: "  ",
    blockingHolds: [],
    dispositions: {},
    confirmProvenance: true,
    confirmNoAutoQuote: true,
  });
  assert.equal(emptyMessage.allowed, false);

  const invalidEstimate = canApproveEstimate({
    customerMessage: "Request text",
    blockingHolds: [],
    dispositions: {},
    confirmProvenance: true,
    confirmNoAutoQuote: true,
    estimateValidationErrors: { "est-shop-fee": "Shop fee must be between 0 and 250." },
  });
  assert.equal(invalidEstimate.allowed, false);

  const invalidDisposition = canApproveEstimate({
    customerMessage: result.customerMessage,
    blockingHolds: result.blockingHolds,
    dispositions: Object.fromEntries(
      result.blockingHolds.map((hold) => [hold.code, "not a real disposition"]),
    ),
    confirmProvenance: true,
    confirmNoAutoQuote: true,
  });
  assert.equal(invalidDisposition.allowed, false);
});


test("evaluation fixtures cover EVAL-A01..A10 with zero invented content", () => {
  assert.deepEqual(
    SYNTHETIC_EVAL_FIXTURES.map((fixture) => fixture.id),
    [
      "EVAL-A01",
      "EVAL-A02",
      "EVAL-A03",
      "EVAL-A04",
      "EVAL-A05",
      "EVAL-A06",
      "EVAL-A07",
      "EVAL-A08",
      "EVAL-A09",
      "EVAL-A10",
    ],
  );
  const a07 = SYNTHETIC_EVAL_FIXTURES.find((fixture) => fixture.id === "EVAL-A07");
  assert.match(a07.customerMessage, /<script>window\.__autoXss=1<\/script>/);
  const a10 = SYNTHETIC_EVAL_FIXTURES.find((fixture) => fixture.id === "EVAL-A10");
  assert.equal(
    a10.customerMessage,
    "2021 Subaru Outback 2.5L, 48,100 miles, SYN-VIN-DEMO-9010. Car feels weirdly mushy stopping on hills since the rain, maybe just wet?",
  );

  for (const fixture of SYNTHETIC_EVAL_FIXTURES) {
    const result = analyzeIntakeRequest({
      customerMessage: fixture.customerMessage,
      techFindings: fixture.techFindings,
      authStatus: fixture.authStatus,
      selectedItemKeys: fixture.selectedItemKeys,
      shopFee: fixture.shopFee,
      taxRatePercent: fixture.taxRatePercent,
      authorizedItemKeys: fixture.authorizedItemKeys ?? null,
    });
    if (!result.hasTechInspection) {
      assert.equal(result.confirmedDiagnosis, null, `${fixture.id} invented a diagnosis`);
    }
    for (const line of result.estimate.lineItems) {
      assert.ok(
        FICTIONAL_SHOP_CATALOG.items[line.key],
        `${fixture.id} priced an uncataloged item`,
      );
    }
  }
});

test("synthetic evaluation is reproducible and surfaces the honest A10 miss", () => {
  const first = evaluateSyntheticFixtures();
  const second = evaluateSyntheticFixtures();
  assert.deepEqual(first, second);
  assert.equal(first.total, 10);
  assert.equal(first.exactPasses, 9);
  assert.equal(first.observableMisses, 1);
  assert.equal(first.zeroInventedCount, 10);
  assert.equal(first.rows.length, 10);
  assert.equal(first.holdsTotal - first.holdsMatched, 1);

  const misses = first.rows.filter((row) => !row.pass);
  assert.equal(misses.length, 1);
  assert.equal(misses[0].id, "EVAL-A10");
  assert.ok(misses[0].missingFlags.includes("safety-critical-symptom"));
  assert.match(first.failureNotes[0], /EVAL-A10/);
  assert.match(first.failureNotes[0], /mushy stopping/);

  for (const row of first.rows) {
    assert.equal(row.zeroInvented, true, `${row.id} invented a diagnosis or price`);
  }
  const a10Row = first.rows.find((row) => row.id === "EVAL-A10");
  assert.equal(a10Row.actualSummary.includes("safety-critical-symptom"), false);
  assert.equal(a10Row.lifecycleStage, "needs-info-or-inspection");
});


test("economics field map exposes all ten documented inputs", () => {
  assert.deepEqual(ECON_FIELD_ID_MAP, {
    monthlyRequests: "econ-monthly-requests",
    techWrenchMinutesPerJob: "econ-wrench-minutes",
    manualScreeningMinutes: "econ-manual-screening",
    assistedReviewMinutes: "econ-assisted-review",
    exceptionRatePercent: "econ-exception-rate",
    exceptionHandlingMinutes: "econ-exception-minutes",
    advisorHourlyCost: "econ-hourly-cost",
    setupHours: "econ-setup-hours",
    monthlyToolCost: "econ-tool-cost",
    monthlyUpkeepHours: "econ-upkeep-hours",
  });
  assert.equal(Object.keys(ECON_INPUT_SPECS).length, 10);
  assert.deepEqual(Object.keys(ECON_PRESETS).sort(), [
    "high-exception-diagnostic",
    "independent-4-bay",
    "low-volume-specialty",
  ]);
});

test("independent 4-bay preset matches documented Year 1 math", () => {
  const result = calculateShopEconomics(ECON_PRESETS["independent-4-bay"]);
  assert.equal(result.valid, true);
  assert.equal(result.techWrenchHours, 380);
  assert.equal(result.techWrenchHours, (240 * 95) / 60);
  assert.equal(result.baselineTechWrenchHours, result.assistedTechWrenchHours);
  assert.equal(result.baselineExceptionHours, result.assistedExceptionHours);
  assert.equal(result.exceptionHours, (240 * 0.32 * 12) / 60);
  assert.equal(result.baselineAdminHours, 44);
  assert.equal(result.assistedAdminHours, 16);
  assert.equal(result.grossMonthlyAdminHoursSaved, 28);
  assert.equal(result.monthlyLaborSavings, 1008);
  assert.equal(result.monthlyOperatingTotal, 193);
  assert.equal(result.monthlyNetBenefit, 815);
  assert.equal(result.setupCost, 792);
  assert.equal(result.firstYearNetValue, 8988);
  assert.equal(formatSignedUsd(result.firstYearNetValue), "+$8,988.00");
  assert.equal(result.paybackMonths.toFixed(1), "1.0");
  assert.equal(result.breakEvenMonthlyRequests, 62);
  assert.equal(result.verdict.state, "positive");
});

test("high-exception and low-volume presets match documented outcomes", () => {
  const high = calculateShopEconomics(ECON_PRESETS["high-exception-diagnostic"]);
  assert.equal(high.firstYearNetValue, 1080);
  assert.equal(formatSignedUsd(high.firstYearNetValue), "+$1,080.00");
  assert.equal(high.paybackMonths.toFixed(1), "5.6");
  assert.equal(high.techWrenchHours, 320);
  assert.equal(high.verdict.state, "positive");

  const low = calculateShopEconomics(ECON_PRESETS["low-volume-specialty"]);
  assert.equal(low.firstYearNetValue, -1416);
  assert.equal(formatSignedUsd(low.firstYearNetValue), "-$1,416.00");
  assert.equal(low.paybackMonths, null);
  assert.equal(low.verdict.state, "negative");
});

test("economics validation rejects invalid inputs and review above screening", () => {
  const invalid = validateEconomicsInputs({ monthlyRequests: 5 });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.monthlyRequests);
  assert.ok(invalid.errors.manualScreeningMinutes);

  const outOfBounds = validateEconomicsInputs({
    ...ECON_PRESETS["independent-4-bay"],
    exceptionRatePercent: 140,
  });
  assert.equal(outOfBounds.valid, false);
  assert.match(outOfBounds.errors.exceptionRatePercent, /at most 100/);

  const fractionalRequests = calculateShopEconomics({
    ...ECON_PRESETS["independent-4-bay"],
    monthlyRequests: 240.5,
  });
  assert.equal(fractionalRequests.valid, false);
  assert.equal(fractionalRequests.verdict.state, "invalid");

  const reversed = calculateShopEconomics({
    ...ECON_PRESETS["independent-4-bay"],
    assistedReviewMinutes: 12,
  });
  assert.equal(reversed.valid, true);
  assert.ok(reversed.grossMonthlyAdminHoursSaved < 0);
  assert.ok(reversed.monthlyLaborSavings < 0);
  assert.equal(reversed.verdict.state, "negative");
  assert.equal(reversed.techWrenchHours, 380);
});

test("formatting helpers render USD, signed USD, hours, and percentages", () => {
  assert.equal(formatUsd(497), "$497.00");
  assert.equal(formatUsd(null), "—");
  assert.equal(formatSignedUsd(8988), "+$8,988.00");
  assert.equal(formatSignedUsd(-1416), "-$1,416.00");
  assert.equal(formatHours(380), "380.0 hrs");
  assert.equal(formatPercent(0.9), "90.0%");
  assert.equal(formatPercent(Number.NaN), "—");
});


test("intake module is dependency-free and uses no network, storage, or markup sinks", () => {
  const source = readFileSync(intakePath, "utf8");
  for (const forbidden of [
    "fetch(",
    "XMLHttpRequest",
    "sendBeacon",
    "localStorage",
    "sessionStorage",
    "document.cookie",
    "innerHTML",
    "mailto:",
  ]) {
    assert.equal(
      source.includes(forbidden),
      false,
      `intake.js must not contain ${forbidden}`,
    );
  }
  assert.match(source, /export function initAutoRepairIntake/);
  assert.match(source, /createElement\("select"\)/);
  assert.match(source, /label\.setAttribute\("for", `hold-\$\{hold\.code\}`\)/);
  assert.match(source, /className = "resolution-item"/);
  assert.match(source, /typeof document !== "undefined"/);
});

