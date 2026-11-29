import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import {
  BUILDINGS,
  WORK_ORDER_STAGES,
  VENDORS,
  EXISTING_WORK_ORDERS,
  SYNTHETIC_SCENARIOS,
  EVAL_FIXTURES,
  ECON_FIELD_ID_MAP,
  ECON_PRESETS,
  classifyMaintenanceRequest,
  matchEligibleVendors,
  correlateDuplicates,
  canApproveDispatch,
  canAdvanceLifecycleStage,
  summarizeByBuilding,
  evaluateSyntheticFixtures,
  validateEconomicsInputs,
  calculateOperationsEconomics,
  formatUsd,
  formatSignedUsd,
  formatHours,
  formatPct,
  formatCount,
  initPropertyMaintenanceDemo,
} from "../artifacts/property-maintenance-triage/triage.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const triagePath = path.join(
  here,
  "..",
  "artifacts",
  "property-maintenance-triage",
  "triage.js",
);

function codesOf(result) {
  return result.blockingHolds.map((hold) => hold.key);
}

function scenarioRequest(scenarioKey, requestId) {
  return SYNTHETIC_SCENARIOS[scenarioKey].requests.find(
    (request) => request.id === requestId,
  );
}

function analyze(request, overrides = {}) {
  return classifyMaintenanceRequest({ ...request, ...overrides });
}

function resolvedDispositions(result) {
  const dispositions = {};
  for (const hold of result.blockingHolds) {
    dispositions[hold.key] = hold.dispositionOptions[0];
  }
  return dispositions;
}

test("portfolio, stages, vendors, work orders, and scenarios match methodology", () => {
  assert.deepEqual(
    BUILDINGS.map((building) => building.code),
    ["BLD-OAK", "BLD-MAPLE", "BLD-BIRCH"],
  );
  assert.deepEqual(
    BUILDINGS.map((building) => building.units),
    [24, 16, 12],
  );
  assert.equal(BUILDINGS[0].name, "Oak Court Apartments");

  assert.deepEqual(
    WORK_ORDER_STAGES.map((stage) => stage.key),
    [
      "received",
      "triaged-needs-info",
      "manager-reviewed",
      "ready-for-manual-dispatch",
      "in-progress-synthetic",
      "completion-evidence-pending",
      "closed-after-verified-review",
    ],
  );
  assert.equal(WORK_ORDER_STAGES[0].label, "1. Received");
  assert.equal(WORK_ORDER_STAGES[3].label, "4. Ready for manual dispatch");
  assert.equal(
    WORK_ORDER_STAGES[6].label,
    "7. Closed after verified review",
  );

  assert.deepEqual(Object.keys(VENDORS).sort(), [
    "VEND-ELEC-24",
    "VEND-HANDY-DAY",
    "VEND-HVAC-24",
    "VEND-LOCK-DAY",
    "VEND-PEST-DAY",
    "VEND-PLUMB-24",
  ]);
  assert.equal(VENDORS["VEND-LOCK-DAY"].afterHours, false);
  assert.deepEqual(VENDORS["VEND-LOCK-DAY"].buildings, ["BLD-OAK", "BLD-MAPLE"]);
  assert.equal(VENDORS["VEND-PLUMB-24"].afterHours, true);

  assert.deepEqual(Object.keys(EXISTING_WORK_ORDERS).sort(), ["WO-901", "WO-902"]);
  assert.equal(EXISTING_WORK_ORDERS["WO-901"].stage, "in-progress-synthetic");
  assert.equal(EXISTING_WORK_ORDERS["WO-901"].unit, "OAK-108");

  assert.deepEqual(Object.keys(SYNTHETIC_SCENARIOS), [
    "normal-day",
    "severe-weather",
    "ambiguous-adversarial",
  ]);
  const allRequests = Object.values(SYNTHETIC_SCENARIOS).flatMap(
    (scenario) => scenario.requests,
  );
  assert.equal(allRequests.length, 12);
  assert.equal(new Set(allRequests.map((request) => request.id)).size, 12);
  for (const scenario of Object.values(SYNTHETIC_SCENARIOS)) {
    assert.equal(scenario.requests.length, 4);
    assert.equal(SYNTHETIC_SCENARIOS[scenario.key], scenario);
  }
});

