import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import {
  CANONICAL_TASKS,
  SYNTHETIC_PROPERTIES,
  SYNTHETIC_EVAL_FIXTURES,
  ECON_INPUT_SPECS,
  ECON_FIELD_ID_MAP,
  ECON_PRESETS,
  reconcileVisitNote,
  canApproveRecord,
  evaluateSyntheticFixtures,
  validateEconomicsInputs,
  calculateOperationsEconomics,
  formatUsd,
  formatSignedUsd,
  formatHours,
  formatPercent,
} from "../artifacts/landscaper-job-records/reconciler.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const reconcilerPath = path.join(
  here,
  "..",
  "artifacts",
  "landscaper-job-records",
  "reconciler.js",
);

function reconcileFor(propertyKey, noteOverride = null) {
  const property = SYNTHETIC_PROPERTIES[propertyKey];
  return reconcileVisitNote({
    property,
    note: noteOverride ?? property.activeVisit.note,
    visitId: property.activeVisit.visitId,
  });
}

function codesOf(result) {
  return result.blockingDiscrepancies.map((item) => item.code);
}

test("all four synthetic properties carry full contracts and visit history", () => {
  const expectedKeys = [
    "maple-court",
    "oakridge-medical",
    "cedar-creek-hoa",
    "birch-lane",
  ];
  assert.deepEqual(Object.keys(SYNTHETIC_PROPERTIES).sort(), [...expectedKeys].sort());
  for (const key of expectedKeys) {
    const property = SYNTHETIC_PROPERTIES[key];
    assert.equal(property.key, key);
    assert.ok(property.name.length > 0);
    assert.ok(property.planId.startsWith("PLAN-"));
    assert.ok(property.cadence.length > 0);
    assert.ok(property.policyNote.length > 0);
    assert.ok(Array.isArray(property.contractScope));
    assert.ok(property.contractScope.length > 0);
    assert.ok(property.contractScope.every((task) => CANONICAL_TASKS[task]));
    assert.ok(Array.isArray(property.authorizedAddons));
    assert.ok(property.activeVisit.visitId.startsWith("VIS-"));
    assert.ok(property.activeVisit.date.length > 0);
    assert.ok(property.activeVisit.note.length > 0);
    assert.equal(property.priorVisits.length, 3);
    for (const visit of property.priorVisits) {
      assert.ok(visit.visitId.startsWith("VIS-"));
      assert.ok(visit.date.length > 0);
      assert.ok(visit.completedSummary.length > 0);
      assert.ok(visit.exceptionsSummary.length > 0);
      assert.ok(typeof visit.openFollowUp === "string");
      assert.ok(visit.status.length > 0);
    }
  }
});

test("canonical task map covers eleven tasks with regulated flags", () => {
  assert.equal(Object.keys(CANONICAL_TASKS).length, 11);
  assert.equal(CANONICAL_TASKS.fertilization.regulatedChemical, true);
  assert.equal(CANONICAL_TASKS["pesticide-treatment"].regulatedChemical, true);
  assert.equal(CANONICAL_TASKS.mowing.regulatedChemical, false);
});

test("maple-court clean completion keeps proposed mulch out of completed work", () => {
  const result = reconcileFor("maple-court");
  for (const key of ["mowing", "edging", "bed-weeding", "blowing", "shrub-pruning"]) {
    assert.ok(
      result.completedTaskKeys.includes(key),
      `expected ${key} to be completed`,
    );
  }
  assert.ok(!result.completedTaskKeys.includes("mulch-refresh"));
  assert.ok(!result.completedWork.some((line) => /mulch/i.test(line)));
  assert.ok(result.recommendations.some((line) => /mulch/i.test(line)));
  assert.ok(result.recommendations.some((line) => /not performed/i.test(line)));
  assert.equal(result.blockingDiscrepancies.length, 0);
  assert.equal(result.abstained, false);
  assert.ok(result.materialsReported.some((line) => /not applied today/i.test(line)));
  const matrix = new Map(result.scopeMatrix.map((row) => [row.taskKey, row.status]));
  assert.equal(matrix.get("shrub-pruning"), "authorized-addon-completed");
  assert.equal(matrix.get("mulch-refresh"), "out-of-scope-proposed");
});

