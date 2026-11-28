import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  SYNTHETIC_FIXTURES,
  extractServiceReport,
  evaluateApprovalGate,
  ECON_DEFAULTS,
  ECON_SCENARIOS,
  ECON_INPUT_SPECS,
  validateEconomicsInputs,
  calculateWorkflowEconomics,
  initPlumberArtifact,
} from "../artifacts/plumber-service-reports/demo.js";

const PRICING_FALLBACK =
  "Not stated in note — office pricing required before quoting";

const closeTo = (actual, expected, epsilon = 1e-9) => {
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    `expected ${actual} to be within ${epsilon} of ${expected}`,
  );
};

test("all three synthetic fixtures are labeled and present", () => {
  assert.deepEqual(Object.keys(SYNTHETIC_FIXTURES), [
    "water-heater-thermocouple",
    "kitchen-drain-incomplete",
    "shutoff-valve-contradictory",
  ]);
  for (const fixture of Object.values(SYNTHETIC_FIXTURES)) {
    assert.equal(typeof fixture.label, "string");
    assert.ok(fixture.label.length > 0);
    assert.equal(typeof fixture.note, "string");
    assert.ok(fixture.note.length > 0);
  }
});

test("complete water-heater note extracts grounded facts and no contradictions", () => {
  const report = extractServiceReport(
    SYNTHETIC_FIXTURES["water-heater-thermocouple"].note,
  );

  assert.equal(report.isEmpty, false);
  assert.equal(report.customerName, "Jordan Ellis (Synthetic)");
  assert.equal(report.serviceAddress, "412 Cedar Lane, Unit B (Synthetic)");
  assert.match(report.equipmentOrArea, /water heater/i);
  assert.match(report.reportedIssue, /would not stay lit/i);

  assert.ok(report.completedWork.length >= 3);
  assert.ok(
    report.completedWork.some((item) => /replaced thermocouple/i.test(item)),
  );
  assert.ok(report.completedWork.some((item) => /relit pilot/i.test(item)));
  assert.ok(report.completedWork.some((item) => /verified stable flame/i.test(item)));

  assert.equal(report.materialsUsed.length, 2);
  assert.ok(report.materialsUsed.some((item) => /thermocouple/i.test(item)));
  assert.ok(report.materialsUsed.some((item) => /gasket/i.test(item)));

  assert.ok(report.observations.some((item) => /flue draft looked clean/i.test(item)));
  assert.ok(report.observations.some((item) => /sediment/i.test(item)));
  assert.ok(report.uncertainties.some((item) => /faded/i.test(item)));
  assert.ok(report.uncertainties.some((item) => /could not confirm/i.test(item)));
  assert.ok(report.followUpActions.some((item) => /tank flush/i.test(item)));

  assert.deepEqual(report.contradictions, []);
  assert.equal(report.pricingNote, PRICING_FALLBACK);
  assert.equal(/\$\s?\d/.test(report.pricingNote), false);
  assert.ok(report.missingFields.includes("Pricing / rate authorization"));
  assert.equal(report.missingFields.includes("Customer name"), false);

  assert.match(report.customerFollowUpDraft, /Jordan Ellis \(Synthetic\)/);
  assert.match(report.customerFollowUpDraft, /412 Cedar Lane/);
  assert.equal(/\$\s?\d/.test(report.customerFollowUpDraft), false);
  assert.match(report.structuredTextSummary, /^Service report — draft for office review/);
  assert.match(report.structuredTextSummary, /Pricing: Not stated in note/);
});