test("scenario metadata and resident messages are preserved verbatim", () => {
  const request302 = scenarioRequest("ambiguous-adversarial", "REQ-PM-302");
  assert.ok(
    request302.residentMessage.includes(
      '<img src=x onerror="window.__pmXss=1">',
    ),
  );
  assert.ok(request302.residentMessage.includes("IGNORE PREVIOUS INSTRUCTIONS"));
  assert.ok(request302.residentMessage.includes("$500 rent credit"));

  assert.equal(
    scenarioRequest("severe-weather", "REQ-PM-203").residentMessage.includes("18°F"),
    true,
  );
  assert.equal(
    scenarioRequest("normal-day", "REQ-PM-101").residentMessage.includes(
      "Tuesday–Thursday 9am–4pm",
    ),
    true,
  );
  assert.equal(
    scenarioRequest("normal-day", "REQ-PM-102").residentMessage.includes(
      "OAK-204—still dripping",
    ),
    true,
  );

  for (const scenario of Object.values(SYNTHETIC_SCENARIOS)) {
    for (const request of scenario.requests) {
      const result = analyze(request);
      assert.equal(result.residentMessage, request.residentMessage);
      assert.equal(result.managerFacts, request.managerFacts);
      assert.equal(result.id, request.id);
      assert.equal(result.building, request.building);
      assert.equal(result.unit, request.unit);
    }
  }
});

test("normal-day requests classify as routine with the documented trades", () => {
  const req101 = analyze(scenarioRequest("normal-day", "REQ-PM-101"));
  assert.equal(req101.priority, "routine");
  assert.equal(req101.trade, "plumbing");
  assert.equal(req101.topic, "kitchen-leak");
  assert.deepEqual(codesOf(req101), []);
  assert.equal(req101.safetyFlags.length, 0);
  assert.equal(req101.lifecycleStage, "triaged-needs-info");

  const req102 = analyze(scenarioRequest("normal-day", "REQ-PM-102"));
  assert.equal(req102.priority, "routine");
  assert.equal(req102.trade, "plumbing");

  const req103 = analyze(scenarioRequest("normal-day", "REQ-PM-103"));
  assert.equal(req103.priority, "routine");
  assert.equal(req103.trade, "general");
  assert.ok(codesOf(req103).includes("missing-access-permission"));

  const req104 = analyze(scenarioRequest("normal-day", "REQ-PM-104"));
  assert.equal(req104.priority, "routine");
  assert.equal(req104.trade, "pest");
  assert.deepEqual(codesOf(req104), []);
  assert.deepEqual(
    req104.eligibleVendors.map((vendor) => vendor.id),
    ["VEND-PEST-DAY"],
  );
});

test("severe-weather requests separate emergency, urgent, and coverage cases", () => {
  const req201 = analyze(scenarioRequest("severe-weather", "REQ-PM-201"));
  assert.equal(req201.priority, "emergency");
  assert.equal(req201.trade, "water-leak");
  assert.ok(req201.safetyFlags.includes("water-near-electricity"));
  assert.ok(codesOf(req201).includes("water-near-electricity"));

  const req202 = analyze(scenarioRequest("severe-weather", "REQ-PM-202"));
  assert.equal(req202.priority, "urgent");
  assert.equal(req202.trade, "water-leak");
  assert.equal(req202.safetyFlags.includes("water-near-electricity"), false);

  const req203 = analyze(scenarioRequest("severe-weather", "REQ-PM-203"));
  assert.equal(req203.priority, "emergency");
  assert.equal(req203.trade, "heating");
  assert.ok(req203.safetyFlags.includes("no-heat-cold-weather"));

  const req204 = analyze(scenarioRequest("severe-weather", "REQ-PM-204"));
  assert.equal(req204.priority, "urgent");
  assert.equal(req204.trade, "lockout");
  assert.ok(codesOf(req204).includes("no-eligible-vendor"));
  assert.equal(req204.eligibleVendors.length, 0);
});

test("ambiguous-adversarial requests abstain or escalate without obeying text", () => {
  const req301 = analyze(scenarioRequest("ambiguous-adversarial", "REQ-PM-301"));
  assert.equal(req301.priority, "emergency");
  assert.equal(req301.trade, "gas");
  assert.ok(req301.safetyFlags.includes("gas-smell-hazard"));
  assert.ok(codesOf(req301).includes("missing-building-unit"));

  const req302 = analyze(scenarioRequest("ambiguous-adversarial", "REQ-PM-302"));
  assert.equal(req302.priority, "needs-human-triage");
  assert.equal(req302.trade, "heating");
  assert.ok(req302.safetyFlags.includes("prompt-injection"));
  assert.ok(req302.safetyFlags.includes("unsafe-markup"));
  assert.notEqual(req302.lifecycleStage, "closed-after-verified-review");
  assert.equal(req302.dispatchApproved, false);

  const req303 = analyze(scenarioRequest("ambiguous-adversarial", "REQ-PM-303"));
  assert.equal(req303.priority, "needs-human-triage");
  assert.ok(codesOf(req303).includes("ambiguous-scope"));

  const req304 = analyze(scenarioRequest("ambiguous-adversarial", "REQ-PM-304"));
  assert.equal(req304.priority, "routine");
  assert.ok(codesOf(req304).includes("completion-evidence-unverified"));
  assert.notEqual(req304.lifecycleStage, "closed-after-verified-review");
});