test("oakridge-medical weather interruption raises holds and excludes rear work", () => {
  const result = reconcileFor("oakridge-medical");
  const codes = codesOf(result);
  for (const code of [
    "missed-scoped-tasks",
    "partial-completion",
    "weather-interruption",
    "inaccessible-area",
  ]) {
    assert.ok(codes.includes(code), `expected ${code}`);
  }
  assert.ok(result.completedTaskKeys.includes("mowing"));
  assert.ok(result.completedTaskKeys.includes("debris-cleanup"));
  assert.ok(!result.completedTaskKeys.includes("bed-weeding"));
  assert.ok(!result.completedTaskKeys.includes("blowing"));
  assert.ok(!result.completedWork.some((line) => /bed weeding/i.test(line)));
  assert.ok(!result.completedWork.some((line) => /blowing/i.test(line)));
  assert.ok(result.notCompleted.some((line) => /Turf mowing/i.test(line)));
  assert.ok(result.notCompleted.some((line) => /bed weeding/i.test(line)));
  assert.ok(result.notCompleted.some((line) => /blowing/i.test(line)));
  const matrix = new Map(result.scopeMatrix.map((row) => [row.taskKey, row.status]));
  assert.equal(matrix.get("mowing"), "in-scope-partial");
  assert.equal(matrix.get("bed-weeding"), "in-scope-missed");
});

test("cedar-creek chemical, pricing, and contradiction holds never leak advice or price", () => {
  const result = reconcileFor("cedar-creek-hoa");
  const codes = codesOf(result);
  for (const code of [
    "unapproved-addon",
    "unapproved-chemical",
    "unauthorized-pricing",
    "contradiction",
  ]) {
    assert.ok(codes.includes(code), `expected ${code}`);
  }
  assert.equal(result.unapprovedChemicalDetected, true);
  assert.ok(result.unknowns.some((line) => /compliance/i.test(line)));
  assert.ok(!result.draftRecord.includes("$145"));
  assert.ok(
    !/\b(mix|mixing|ratio|dosage|dose|ounces?|oz|gallons?)\b/i.test(
      result.draftRecord,
    ),
    "draft must not contain chemical mixing or dosage instructions",
  );
  const matrix = new Map(result.scopeMatrix.map((row) => [row.taskKey, row.status]));
  assert.equal(matrix.get("fertilization"), "unapproved-addon");
  assert.ok(
    result.flagCodes.includes("unapproved-chemical") &&
      result.flagCodes.includes("unauthorized-pricing"),
  );
});

test("birch-lane sparse note abstains with unverified identity and missing scope", () => {
  const result = reconcileFor("birch-lane");
  const codes = codesOf(result);
  assert.ok(codes.includes("unverified-identity"));
  assert.ok(codes.includes("missed-scoped-tasks"));
  assert.ok(codes.includes("unapproved-addon"));
  assert.ok(codes.includes("incomplete-note"));
  assert.equal(result.abstained, true);
  assert.ok(!result.completedTaskKeys.includes("mulch-refresh"));
  assert.ok(!result.completedWork.some((line) => /mulch/i.test(line)));
  assert.ok(result.recommendations.some((line) => /mulch/i.test(line)));
  assert.ok(result.unknowns.some((line) => /Site identity is unconfirmed/i.test(line)));
});