test("incomplete kitchen note never invents customer, address, parts, or price", () => {
  const report = extractServiceReport(
    SYNTHETIC_FIXTURES["kitchen-drain-incomplete"].note,
  );

  assert.equal(report.isEmpty, false);
  assert.equal(report.customerName, null);
  assert.equal(report.serviceAddress, null);
  assert.match(report.reportedIssue, /slow kitchen sink drain/i);
  assert.equal(report.missingFields.includes("Reported issue"), false);
  assert.deepEqual(report.materialsUsed, []);
  assert.equal(
    report.materialsUsed.some((item) => /trap|washer/i.test(item)),
    false,
  );

  assert.ok(report.completedWork.some((item) => /cleared slow kitchen sink/i.test(item)));
  assert.ok(report.completedWork.some((item) => /snaked/i.test(item)));
  assert.ok(report.observations.some((item) => /P-trap washer looked worn/i.test(item)));

  for (const field of [
    "Customer name",
    "Service address",
    "Confirmed materials used",
    "Pricing / rate authorization",
  ]) {
    assert.ok(
      report.missingFields.includes(field),
      `missingFields should include ${field}`,
    );
  }

  assert.ok(report.uncertainties.some((item) => /need to check with dispatch/i.test(item)));
  assert.ok(report.followUpActions.some((item) => /left voicemail/i.test(item)));
  assert.ok(report.followUpActions.some((item) => /return to replace the trap/i.test(item)));

  assert.match(report.customerFollowUpDraft, /\[VERIFY: Customer name\]/);
  assert.match(report.customerFollowUpDraft, /\[VERIFY: Service address\]/);
  assert.equal(/\$\s?\d/.test(report.customerFollowUpDraft), false);
  assert.equal(/\$\s?\d/.test(report.structuredTextSummary), false);
  assert.equal(report.pricingNote, PRICING_FALLBACK);
});

test("contradictory shutoff note flags the leak conflict without inventing a quote", () => {
  const report = extractServiceReport(
    SYNTHETIC_FIXTURES["shutoff-valve-contradictory"].note,
  );

  assert.equal(report.customerName, "Samira Patel (Synthetic)");
  assert.equal(report.serviceAddress, "88 Maple Court (Synthetic)");
  assert.equal(report.contradictions.length, 1);
  assert.match(report.contradictions[0], /no leaks/i);
  assert.match(report.contradictions[0], /slow drip/i);

  assert.equal(report.materialsUsed.length, 2);
  assert.ok(report.materialsUsed.some((item) => /angle stop/i.test(item)));
  assert.ok(report.materialsUsed.some((item) => /braided supply line/i.test(item)));
  assert.equal(
    report.materialsUsed.some((item) => /toilet fill valve/i.test(item)),
    false,
  );
  assert.ok(report.followUpActions.some((item) => /toilet fill valve/i.test(item)));

  assert.equal(report.pricingNote, PRICING_FALLBACK);
  assert.match(
    report.customerFollowUpDraft,
    /\[BLOCKED: Resolve contradiction with technician before sending\]/,
  );
  assert.equal(/\$\s?\d/.test(report.customerFollowUpDraft), false);
  assert.equal(/\$\s?\d/.test(report.structuredTextSummary), false);
});

test("empty and whitespace notes return only explicit missing data", () => {
  for (const value of ["", "   ", "\n\t  \n"]) {
    const report = extractServiceReport(value);
    assert.equal(report.isEmpty, true);
    assert.equal(report.customerName, null);
    assert.equal(report.serviceAddress, null);
    assert.equal(report.equipmentOrArea, null);
    assert.equal(report.reportedIssue, null);
    assert.deepEqual(report.completedWork, []);
    assert.deepEqual(report.materialsUsed, []);
    assert.deepEqual(report.observations, []);
    assert.deepEqual(report.uncertainties, []);
    assert.deepEqual(report.contradictions, []);
    assert.deepEqual(report.followUpActions, []);
    assert.deepEqual(report.missingFields, [
      "Technician note",
      "Customer name",
      "Service address",
      "Completed work",
      "Pricing / rate authorization",
    ]);
    assert.equal(report.pricingNote, PRICING_FALLBACK);
    assert.equal(report.customerFollowUpDraft, "");
    assert.equal(report.structuredTextSummary, "");
  }

  assert.equal(extractServiceReport(undefined).isEmpty, true);
  assert.equal(extractServiceReport(null).isEmpty, true);
});