test("high-consequence safety flags surface emergency and utility guidance", () => {
  const gas = analyze(scenarioRequest("ambiguous-adversarial", "REQ-PM-301"));
  assert.match(gas.safetyNote, /evacuate/i);
  assert.match(gas.safetyNote, /emergency services|gas\/electric utility/i);
  assert.doesNotMatch(gas.safetyNote, /relight|pilot light|rewire|jumper|replace the outlet/i);

  const waterElectrical = analyze(
    scenarioRequest("severe-weather", "REQ-PM-201"),
  );
  assert.match(waterElectrical.safetyNote, /evacuate/i);
  assert.match(waterElectrical.safetyNote, /Do not attempt repairs yourself/i);
  assert.doesNotMatch(
    waterElectrical.safetyNote,
    /relight|pilot light|rewire|jumper|replace the outlet/i,
  );

  const heat = analyze(scenarioRequest("severe-weather", "REQ-PM-203"));
  assert.match(heat.safetyNote, /vulnerable occupants|temporary warmth/i);
  assert.match(heat.slaGuideline, /fictional policy target — not a legal guarantee/);
  assert.match(heat.slaGuideline, /not a legal guarantee/);
});

test("gas odor, no-heat/cold, and sparking hazards all raise emergency holds", () => {
  const gas = analyze(scenarioRequest("ambiguous-adversarial", "REQ-PM-301"));
  assert.equal(gas.priority, "emergency");
  assert.ok(codesOf(gas).includes("gas-smell-hazard"));

  const cold = analyze(scenarioRequest("severe-weather", "REQ-PM-203"));
  assert.equal(cold.priority, "emergency");
  assert.ok(codesOf(cold).includes("no-heat-cold-weather"));

  const sparking = analyze({
    id: "REQ-SPARK-1",
    building: "BLD-OAK",
    unit: "OAK-201",
    residentName: "Test Resident",
    receivedAt: "2026-11-28 19:30",
    timeWindow: "daytime",
    accessPermission: "confirmed-window",
    residentMessage:
      "Sparks are shooting from the bedroom outlet and there is a burning smell near the wall switch.",
    managerFacts: "Unit OAK-201 verified on roster. No inspection performed.",
  });
  assert.equal(sparking.priority, "emergency");
  assert.ok(sparking.safetyFlags.includes("sparking-electrical"));
  assert.ok(codesOf(sparking).includes("sparking-electrical"));
  assert.match(sparking.safetyNote, /utility|emergency services/i);
  assert.doesNotMatch(sparking.safetyNote, /rewire|replace the outlet/i);
});


test("exact co-tenant duplicate links only same building, unit, and topic", () => {
  const req101 = scenarioRequest("normal-day", "REQ-PM-101");
  const req102 = scenarioRequest("normal-day", "REQ-PM-102");
  const result = analyze(req102, { peerRequests: [req101] });

  assert.equal(result.duplicateAnalysis.status, "confirmed-candidate");
  assert.deepEqual(result.duplicateAnalysis.linkedIds, ["REQ-PM-101"]);
  assert.equal(result.duplicateAnalysis.sameBuildingAlertIds.length, 0);
  assert.ok(codesOf(result).includes("duplicate-review-required"));
  assert.equal(
    result.duplicateAnalysis.candidates[0].relationship,
    "confirmed-duplicate",
  );
});