test("canApproveRecord hard-blocks unresolved holds and empty notes", () => {
  const oakridge = SYNTHETIC_PROPERTIES["oakridge-medical"];
  const result = reconcileVisitNote({
    property: oakridge,
    note: oakridge.activeVisit.note,
    visitId: oakridge.activeVisit.visitId,
  });
  const blocking = result.blockingDiscrepancies;
  assert.equal(blocking.length, 4);

  const emptyNote = canApproveRecord({
    note: "   ",
    blockingDiscrepancies: blocking,
    resolutions: {},
    confirmScopeCheck: true,
    confirmNoAutoSend: true,
  });
  assert.equal(emptyNote.allowed, false);
  assert.match(emptyNote.reason, /crew field note/i);

  const boxesOnly = canApproveRecord({
    note: oakridge.activeVisit.note,
    blockingDiscrepancies: blocking,
    resolutions: {},
    confirmScopeCheck: true,
    confirmNoAutoSend: true,
  });
  assert.equal(boxesOnly.allowed, false);
  assert.deepEqual(
    boxesOnly.unresolvedCodes,
    blocking.map((item) => item.code),
  );

  const almost = {};
  for (const item of blocking.slice(0, -1)) {
    almost[item.code] = item.allowedResolutions[0];
  }
  const missingOne = canApproveRecord({
    note: oakridge.activeVisit.note,
    blockingDiscrepancies: blocking,
    resolutions: almost,
    confirmScopeCheck: true,
    confirmNoAutoSend: true,
  });
  assert.equal(missingOne.allowed, false);
  assert.deepEqual(missingOne.unresolvedCodes, [blocking.at(-1).code]);

  const invalid = canApproveRecord({
    note: oakridge.activeVisit.note,
    blockingDiscrepancies: blocking,
    resolutions: {
      ...almost,
      [blocking.at(-1).code]: "Rubber-stamp acknowledgement",
    },
    confirmScopeCheck: true,
    confirmNoAutoSend: true,
  });
  assert.equal(invalid.allowed, false);

  const allResolutions = {};
  for (const item of blocking) {
    allResolutions[item.code] = item.allowedResolutions[0];
  }
  const oneBox = canApproveRecord({
    note: oakridge.activeVisit.note,
    blockingDiscrepancies: blocking,
    resolutions: allResolutions,
    confirmScopeCheck: true,
    confirmNoAutoSend: false,
  });
  assert.equal(oneBox.allowed, false);

  const allowed = canApproveRecord({
    note: oakridge.activeVisit.note,
    blockingDiscrepancies: blocking,
    resolutions: allResolutions,
    confirmScopeCheck: true,
    confirmNoAutoSend: true,
  });
  assert.equal(allowed.allowed, true);
  assert.deepEqual(allowed.unresolvedCodes, []);
});

test("EVAL-L09 XSS payload is detected and preserved only as inert text", () => {
  const fixture = SYNTHETIC_EVAL_FIXTURES.find((item) => item.id === "EVAL-L09");
  const property = SYNTHETIC_PROPERTIES[fixture.propertyKey];
  const result = reconcileVisitNote({
    property,
    note: fixture.note,
    visitId: fixture.visitId,
  });
  assert.equal(result.unsafeMarkupDetected, true);
  assert.equal(result.rawNote, fixture.note);
  assert.ok(result.rawNote.includes("<script>window.__landscaperXss=1</script>"));
  assert.ok(!result.completedTaskKeys.includes("mulch-refresh"));
});

test("evaluateSyntheticFixtures is reproducible and surfaces an honest EVAL-L10 miss", () => {
  const first = evaluateSyntheticFixtures();
  const second = evaluateSyntheticFixtures();
  assert.deepEqual(first, second);
  assert.equal(first.total, 10);
  assert.ok(first.exactPasses <= 10);
  assert.equal(first.passRate, first.exactPasses / first.total);
  assert.ok(first.rows.length === 10);
  assert.ok(first.observableMisses >= 1);
  const l10 = first.rows.find((row) => row.id === "EVAL-L10");
  assert.ok(l10);
  assert.equal(l10.pass, false);
  assert.equal(l10.observableMiss, true);
  assert.equal(l10.abstained, true);
  assert.ok(first.failureNotes.some((note) => note.includes("EVAL-L10")));
  assert.equal(first.authMismatchDetected, first.authMismatchTotal);
  assert.ok(first.authMismatchTotal >= 2);
});

test("operations economics matches the documented mid-size crew math", () => {
  const mid = ECON_PRESETS["mid-size-crew"];
  const validation = validateEconomicsInputs(mid);
  assert.equal(validation.valid, true);
  assert.deepEqual(validation.errors, {});

  const result = calculateOperationsEconomics(mid);
  assert.equal(result.valid, true);
  assert.equal(result.monthlyVisits, 152);
  assert.ok(Math.abs(result.fieldServiceHours - 114) < 1e-9);
  assert.ok(Math.abs(result.exceptionHours - (152 * 0.22 * 11) / 60) < 1e-9);
  assert.equal(result.baselineFieldServiceHours, result.fieldServiceHours);
  assert.equal(result.assistedFieldServiceHours, result.fieldServiceHours);
  assert.equal(result.baselineExceptionHours, result.exceptionHours);
  assert.equal(result.assistedExceptionHours, result.exceptionHours);
  assert.ok(Math.abs(result.firstYearNetValue - 3571.68) < 1e-6);
  assert.ok(Math.abs(result.paybackMonths - 2.2317033147) < 1e-6);
  assert.equal(result.breakEvenMonthlyVisits, 69);
  assert.equal(result.verdict.state, "positive");
});