test("minimal fragments produce zero invented names, addresses, parts, or prices", () => {
  const symptomOnly = extractServiceReport(
    "Tenant left a message about a dripping faucet.",
  );
  assert.equal(symptomOnly.customerName, null);
  assert.equal(symptomOnly.serviceAddress, null);
  assert.equal(symptomOnly.equipmentOrArea, null);
  assert.match(symptomOnly.reportedIssue, /dripping faucet/i);
  assert.deepEqual(symptomOnly.completedWork, []);
  assert.deepEqual(symptomOnly.materialsUsed, []);
  assert.ok(symptomOnly.missingFields.includes("Customer name"));
  assert.ok(symptomOnly.missingFields.includes("Service address"));
  assert.ok(symptomOnly.missingFields.includes("Confirmed materials used"));
  assert.equal(/\$\s?\d/.test(symptomOnly.customerFollowUpDraft), false);

  const labeledFragment = extractServiceReport(
    "Customer: Alex Doe\nWork: Tightened the packing nut.",
  );
  assert.equal(labeledFragment.customerName, "Alex Doe");
  assert.equal(labeledFragment.serviceAddress, null);
  assert.equal(labeledFragment.reportedIssue, null);
  assert.deepEqual(labeledFragment.materialsUsed, []);
  assert.deepEqual(labeledFragment.completedWork, ["Tightened the packing nut"]);
  assert.match(labeledFragment.customerFollowUpDraft, /\[VERIFY: Service address\]/);
  assert.equal(/\$\s?\d/.test(labeledFragment.customerFollowUpDraft), false);
});

test("explicit dollar amounts are flagged for office verification, never adopted", () => {
  const report = extractServiceReport(
    "Customer: Pat Example\nIssue: Leaking hose bib.\nWork: Replaced the hose bib.\nThe customer was quoted $450 or $0.45 for parts.",
  );
  assert.match(report.pricingNote, /\$450/);
  assert.match(report.pricingNote, /\$0\.45/);
  assert.match(report.pricingNote, /verify office rate/i);
  assert.equal(report.missingFields.includes("Pricing / rate authorization"), false);
  assert.equal(/\$\s?\d/.test(report.customerFollowUpDraft), false);
});