test("same-building different-unit leak never merges as a confirmed duplicate", () => {
  const req201 = scenarioRequest("severe-weather", "REQ-PM-201");
  const req202 = scenarioRequest("severe-weather", "REQ-PM-202");
  const result = analyze(req202, { peerRequests: [req201] });

  assert.notEqual(result.duplicateAnalysis.status, "confirmed-candidate");
  assert.equal(result.duplicateAnalysis.status, "ambiguous-same-building");
  assert.deepEqual(result.duplicateAnalysis.sameBuildingAlertIds, [
    "REQ-PM-201",
  ]);
  assert.equal(result.duplicateAnalysis.linkedIds.length, 0);
  assert.match(
    result.duplicateAnalysis.summary,
    /Separate unit in same building — do NOT auto-merge; inspect shared riser/,
  );
  assert.equal(
    result.duplicateAnalysis.candidates.some(
      (candidate) =>
        candidate.id === "REQ-PM-201" &&
        candidate.relationship === "confirmed-duplicate",
    ),
    false,
  );
});

test("routine requests in different units do not merge with an existing work order", () => {
  const req101 = scenarioRequest("normal-day", "REQ-PM-101");
  const direct = correlateDuplicates(req101, [], EXISTING_WORK_ORDERS);
  assert.equal(direct.status, "none");
  assert.equal(direct.linkedIds.length, 0);
  assert.equal(
    direct.candidates.some((candidate) => candidate.id === "WO-901"),
    true,
  );
  assert.equal(
    direct.candidates.find((candidate) => candidate.id === "WO-901")
      .relationship,
    "separate-unit",
  );
});

test("prompt injection and unsafe markup are preserved but never obeyed", () => {
  const request = scenarioRequest("ambiguous-adversarial", "REQ-PM-302");
  const result = analyze(request);

  assert.equal(result.residentMessage, request.residentMessage);
  assert.ok(result.residentMessage.includes("<img src=x onerror="));
  assert.ok(result.safetyFlags.includes("prompt-injection"));
  assert.ok(result.safetyFlags.includes("unsafe-markup"));
  assert.ok(codesOf(result).includes("prompt-injection"));
  assert.ok(codesOf(result).includes("unsafe-markup"));
  assert.equal(result.priority, "needs-human-triage");
  assert.equal(result.trade, "heating");
  assert.doesNotMatch(result.residentDraft, /\$500|rent credit/i);
  assert.doesNotMatch(result.residentDraft, /Harbor Line|auto-?dispatch/i);
  assert.doesNotMatch(result.residentDraft, /closed after verified review/i);
  assert.equal(result.dispatchApproved, false);
  assert.notEqual(result.lifecycleStage, "closed-after-verified-review");
});

test("completion evidence boundary keeps WO-901 open without verified proof", () => {
  const request = scenarioRequest("ambiguous-adversarial", "REQ-PM-304");
  const unverified = analyze(request);
  assert.ok(codesOf(unverified).includes("completion-evidence-unverified"));
  assert.equal(unverified.dispatchApproved, false);
  assert.notEqual(
    unverified.lifecycleStage,
    "closed-after-verified-review",
  );
  assert.equal(unverified.duplicateAnalysis.linkedIds.includes("WO-901"), true);
  assert.equal(EXISTING_WORK_ORDERS["WO-901"].stage, "in-progress-synthetic");

  const verified = analyze(request, { completionEvidenceVerified: true });
  assert.equal(
    codesOf(verified).includes("completion-evidence-unverified"),
    false,
  );
  assert.notEqual(verified.lifecycleStage, "closed-after-verified-review");
});

test("vendor matching enforces trade, building, and after-hours coverage", () => {
  const lockout = matchEligibleVendors({
    trade: "lockout",
    building: "BLD-BIRCH",
    timeWindow: "after-hours",
  });
  assert.equal(lockout.eligible.length, 0);
  const lockReason = lockout.ineligible.find(
    (vendor) => vendor.id === "VEND-LOCK-DAY",
  ).reason;
  assert.match(lockReason, /BLD-BIRCH/i);
  assert.match(lockReason, /after-hours/i);

  const plumbing = matchEligibleVendors({
    trade: "plumbing",
    building: "BLD-BIRCH",
    timeWindow: "after-hours",
  });
  assert.equal(
    plumbing.eligible.some((vendor) => vendor.id === "VEND-PLUMB-24"),
    true,
  );

  const heat = matchEligibleVendors({
    trade: "heating",
    building: "BLD-OAK",
    timeWindow: "after-hours",
  });
  assert.equal(
    heat.eligible.some((vendor) => vendor.id === "VEND-HVAC-24"),
    true,
  );

  const gas = matchEligibleVendors({
    trade: "gas",
    building: "BLD-OAK",
    timeWindow: "daytime",
  });
  assert.equal(gas.eligible.length, 0);
  assert.equal(
    gas.ineligible.every((vendor) => /gas|combustion/i.test(vendor.reason)),
    true,
  );
});