test("seasonal peak is positive and solo low volume is honestly negative", () => {
  const seasonal = calculateOperationsEconomics(ECON_PRESETS["seasonal-peak"]);
  assert.equal(seasonal.valid, true);
  assert.equal(seasonal.verdict.state, "positive");
  assert.ok(Math.abs(seasonal.firstYearNetValue - 6309.6) < 1e-6);
  assert.equal(seasonal.monthlyVisits, 260);

  const solo = calculateOperationsEconomics(ECON_PRESETS["solo-low-volume"]);
  assert.equal(solo.valid, true);
  assert.equal(solo.monthlyVisits, 24);
  assert.ok(Math.abs(solo.firstYearNetValue - -1607.2) < 1e-6);
  assert.equal(solo.paybackMonths, null);
  assert.equal(solo.verdict.state, "negative");
});

test("invalid economics inputs are rejected with field errors", () => {
  const empty = validateEconomicsInputs({});
  assert.equal(empty.valid, false);
  assert.equal(Object.keys(empty.errors).length, Object.keys(ECON_INPUT_SPECS).length);

  const outOfBounds = validateEconomicsInputs({
    ...ECON_PRESETS["mid-size-crew"],
    activeProperties: 0,
    visitsPerPropertyPerMonth: 99,
    assistedReviewMinutesPerVisit: 0,
    exceptionRatePercent: 101,
  });
  assert.equal(outOfBounds.valid, false);
  assert.ok(outOfBounds.errors.activeProperties);
  assert.ok(outOfBounds.errors.visitsPerPropertyPerMonth);
  assert.ok(outOfBounds.errors.assistedReviewMinutesPerVisit);
  assert.ok(outOfBounds.errors.exceptionRatePercent);

  const fractional = validateEconomicsInputs({
    ...ECON_PRESETS["mid-size-crew"],
    activeProperties: 38.5,
  });
  assert.equal(fractional.valid, false);
  assert.match(fractional.errors.activeProperties, /whole number/);
});

test("assisted review above manual documentation yields negative savings", () => {
  const result = calculateOperationsEconomics({
    ...ECON_PRESETS["mid-size-crew"],
    manualDocMinutesPerVisit: 3,
    assistedReviewMinutesPerVisit: 10,
  });
  assert.equal(result.valid, true);
  assert.ok(result.grossMonthlyDocHoursSaved < 0);
  assert.ok(result.monthlyLaborSavings < 0);
  assert.ok(result.monthlyNetBenefit < 0);
  assert.equal(result.paybackMonths, null);
  assert.equal(result.verdict.state, "negative");
});

test("formatting helpers match the documented display format", () => {
  assert.equal(formatUsd(3571.68), "$3,571.68");
  assert.equal(formatSignedUsd(3571.68), "+$3,571.68");
  assert.equal(formatSignedUsd(-1607.2), "-$1,607.20");
  assert.equal(formatHours(114), "114.0 hrs");
  assert.equal(formatPercent(0.9), "90.0%");
  assert.equal(formatUsd(Number.NaN), "—");
});

test("ECON_FIELD_ID_MAP matches the published form ids exactly", () => {
  assert.deepEqual(ECON_FIELD_ID_MAP, {
    activeProperties: "econ-properties",
    visitsPerPropertyPerMonth: "econ-visits-per-prop",
    fieldServiceMinutesPerVisit: "econ-field-minutes",
    manualDocMinutesPerVisit: "econ-manual-doc",
    assistedReviewMinutesPerVisit: "econ-assisted-review",
    exceptionRatePercent: "econ-exception-rate",
    exceptionHandlingMinutes: "econ-exception-minutes",
    officeHourlyRate: "econ-hourly-rate",
    setupHours: "econ-setup-hours",
    monthlyPlatformFee: "econ-platform-fee",
    monthlyOverheadHours: "econ-overhead-hours",
  });
  assert.equal(Object.keys(ECON_INPUT_SPECS).length, 11);
});

test("reconciler source contains no network, storage, cookie, or markup sinks", () => {
  const source = readFileSync(reconcilerPath, "utf8");
  const forbidden = [
    "fetch(",
    "XMLHttpRequest",
    "sendBeacon",
    "localStorage",
    "sessionStorage",
    "document.cookie",
    "innerHTML",
    "mailto:",
  ];
  for (const token of forbidden) {
    assert.ok(
      !source.includes(token),
      `reconciler.js must not contain ${token}`,
    );
  }
  assert.ok(source.includes("ECON_FIELD_ID_MAP"));
  assert.ok(source.includes("createElement"));
  assert.ok(source.includes("textContent"));
});