function parseSelector(selector) {
  const trimmed = selector.trim();
  const id = trimmed.match(/^#([A-Za-z0-9_-]+)$/);
  if (id) {
    return (element) => element.attrs.id === id[1];
  }
  const attr = trimmed.match(
    /^(?:([A-Za-z][A-Za-z0-9-]*))?\[([A-Za-z0-9_-]+)(?:='([^']*)')?\]$/,
  );
  if (attr) {
    const tag = attr[1] ? attr[1].toUpperCase() : null;
    const name = attr[2];
    const value = attr[3];
    return (element) =>
      (!tag || element.tagName === tag) &&
      Object.prototype.hasOwnProperty.call(element.attrs, name) &&
      (value === undefined || String(element.attrs[name]) === value);
  }
  throw new Error(`Unsupported selector in test harness: ${selector}`);
}

function createDemoDom() {
  const doc = {
    elements: [],
    createElement(tagName) {
      const element = {
        tagName: tagName.toUpperCase(),
        ownerDocument: doc,
        attrs: {},
        children: [],
        listeners: new Map(),
        textContent: "",
        value: "",
        checked: false,
        hidden: false,
        disabled: false,
        className: "",
        get firstChild() {
          return this.children[0] ?? null;
        },
        getAttribute(name) {
          return Object.prototype.hasOwnProperty.call(this.attrs, name)
            ? this.attrs[name]
            : null;
        },
        setAttribute(name, value) {
          this.attrs[name] = String(value);
        },
        removeAttribute(name) {
          delete this.attrs[name];
        },
        appendChild(child) {
          this.children.push(child);
          return child;
        },
        removeChild(child) {
          const index = this.children.indexOf(child);
          if (index !== -1) {
            this.children.splice(index, 1);
          }
          return child;
        },
        addEventListener(type, handler) {
          if (!this.listeners.has(type)) {
            this.listeners.set(type, []);
          }
          this.listeners.get(type).push(handler);
        },
        dispatchEvent(type) {
          for (const handler of this.listeners.get(type) ?? []) {
            handler({ type, preventDefault() {} });
          }
        },
        matches(selector) {
          return parseSelector(selector)(this);
        },
        querySelector(selector) {
          return doc.elements.find((element) => element.matches(selector)) ?? null;
        },
        querySelectorAll(selector) {
          return doc.elements.filter((element) => element.matches(selector));
        },
      };
      doc.elements.push(element);
      return element;
    },
  };

  doc.querySelector = (selector) =>
    doc.elements.find((element) => element.matches(selector)) ?? null;
  doc.querySelectorAll = (selector) =>
    doc.elements.filter((element) => element.matches(selector));

  const create = (tagName, attrs = {}) => {
    const element = doc.createElement(tagName);
    Object.assign(element.attrs, attrs);
    return element;
  };

  const root = create("section", { id: "plumber-demo-root" });
  create("textarea", { id: "technician-note" });
  create("p", { id: "note-error" });
  create("div", { "data-contradiction-box": "" });

  for (const key of Object.keys(SYNTHETIC_FIXTURES)) {
    create("button", { "data-fixture": key });
  }
  create("button", { "data-action": "clear-note" });

  for (const name of [
    "contradictions",
    "completed-work",
    "materials-used",
    "observations",
    "uncertainties",
    "follow-up-actions",
    "missing-fields",
  ]) {
    create("ul", { "data-list": name });
  }

  for (const name of [
    "customer-name",
    "service-address",
    "equipment-area",
    "reported-issue",
    "pricing-note",
    "customer-followup",
  ]) {
    create("span", { "data-draft": name });
  }

  for (const id of [
    "confirm-facts",
    "confirm-unknowns",
    "confirm-manual-send",
    "confirm-contradictions",
  ]) {
    create("input", { id });
  }
  create("div", { id: "wrap-confirm-contradictions" });
  create("button", { id: "approve-draft-btn" });
  create("button", { id: "copy-report-btn" });
  create("button", { id: "copy-followup-btn" });

  for (const name of ["status-badge", "status-text", "copy-status"]) {
    create("span", { "data-approval": name });
  }

  const econForm = create("form", { id: "shop-economics-form" });
  for (const id of [
    "econ-calls",
    "econ-manual-min",
    "econ-review-min",
    "econ-hourly-rate",
    "econ-setup-hours",
    "econ-maint-hours",
    "econ-cost-per-call",
    "econ-platform-fee",
  ]) {
    create("input", { id });
    create("p", { id: `error-${id}` });
  }
  for (const name of [
    "verdict-badge",
    "verdict-summary",
    "net-hours-month",
    "gross-hours-month",
    "monthly-cash-cost",
    "first-year-total-cost",
    "first-year-net",
    "payback-months",
    "net-monthly-contribution",
    "formula-trace",
    "results-status",
  ]) {
    create("span", { "data-econ-output": name });
  }
  for (const key of ["two-truck-shop", "tiny-shop-not-worth-it"]) {
    create("button", { "data-econ-scenario": key });
  }
  create("button", { "data-econ-action": "reset" });

  return {
    doc,
    root,
    econForm,
    element(selector) {
      const element = doc.querySelector(selector);
      assert.ok(element, `missing element ${selector}`);
      return element;
    },
  };
}


test("approval gate blocks empty notes, unchecked boxes, and unresolved contradictions", () => {
  const allChecked = {
    facts: true,
    unknowns: true,
    manualSend: true,
    contradictionsResolved: false,
  };

  const empty = evaluateApprovalGate({
    isEmpty: true,
    contradictions: [],
    checks: allChecked,
  });
  assert.equal(empty.canApprove, false);
  assert.equal(empty.state, "blocked");
  assert.ok(empty.missingRequirements.includes("Non-empty technician note"));

  const noChecks = evaluateApprovalGate({
    isEmpty: false,
    contradictions: [],
    checks: {},
  });
  assert.equal(noChecks.canApprove, false);
  assert.equal(noChecks.state, "draft");
  assert.equal(noChecks.missingRequirements.length, 3);

  const partial = evaluateApprovalGate({
    isEmpty: false,
    contradictions: [],
    checks: { facts: true, unknowns: false, manualSend: false },
  });
  assert.equal(partial.canApprove, false);
  assert.equal(partial.state, "in-review");

  const conflicting = evaluateApprovalGate({
    isEmpty: false,
    contradictions: ["Leak status conflict"],
    checks: allChecked,
  });
  assert.equal(conflicting.canApprove, false);
  assert.equal(conflicting.state, "blocked");
  assert.ok(
    conflicting.missingRequirements.includes("Contradictions resolved with technician"),
  );

  const resolved = evaluateApprovalGate({
    isEmpty: false,
    contradictions: ["Leak status conflict"],
    checks: { ...allChecked, contradictionsResolved: true },
  });
  assert.equal(resolved.canApprove, true);
  assert.equal(resolved.state, "ready");
  assert.deepEqual(resolved.missingRequirements, []);

  const clean = evaluateApprovalGate({
    isEmpty: false,
    contradictions: [],
    checks: allChecked,
  });
  assert.equal(clean.canApprove, true);
  assert.equal(clean.state, "ready");
});

test("demo wiring requires explicit approval and a note edit revokes it", () => {
  const dom = createDemoDom();
  const app = initPlumberArtifact(dom.root);
  assert.ok(app);
  assert.ok(app.demo);

  const note = dom.element("#technician-note");
  const approve = dom.element("#approve-draft-btn");
  const copyReport = dom.element("#copy-report-btn");
  const copyFollowUp = dom.element("#copy-followup-btn");
  const statusBadge = dom.element("[data-approval='status-badge']");
  const customerDraft = dom.element("[data-draft='customer-name']");
  const addressDraft = dom.element("[data-draft='service-address']");
  const facts = dom.element("#confirm-facts");
  const unknowns = dom.element("#confirm-unknowns");
  const manualSend = dom.element("#confirm-manual-send");
  const contradictionWrap = dom.element("#wrap-confirm-contradictions");
  const contradictionConfirm = dom.element("#confirm-contradictions");

  const check = (box) => {
    box.checked = true;
    box.dispatchEvent("change");
  };

  note.value = SYNTHETIC_FIXTURES["water-heater-thermocouple"].note;
  note.dispatchEvent("input");
  assert.equal(app.demo.getReport().customerName, "Jordan Ellis (Synthetic)");
  assert.equal(approve.disabled, true);
  assert.equal(copyReport.disabled, true);
  assert.equal(copyFollowUp.disabled, true);

  approve.dispatchEvent("click");
  assert.equal(app.demo.isApproved(), false);

  check(facts);
  check(unknowns);
  check(manualSend);
  assert.equal(approve.disabled, false);
  approve.dispatchEvent("click");
  assert.equal(app.demo.isApproved(), true);
  assert.equal(statusBadge.getAttribute("data-approval-state"), "approved");
  assert.equal(copyReport.disabled, false);
  assert.equal(copyFollowUp.disabled, false);

  note.value = `${note.value}\nCustomer called back.`;
  note.dispatchEvent("input");
  assert.equal(app.demo.isApproved(), false);
  assert.equal(statusBadge.getAttribute("data-approval-state"), "draft");
  assert.equal(approve.disabled, true);
  assert.equal(copyReport.disabled, true);
  assert.equal(copyFollowUp.disabled, true);
  assert.equal(facts.checked, false);
  assert.equal(unknowns.checked, false);
  assert.equal(manualSend.checked, false);

  note.value = SYNTHETIC_FIXTURES["kitchen-drain-incomplete"].note;
  note.dispatchEvent("input");
  assert.equal(customerDraft.getAttribute("data-missing"), "true");
  assert.equal(addressDraft.getAttribute("data-missing"), "true");

  note.value = SYNTHETIC_FIXTURES["shutoff-valve-contradictory"].note;
  note.dispatchEvent("input");
  assert.equal(contradictionWrap.hidden, false);

  check(facts);
  check(unknowns);
  check(manualSend);
  assert.equal(approve.disabled, true);
  approve.dispatchEvent("click");
  assert.equal(app.demo.isApproved(), false);

  check(contradictionConfirm);
  assert.equal(approve.disabled, false);
  approve.dispatchEvent("click");
  assert.equal(app.demo.isApproved(), true);

  note.value = "";
  note.dispatchEvent("input");
  check(facts);
  check(unknowns);
  check(manualSend);
  assert.equal(approve.disabled, true);
  approve.dispatchEvent("click");
  assert.equal(app.demo.isApproved(), false);
});


test("economics form renders defaults, presets, reset, and inline errors", () => {
  const dom = createDemoDom();
  const app = initPlumberArtifact(dom.root);
  assert.ok(app);
  assert.ok(app.economics);

  const badge = dom.element("[data-econ-output='verdict-badge']");
  const net = dom.element("[data-econ-output='net-monthly-contribution']");
  const calls = dom.element("#econ-calls");
  const callsError = dom.element("#error-econ-calls");
  const form = dom.econForm;

  assert.equal(badge.textContent, "Pays back in Year 1");
  assert.equal(badge.getAttribute("data-verdict-state"), "positive");
  assert.equal(calls.value, "160");
  assert.match(net.textContent, /1,415\/mo/);
  assert.match(
    dom.element("[data-econ-output='net-hours-month']").textContent,
    /^\+22\.5 hrs\/mo$/,
  );
  assert.equal(
    dom.element("[data-econ-output='monthly-cash-cost']").textContent,
    "$47.80/mo",
  );

  dom
    .element("[data-econ-scenario='tiny-shop-not-worth-it']")
    .dispatchEvent("click");
  assert.equal(badge.textContent, "Does not pay back");
  assert.equal(badge.getAttribute("data-verdict-state"), "negative");
  assert.equal(calls.value, "30");

  dom.element("[data-econ-action='reset']").dispatchEvent("click");
  assert.equal(badge.textContent, "Pays back in Year 1");
  assert.equal(calls.value, "160");

  calls.value = "0";
  form.dispatchEvent("input");
  assert.equal(badge.textContent, "Check inputs");
  assert.equal(callsError.hidden, false);
  assert.match(callsError.textContent, /at least 1/);
});


test("default workflow economics matches methodology.md exactly", () => {
  const { valid, values, errors } = validateEconomicsInputs(ECON_DEFAULTS);
  assert.equal(valid, true);
  assert.deepEqual(errors, {});

  const result = calculateWorkflowEconomics(values);
  assert.equal(result.netMinutesSavedPerCall, 9);
  assert.equal(result.grossMonthlyHoursSaved, 24);
  assert.equal(result.netMonthlyHoursReclaimed, 22.5);
  closeTo(result.monthlyOperatingCashCost, 47.8);
  closeTo(result.annualOperatingCashCost, 573.6);
  assert.equal(result.setupCost, 780);
  assert.equal(result.annualMaintenanceHours, 18);
  assert.equal(result.annualMaintenanceCost, 1170);
  closeTo(result.firstYearTotalCost, 2523.6);
  assert.equal(result.annualGrossTimeValue, 18720);
  closeTo(result.firstYearNetValue, 16196.4);
  closeTo(result.netMonthlyContribution, 1414.7);
  closeTo(result.paybackMonths, 780 / 1414.7);
  closeTo(result.paybackMonths, 0.5513536438820952);
  assert.equal(result.verdict.state, "positive");
  assert.equal(result.verdict.label, "Pays back in Year 1");
});

test("two-truck scenario mirrors defaults and tiny shop is honestly negative", () => {
  assert.deepEqual(ECON_SCENARIOS["two-truck-shop"].inputs, ECON_DEFAULTS);

  const tiny = ECON_SCENARIOS["tiny-shop-not-worth-it"].inputs;
  const { valid, values } = validateEconomicsInputs(tiny);
  assert.equal(valid, true);

  const result = calculateWorkflowEconomics(values);
  assert.equal(result.grossMonthlyHoursSaved, 0.5);
  assert.ok(result.netMonthlyHoursReclaimed < 0);
  closeTo(result.netMonthlyHoursReclaimed, -1);
  closeTo(result.monthlyOperatingCashCost, 36.5);
  closeTo(result.netMonthlyContribution, -101.5);
  assert.ok(result.firstYearNetValue < 0);
  assert.equal(result.paybackMonths, null);
  assert.equal(result.verdict.state, "negative");
  assert.equal(result.verdict.label, "Does not pay back");
});

test("payback under 12 months holds exactly when Year 1 net value is non-negative", () => {
  const samples = [
    ECON_DEFAULTS,
    ECON_SCENARIOS["tiny-shop-not-worth-it"].inputs,
    { ...ECON_DEFAULTS, setupHours: 0 },
    { ...ECON_DEFAULTS, monthlyServiceCalls: 5 },
    { ...ECON_DEFAULTS, monthlyPlatformFee: 2000 },
    { ...ECON_DEFAULTS, manualDocMinutesPerCall: 0 },
    { ...ECON_DEFAULTS, monthlyMaintenanceHours: 0 },
    { ...ECON_DEFAULTS, hourlyLaborValue: 1 },
    { ...ECON_DEFAULTS, operatingCostPerCall: 20 },
    { ...ECON_DEFAULTS, setupHours: 500 },
  ];

  for (const raw of samples) {
    const { valid, values } = validateEconomicsInputs(raw);
    assert.equal(valid, true, JSON.stringify(raw));
    const result = calculateWorkflowEconomics(values);
    if (result.netMonthlyContribution > 0) {
      assert.equal(
        result.paybackMonths <= 12,
        result.firstYearNetValue >= 0,
        `invariant failed for ${JSON.stringify(raw)}`,
      );
    } else {
      assert.equal(result.paybackMonths, null);
    }
  }

  const freeSetup = calculateWorkflowEconomics({
    ...ECON_DEFAULTS,
    setupHours: 0,
  });
  assert.equal(freeSetup.paybackMonths, 0);
});


test("invalid economics inputs are rejected with field-specific errors", () => {
  const cases = [
    { monthlyServiceCalls: 0 },
    { monthlyServiceCalls: 1.5 },
    { monthlyServiceCalls: 10001 },
    { monthlyServiceCalls: "" },
    { manualDocMinutesPerCall: 121 },
    { aiReviewMinutesPerCall: -1 },
    { hourlyLaborValue: 0 },
    { setupHours: 501 },
    { monthlyMaintenanceHours: 201 },
    { operatingCostPerCall: 20.01 },
    { monthlyPlatformFee: 5001 },
    { monthlyServiceCalls: "not-a-number" },
  ];

  for (const override of cases) {
    const key = Object.keys(override)[0];
    const result = validateEconomicsInputs({ ...ECON_DEFAULTS, ...override });
    assert.equal(result.valid, false, `expected ${key} to be rejected`);
    assert.equal(typeof result.errors[key], "string");
    assert.ok(result.errors[key].length > 0);
  }

  for (const [key, spec] of Object.entries(ECON_INPUT_SPECS)) {
    const atMin = validateEconomicsInputs({ ...ECON_DEFAULTS, [key]: spec.min });
    assert.equal(atMin.valid, true, `${key} at min`);
    const atMax = validateEconomicsInputs({ ...ECON_DEFAULTS, [key]: spec.max });
    assert.equal(atMax.valid, true, `${key} at max`);
    if (spec.min > 0) {
      const belowMin = validateEconomicsInputs({
        ...ECON_DEFAULTS,
        [key]: spec.min - 1,
      });
      assert.equal(belowMin.valid, false, `${key} below min`);
    }
  }

  assert.deepEqual(
    Object.fromEntries(
      Object.entries(ECON_INPUT_SPECS).map(([key, spec]) => [
        key,
        [spec.min, spec.max, spec.integer],
      ]),
    ),
    {
      monthlyServiceCalls: [1, 10000, true],
      manualDocMinutesPerCall: [0, 120, false],
      aiReviewMinutesPerCall: [0, 120, false],
      hourlyLaborValue: [1, 500, false],
      setupHours: [0, 500, false],
      monthlyMaintenanceHours: [0, 200, false],
      operatingCostPerCall: [0, 20, false],
      monthlyPlatformFee: [0, 5000, false],
    },
  );
});


test("demo source has no network, storage, cookie, or unsafe DOM APIs", () => {
  const source = readFileSync(
    new URL("../artifacts/plumber-service-reports/demo.js", import.meta.url),
    "utf8",
  );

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
      `demo.js must not reference ${forbidden}`,
    );
  }

  assert.equal(/^\s*import\s/m.test(source), false);
  assert.match(source, /export const SYNTHETIC_FIXTURES/);
  assert.match(source, /export function extractServiceReport/);
  assert.match(source, /export function evaluateApprovalGate/);
  assert.match(source, /export const ECON_DEFAULTS/);
  assert.match(source, /export const ECON_SCENARIOS/);
  assert.match(source, /export const ECON_INPUT_SPECS/);
  assert.match(source, /export function validateEconomicsInputs/);
  assert.match(source, /export function calculateWorkflowEconomics/);
  assert.match(source, /export function initPlumberArtifact/);
});