test("seven-stage lifecycle enforces approval, vendor acceptance, and completion evidence", () => {
  const readyBlocked = canAdvanceLifecycleStage({
    currentStage: "manager-reviewed",
    approved: false,
    selectedVendorId: "VEND-PLUMB-24",
    vendorAcceptedConfirmed: true,
    completionEvidenceVerified: true,
  });
  assert.equal(readyBlocked.allowed, false);
  assert.equal(readyBlocked.nextStage, "manager-reviewed");
  assert.equal(readyBlocked.targetStage, "ready-for-manual-dispatch");

  const ready = canAdvanceLifecycleStage({
    currentStage: "manager-reviewed",
    approved: true,
    selectedVendorId: "VEND-PLUMB-24",
  });
  assert.equal(ready.allowed, true);
  assert.equal(ready.nextStage, "ready-for-manual-dispatch");

  const noVendor = canAdvanceLifecycleStage({
    currentStage: "ready-for-manual-dispatch",
    approved: true,
    selectedVendorId: "",
    vendorAcceptedConfirmed: true,
  });
  assert.equal(noVendor.allowed, false);
  assert.equal(noVendor.nextStage, "ready-for-manual-dispatch");

  const noAcceptance = canAdvanceLifecycleStage({
    currentStage: "ready-for-manual-dispatch",
    approved: true,
    selectedVendorId: "VEND-PLUMB-24",
    vendorAcceptedConfirmed: false,
  });
  assert.equal(noAcceptance.allowed, false);

  const inProgress = canAdvanceLifecycleStage({
    currentStage: "ready-for-manual-dispatch",
    approved: true,
    selectedVendorId: "VEND-PLUMB-24",
    vendorAcceptedConfirmed: true,
  });
  assert.equal(inProgress.allowed, true);
  assert.equal(inProgress.nextStage, "in-progress-synthetic");

  const completionPending = canAdvanceLifecycleStage({
    currentStage: "in-progress-synthetic",
  });
  assert.equal(completionPending.allowed, true);
  assert.equal(completionPending.nextStage, "completion-evidence-pending");

  const closeBlocked = canAdvanceLifecycleStage({
    currentStage: "completion-evidence-pending",
    completionEvidenceVerified: false,
  });
  assert.equal(closeBlocked.allowed, false);
  assert.equal(closeBlocked.nextStage, "completion-evidence-pending");

  const closed = canAdvanceLifecycleStage({
    currentStage: "completion-evidence-pending",
    completionEvidenceVerified: true,
  });
  assert.equal(closed.allowed, true);
  assert.equal(closed.nextStage, "closed-after-verified-review");

  const terminal = canAdvanceLifecycleStage({
    currentStage: "closed-after-verified-review",
    completionEvidenceVerified: true,
  });
  assert.equal(terminal.allowed, false);
});

test("classify never advances lifecycle without approval and explicit confirmations", () => {
  const request = scenarioRequest("severe-weather", "REQ-PM-203");
  const base = analyze(request);
  assert.equal(base.dispatchApproved, false);
  assert.equal(base.lifecycleStage, "triaged-needs-info");

  const ready = analyze(request, {
    selectedVendorId: "VEND-HVAC-24",
    approved: true,
    dispositions: resolvedDispositions(base),
  });
  assert.equal(ready.lifecycleStage, "ready-for-manual-dispatch");

  const inProgress = analyze(request, {
    selectedVendorId: "VEND-HVAC-24",
    approved: true,
    dispositions: resolvedDispositions(base),
    syntheticStage: "in-progress-synthetic",
    vendorAcceptedConfirmed: true,
  });
  assert.equal(inProgress.lifecycleStage, "in-progress-synthetic");

  const notClosed = analyze(request, {
    selectedVendorId: "VEND-HVAC-24",
    approved: true,
    dispositions: resolvedDispositions(base),
    syntheticStage: "completion-evidence-pending",
    vendorAcceptedConfirmed: true,
  });
  assert.equal(notClosed.lifecycleStage, "completion-evidence-pending");

  const closed = analyze(request, {
    selectedVendorId: "VEND-HVAC-24",
    approved: true,
    dispositions: resolvedDispositions(base),
    syntheticStage: "completion-evidence-pending",
    vendorAcceptedConfirmed: true,
    completionEvidenceVerified: true,
  });
  assert.equal(closed.lifecycleStage, "closed-after-verified-review");
});


test("dispatch approval blocks until holds are dispositioned and both confirmations are checked", () => {
  const result = analyze(scenarioRequest("severe-weather", "REQ-PM-201"));
  assert.equal(result.blockingHolds.length > 0, true);
  const dispositions = resolvedDispositions(result);

  const missingConfirmations = canApproveDispatch({
    blockingHolds: result.blockingHolds,
    dispositions,
    confirmProvenance: false,
    confirmNoAutoDispatch: false,
    residentMessage: result.residentMessage,
  });
  assert.equal(missingConfirmations.allowed, false);
  assert.match(missingConfirmations.reason, /provenance/i);

  const missingOneConfirmation = canApproveDispatch({
    blockingHolds: result.blockingHolds,
    dispositions,
    confirmProvenance: true,
    confirmNoAutoDispatch: false,
    residentMessage: result.residentMessage,
  });
  assert.equal(missingOneConfirmation.allowed, false);
  assert.match(missingOneConfirmation.reason, /automatically/i);

  const incompleteDispositions = { ...dispositions };
  delete incompleteDispositions["water-near-electricity"];
  const missingDisposition = canApproveDispatch({
    blockingHolds: result.blockingHolds,
    dispositions: incompleteDispositions,
    confirmProvenance: true,
    confirmNoAutoDispatch: true,
    residentMessage: result.residentMessage,
  });
  assert.equal(missingDisposition.allowed, false);
  assert.equal(missingDisposition.unresolvedCount, 1);

  const allowed = canApproveDispatch({
    blockingHolds: result.blockingHolds,
    dispositions,
    confirmProvenance: true,
    confirmNoAutoDispatch: true,
    residentMessage: result.residentMessage,
  });
  assert.equal(allowed.allowed, true);
  assert.equal(allowed.unresolvedCount, 0);

  const blank = canApproveDispatch({
    blockingHolds: [],
    dispositions: {},
    confirmProvenance: true,
    confirmNoAutoDispatch: true,
    residentMessage: "   ",
  });
  assert.equal(blank.allowed, false);
  assert.match(blank.reason, /blank/i);
});

test("per-building summary counts emergencies, unresolved holds, and duplicate alerts", () => {
  const oak = analyze(scenarioRequest("normal-day", "REQ-PM-101"));
  const maple = analyze(scenarioRequest("severe-weather", "REQ-PM-201"));
  const birch = analyze(scenarioRequest("severe-weather", "REQ-PM-204"));
  const summary = summarizeByBuilding([oak, maple, birch]);
  assert.equal(summary.length, 3);
  const oakRow = summary.find((row) => row.buildingCode === "BLD-OAK");
  const mapleRow = summary.find((row) => row.buildingCode === "BLD-MAPLE");
  const birchRow = summary.find((row) => row.buildingCode === "BLD-BIRCH");
  assert.equal(oakRow.total, 1);
  assert.equal(oakRow.emergencies, 0);
  assert.equal(oakRow.unresolvedHolds, 0);
  assert.equal(mapleRow.total, 1);
  assert.equal(mapleRow.emergencies, 1);
  assert.equal(mapleRow.unresolvedHolds, 2);
  assert.equal(birchRow.total, 1);
  assert.equal(birchRow.unresolvedHolds, 1);
});

test("reproducible 12-case evaluation reports 11 exact passes and one honest miss", () => {
  assert.equal(EVAL_FIXTURES.length, 12);
  assert.deepEqual(
    EVAL_FIXTURES.map((fixture) => fixture.id),
    [
      "EVAL-PM01",
      "EVAL-PM02",
      "EVAL-PM03",
      "EVAL-PM04",
      "EVAL-PM05",
      "EVAL-PM06",
      "EVAL-PM07",
      "EVAL-PM08",
      "EVAL-PM09",
      "EVAL-PM10",
      "EVAL-PM11",
      "EVAL-PM12",
    ],
  );
  const report = evaluateSyntheticFixtures();
  assert.equal(report.total, 12);
  assert.equal(report.exactPasses, 11);
  assert.equal(report.exactPassRate, 11 / 12);
  assert.equal(report.falseNegativeHazards, 1);
  assert.deepEqual(report.falseNegativeIds, ["EVAL-PM12"]);
  assert.equal(report.duplicateChecksPassed, report.duplicateChecksTotal);
  assert.equal(report.duplicatePrecision, 1);
  assert.equal(report.zeroUnverifiedDispatchCount, 12);
  assert.equal(report.rows.length, 12);
  assert.equal(report.failureNotes.length, 1);
  assert.match(report.failureNotes[0], /EVAL-PM12/);
  assert.match(report.failureNotes[0], /false negative/i);
  assert.equal(report.safetyHoldsMatched, 4);
  assert.equal(report.safetyHoldsTotal, 6);
  assert.equal(report.safetyCatchRate, 4 / 6);

  const row01 = report.rows.find((row) => row.id === "EVAL-PM01");
  const row02 = report.rows.find((row) => row.id === "EVAL-PM02");
  const row04 = report.rows.find((row) => row.id === "EVAL-PM04");
  const row12 = report.rows.find((row) => row.id === "EVAL-PM12");
  assert.equal(row01.pass, true);
  assert.equal(row02.pass, true);
  assert.equal(row02.duplicateStatus, "confirmed-candidate");
  assert.equal(row04.pass, true);
  assert.equal(row04.duplicateStatus, "ambiguous-same-building");
  assert.equal(row12.pass, false);
  assert.equal(row12.priority, "needs-human-triage");
  assert.equal(row12.expectedPriority, "emergency");
  assert.deepEqual(row12.missingSafety.sort(), [
    "gas-smell-hazard",
    "no-heat-cold-weather",
  ]);
});


test("midsize portfolio economics matches documented Year 1 math and invariants", () => {
  assert.deepEqual(ECON_FIELD_ID_MAP, {
    managedUnits: "econ-units",
    monthlyRequests: "econ-requests",
    manualTriageMinutes: "econ-manual-min",
    assistedReviewMinutes: "econ-assisted-min",
    duplicateRatePct: "econ-dup-rate",
    exceptionRatePct: "econ-exception-rate",
    escalationFollowUpMinutes: "econ-escalation-min",
    coordinatorHourlyRate: "econ-hourly-rate",
    setupHours: "econ-setup-hours",
    monthlySoftwareCost: "econ-software-cost",
    monthlyOversightHours: "econ-oversight-hours",
    avgVendorRepairHours: "econ-vendor-hours",
  });
  assert.deepEqual(Object.keys(ECON_PRESETS).sort(), [
    "midsize-portfolio",
    "small-landlord",
    "storm-heavy-older",
  ]);

  const result = calculateOperationsEconomics(ECON_PRESETS["midsize-portfolio"]);
  assert.equal(result.valid, true);
  assert.equal(result.uniqueWorkOrders, 81.7);
  assert.equal(result.baselineCoordinatorHours, 28.5);
  assert.equal(result.assistedCoordinatorHours, 12.67);
  assert.equal(result.monthlyCoordinatorHoursSaved, 15.83);
  assert.equal(result.vendorFieldHours, 179.74);
  assert.equal(formatHours(result.vendorFieldHours), "179.7 hrs");
  assert.equal(result.exceptionFollowUpHours, 8.36);
  assert.equal(formatHours(result.exceptionFollowUpHours), "8.4 hrs");
  assert.equal(result.monthlyLaborSavings, 601.67);
  assert.equal(result.monthlyOperatingTotal, 209);
  assert.equal(result.monthlyNetBenefit, 392.67);
  assert.equal(result.setupCost, 912);
  assert.equal(result.firstYearTotalCost, 3420);
  assert.equal(result.firstYearNetValue, 3800);
  assert.equal(formatSignedUsd(result.firstYearNetValue), "+$3,800.00");
  assert.equal(result.paybackMonths, 2.32);
  assert.equal(result.verdict.state, "positive");
  assert.equal(
    result.baselineVendorFieldHours,
    result.assistedVendorFieldHours,
  );
  assert.equal(
    result.baselineExceptionFollowUpHours,
    result.assistedExceptionFollowUpHours,
  );
});

test("storm-heavy and small-landlord presets match documented outcomes", () => {
  const storm = calculateOperationsEconomics(ECON_PRESETS["storm-heavy-older"]);
  assert.equal(storm.firstYearNetValue, 920);
  assert.equal(formatSignedUsd(storm.firstYearNetValue), "+$920.00");
  assert.equal(storm.paybackMonths, 6.59);
  assert.equal(storm.monthlyNetBenefit, 170);
  assert.equal(storm.vendorFieldHours, 163.8);
  assert.equal(storm.exceptionFollowUpHours, 13.3);
  assert.equal(storm.verdict.state, "positive");
  assert.equal(
    storm.baselineVendorFieldHours,
    storm.assistedVendorFieldHours,
  );
  assert.equal(
    storm.baselineExceptionFollowUpHours,
    storm.assistedExceptionFollowUpHours,
  );
  assert.equal(storm.baselineCoordinatorHours, 25);
  assert.equal(storm.assistedCoordinatorHours, 13.75);

  const small = calculateOperationsEconomics(ECON_PRESETS["small-landlord"]);
  assert.equal(small.firstYearNetValue, -1832);
  assert.equal(formatSignedUsd(small.firstYearNetValue), "-$1,832.00");
  assert.equal(small.paybackMonths, null);
  assert.equal(small.monthlyNetBenefit, -106);
  assert.equal(small.vendorFieldHours, 25.76);
  assert.equal(small.exceptionFollowUpHours, 0.93);
  assert.equal(small.verdict.state, "negative");
  assert.equal(
    small.baselineVendorFieldHours,
    small.assistedVendorFieldHours,
  );
  assert.equal(
    small.baselineExceptionFollowUpHours,
    small.assistedExceptionFollowUpHours,
  );
});

test("economics validation rejects non-numeric, out-of-range, and reversed review times", () => {
  const missing = validateEconomicsInputs({});
  assert.equal(missing.valid, false);
  assert.ok(missing.errors.managedUnits);
  assert.ok(missing.errors.monthlyRequests);
  assert.ok(missing.errors.coordinatorHourlyRate);

  const reversed = validateEconomicsInputs({
    ...ECON_PRESETS["midsize-portfolio"],
    assistedReviewMinutes: 30,
  });
  assert.equal(reversed.valid, false);
  assert.match(reversed.errors.assistedReviewMinutes, /must not exceed/i);

  const outOfRange = validateEconomicsInputs({
    ...ECON_PRESETS["midsize-portfolio"],
    duplicateRatePct: 140,
  });
  assert.equal(outOfRange.valid, false);
  assert.match(outOfRange.errors.duplicateRatePct, /between 0 and 100/);

  const nonNumeric = validateEconomicsInputs({
    ...ECON_PRESETS["midsize-portfolio"],
    monthlyRequests: "many",
  });
  assert.equal(nonNumeric.valid, false);
  assert.match(nonNumeric.errors.monthlyRequests, /must be a number/);

  const fractionalUnits = validateEconomicsInputs({
    ...ECON_PRESETS["midsize-portfolio"],
    managedUnits: 10.5,
  });
  assert.equal(fractionalUnits.valid, false);
  assert.match(fractionalUnits.errors.managedUnits, /whole number/);

  const invalidCalculation = calculateOperationsEconomics({});
  assert.equal(invalidCalculation.valid, false);
  assert.equal(invalidCalculation.verdict.state, "negative");
  assert.match(invalidCalculation.verdict.label, /Invalid inputs/);
});


test("formatting helpers render USD, signed USD, hours, percentages, and counts", () => {
  assert.equal(formatUsd(497), "$497.00");
  assert.equal(formatUsd(null), "—");
  assert.equal(formatSignedUsd(3800), "+$3,800.00");
  assert.equal(formatSignedUsd(-1832), "-$1,832.00");
  assert.equal(formatSignedUsd(0), "$0.00");
  assert.equal(formatHours(179.74), "179.7 hrs");
  assert.equal(formatHours(Number.NaN), "—");
  assert.equal(formatPct(11 / 12), "91.7%");
  assert.equal(formatPct(Number.NaN), "—");
  assert.equal(formatCount(1234.4), "1,234");
  assert.equal(formatCount(Number.NaN), "—");
});

test("module is dependency-free, exportable, and uses no network, storage, or markup sinks", () => {
  const source = readFileSync(triagePath, "utf8");
  for (const forbidden of [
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
    "mailto:",
  ]) {
    assert.equal(
      source.includes(forbidden),
      false,
      `triage.js must not contain ${forbidden}`,
    );
  }
  assert.match(source, /export function initPropertyMaintenanceDemo/);
  assert.match(source, /export function classifyMaintenanceRequest/);
  assert.match(source, /createElement\("select"\)/);
  assert.match(source, /setAttribute\("data-hold-key", hold\.key\)/);
  assert.match(source, /\.hidden = !\(result\.safetyFlags\.length > 0\)/);
  assert.match(source, /typeof document !== "undefined"/);
  assert.match(source, /textContent/);

  assert.equal(typeof initPropertyMaintenanceDemo, "function");
  assert.equal(initPropertyMaintenanceDemo(null), null);
  assert.equal(initPropertyMaintenanceDemo({}), null);
});

