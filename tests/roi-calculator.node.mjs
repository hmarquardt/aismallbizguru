import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEFAULT_INPUTS,
  SCENARIOS,
  INPUT_SPECS,
  validateInputs,
  calculateSubscriptionRoi,
  formatCurrency,
  formatSignedCurrency,
  formatHours,
  formatPercent,
  formatPayback,
} from "../artifacts/ai-subscription-roi/calculator.js";

const closeTo = (actual, expected, epsilon = 1e-9) => {
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    `expected ${actual} to be within ${epsilon} of ${expected}`,
  );
};

test("DEFAULT_INPUTS match the documented illustrative defaults", () => {
  assert.deepEqual(DEFAULT_INPUTS, {
    annualSubscriptionPerSeat: 240,
    seats: 2,
    monthlyUsageCost: 15,
    hourlyValue: 65,
    setupHours: 8,
    monthlyMaintenanceHours: 1.5,
    expectedMonthlyHoursSaved: 6,
  });
});

test("default inputs produce the exact Year 1 model from methodology.md", () => {
  const { valid, values, errors } = validateInputs(DEFAULT_INPUTS);
  assert.equal(valid, true);
  assert.deepEqual(errors, {});

  const result = calculateSubscriptionRoi(values);

  assert.equal(result.annualSubscriptionCost, 480);
  assert.equal(result.annualUsageCost, 180);
  assert.equal(result.annualDirectSoftwareCost, 660);
  assert.equal(result.setupCost, 520);
  assert.equal(result.annualMaintenanceHours, 18);
  assert.equal(result.annualMaintenanceCost, 1170);
  assert.equal(result.firstYearTotalCost, 2350);
  assert.equal(result.annualGrossSavingsValue, 4680);
  assert.equal(result.firstYearNetValue, 2330);
  assert.equal(result.netMonthlyContribution, 237.5);
  assert.equal(result.ongoingMonthlyCashCost, 55);
  assert.equal(result.ongoingMonthlyTotalCost, 152.5);
  closeTo(result.paybackMonths, 520 / 237.5);
  closeTo(result.paybackMonths, 2.1894736842105265);
  closeTo(result.firstYearBreakEvenHoursTotal, 2350 / 65);
  closeTo(result.firstYearBreakEvenHoursPerMonth, 2350 / 65 / 12);
  closeTo(result.firstYearBreakEvenHoursPerWeek, 2350 / 65 / 52);
  closeTo(result.yearTwoBreakEvenHoursPerMonth, (660 / 65 + 18) / 12);
  closeTo(result.firstYearRoiPercent, (2330 / 2350) * 100);
  assert.equal(result.netMonthlyHoursSaved, 4.5);
  assert.equal(result.verdict.state, "positive");
  assert.equal(result.verdict.label, "Breaks even in Year 1");
});

test("cost shares are integer percentages that total 100", () => {
  const { values } = validateInputs(DEFAULT_INPUTS);
  const { costShares } = calculateSubscriptionRoi(values);

  assert.deepEqual(costShares, { software: 28, setup: 22, maintenance: 50 });
  for (const share of Object.values(costShares)) {
    assert.equal(Number.isInteger(share), true);
    assert.ok(share >= 0 && share <= 100);
  }
  assert.equal(
    costShares.software + costShares.setup + costShares.maintenance,
    100,
  );
});

test("solo-assistant scenario breaks even in Year 1", () => {
  const scenario = SCENARIOS["solo-assistant"];
  assert.equal(scenario.label, "Solo owner · Writing & admin assistant");

  const { valid, values } = validateInputs(scenario.inputs);
  assert.equal(valid, true);

  const result = calculateSubscriptionRoi(values);
  assert.equal(result.annualDirectSoftwareCost, 240);
  assert.equal(result.setupCost, 300);
  assert.equal(result.annualMaintenanceCost, 900);
  assert.equal(result.firstYearTotalCost, 1440);
  assert.equal(result.firstYearNetValue, 3060);
  assert.equal(result.netMonthlyContribution, 280);
  closeTo(result.paybackMonths, 300 / 280);
  assert.equal(result.verdict.state, "positive");
});

test("team-seats scenario pays back after Year 1 (caution)", () => {
  const scenario = SCENARIOS["team-seats"];
  assert.equal(scenario.label, "3-person office · Team AI seats");

  const { valid, values } = validateInputs(scenario.inputs);
  assert.equal(valid, true);

  const result = calculateSubscriptionRoi(values);
  assert.equal(result.annualSubscriptionCost, 1080);
  assert.equal(result.annualUsageCost, 360);
  assert.equal(result.annualDirectSoftwareCost, 1440);
  assert.equal(result.setupCost, 660);
  assert.equal(result.annualMaintenanceCost, 1980);
  assert.equal(result.firstYearTotalCost, 4080);
  assert.equal(result.annualGrossSavingsValue, 3960);
  assert.equal(result.firstYearNetValue, -120);
  assert.equal(result.netMonthlyContribution, 45);
  closeTo(result.paybackMonths, 660 / 45);
  assert.ok(result.paybackMonths > 12);
  // Positive run-rate but not recovered inside Year 1: caution, not negative.
  assert.equal(result.verdict.state, "caution");
});

test("tool-sprawl scenario never breaks even", () => {
  const scenario = SCENARIOS["tool-sprawl"];
  assert.equal(scenario.label, "Over-subscribed stack · Tool sprawl");

  const { valid, values } = validateInputs(scenario.inputs);
  assert.equal(valid, true);

  const result = calculateSubscriptionRoi(values);
  assert.equal(result.annualSubscriptionCost, 3000);
  assert.equal(result.annualUsageCost, 1200);
  assert.equal(result.annualDirectSoftwareCost, 4200);
  assert.equal(result.setupCost, 1000);
  assert.equal(result.annualMaintenanceHours, 72);
  assert.equal(result.annualMaintenanceCost, 3600);
  assert.equal(result.firstYearTotalCost, 8800);
  assert.equal(result.annualGrossSavingsValue, 3600);
  assert.equal(result.firstYearNetValue, -5200);
  assert.equal(result.netMonthlyContribution, -350);
  assert.equal(result.paybackMonths, null);
  assert.equal(result.verdict.state, "negative");
});

test("paybackMonths <= 12 exactly when firstYearNetValue >= 0", () => {
  const cases = [
    DEFAULT_INPUTS,
    ...Object.values(SCENARIOS).map((scenario) => scenario.inputs),
  ];

  for (const annualSubscriptionPerSeat of [0, 120, 240, 600, 1200]) {
    for (const seats of [1, 2, 5]) {
      for (const monthlyUsageCost of [0, 15, 100]) {
        for (const setupHours of [0, 2, 8, 20, 40]) {
          for (const monthlyMaintenanceHours of [0, 1.5, 6]) {
            for (const expectedMonthlyHoursSaved of [0, 6, 12, 30]) {
              cases.push({
                annualSubscriptionPerSeat,
                seats,
                monthlyUsageCost,
                hourlyValue: 65,
                setupHours,
                monthlyMaintenanceHours,
                expectedMonthlyHoursSaved,
              });
            }
          }
        }
      }
    }
  }

  for (const inputs of cases) {
    const { valid, values } = validateInputs(inputs);
    assert.equal(valid, true, JSON.stringify(inputs));

    const result = calculateSubscriptionRoi(values);
    if (result.netMonthlyContribution <= 0) {
      assert.equal(result.paybackMonths, null, JSON.stringify(inputs));
      continue;
    }

    if (result.paybackMonths <= 12) {
      assert.ok(
        result.firstYearNetValue >= 0,
        `payback ${result.paybackMonths} but net ${result.firstYearNetValue}`,
      );
    } else {
      assert.ok(
        result.firstYearNetValue < 0,
        `payback ${result.paybackMonths} but net ${result.firstYearNetValue}`,
      );
    }
  }
});


test("edge case: zero cost and zero savings is neutral", () => {
  const inputs = {
    annualSubscriptionPerSeat: 0,
    seats: 1,
    monthlyUsageCost: 0,
    hourlyValue: 65,
    setupHours: 0,
    monthlyMaintenanceHours: 0,
    expectedMonthlyHoursSaved: 0,
  };

  const { valid, values } = validateInputs(inputs);
  assert.equal(valid, true);

  const result = calculateSubscriptionRoi(values);
  assert.equal(result.firstYearTotalCost, 0);
  assert.equal(result.firstYearNetValue, 0);
  assert.equal(result.firstYearRoiPercent, null);
  assert.equal(result.paybackMonths, null);
  assert.deepEqual(result.costShares, {
    software: 0,
    setup: 0,
    maintenance: 0,
  });
  assert.equal(result.verdict.state, "neutral");
  assert.equal(result.verdict.label, "Zero cost & zero savings");
});

test("edge case: zero setup cost with positive contribution pays back immediately", () => {
  const inputs = {
    annualSubscriptionPerSeat: 0,
    seats: 1,
    monthlyUsageCost: 0,
    hourlyValue: 50,
    setupHours: 0,
    monthlyMaintenanceHours: 0,
    expectedMonthlyHoursSaved: 10,
  };

  const { valid, values } = validateInputs(inputs);
  assert.equal(valid, true);

  const result = calculateSubscriptionRoi(values);
  assert.equal(result.setupCost, 0);
  assert.equal(result.netMonthlyContribution, 500);
  assert.equal(result.paybackMonths, 0);
  assert.ok(result.firstYearNetValue > 0);
  assert.equal(result.verdict.state, "positive");
  assert.equal(formatPayback(result.paybackMonths), "Immediate");
});

test("edge case: maintenance exceeding saved hours never pays back", () => {
  const inputs = {
    annualSubscriptionPerSeat: 240,
    seats: 1,
    monthlyUsageCost: 0,
    hourlyValue: 50,
    setupHours: 0,
    monthlyMaintenanceHours: 10,
    expectedMonthlyHoursSaved: 2,
  };

  const { valid, values } = validateInputs(inputs);
  assert.equal(valid, true);

  const result = calculateSubscriptionRoi(values);
  assert.equal(result.annualGrossSavingsValue, 1200);
  assert.equal(result.annualMaintenanceCost, 6000);
  assert.equal(result.netMonthlyContribution, -420);
  assert.equal(result.netMonthlyHoursSaved, -8);
  assert.equal(result.paybackMonths, null);
  assert.equal(result.verdict.state, "negative");
  assert.equal(result.verdict.label, "Does not break even");
});


test("validation rejects empty, non-numeric, negative, fractional, and out-of-range values", () => {
  const valid = { ...DEFAULT_INPUTS };

  const empty = validateInputs({ ...valid, annualSubscriptionPerSeat: "" });
  assert.equal(empty.valid, false);
  assert.ok(empty.errors.annualSubscriptionPerSeat);
  assert.ok(Number.isNaN(empty.values.annualSubscriptionPerSeat));

  const missing = validateInputs({ ...valid, seats: undefined });
  assert.equal(missing.valid, false);
  assert.ok(missing.errors.seats);

  const nan = validateInputs({ ...valid, monthlyUsageCost: "not-a-number" });
  assert.equal(nan.valid, false);
  assert.ok(nan.errors.monthlyUsageCost);
  assert.ok(Number.isNaN(nan.values.monthlyUsageCost));

  const infinity = validateInputs({ ...valid, setupHours: Infinity });
  assert.equal(infinity.valid, false);
  assert.ok(infinity.errors.setupHours);

  const negative = validateInputs({ ...valid, monthlyMaintenanceHours: -1 });
  assert.equal(negative.valid, false);
  assert.ok(negative.errors.monthlyMaintenanceHours);

  const zeroHourlyValue = validateInputs({ ...valid, hourlyValue: 0 });
  assert.equal(zeroHourlyValue.valid, false);
  assert.ok(zeroHourlyValue.errors.hourlyValue);

  const fractionalSeats = validateInputs({ ...valid, seats: 2.5 });
  assert.equal(fractionalSeats.valid, false);
  assert.match(fractionalSeats.errors.seats, /whole number/i);

  const tooHigh = validateInputs({ ...valid, annualSubscriptionPerSeat: 100001 });
  assert.equal(tooHigh.valid, false);
  assert.ok(tooHigh.errors.annualSubscriptionPerSeat);

  const tooManySeats = validateInputs({ ...valid, seats: 501 });
  assert.equal(tooManySeats.valid, false);
  assert.ok(tooManySeats.errors.seats);

  const tooLow = validateInputs({ ...valid, hourlyValue: 0.5 });
  assert.equal(tooLow.valid, false);
  assert.ok(tooLow.errors.hourlyValue);
});

test("validation accepts numeric strings and respects every documented bound", () => {
  const asStrings = Object.fromEntries(
    Object.entries(DEFAULT_INPUTS).map(([key, value]) => [key, String(value)]),
  );
  const parsed = validateInputs(asStrings);
  assert.equal(parsed.valid, true);
  assert.deepEqual(parsed.values, DEFAULT_INPUTS);

  for (const [key, spec] of Object.entries(INPUT_SPECS)) {
    const atMin = validateInputs({ ...DEFAULT_INPUTS, [key]: spec.min });
    assert.equal(atMin.valid, true, `${key} at min`);

    const atMax = validateInputs({ ...DEFAULT_INPUTS, [key]: spec.max });
    assert.equal(atMax.valid, true, `${key} at max`);

    const justAboveMax = validateInputs({
      ...DEFAULT_INPUTS,
      [key]: spec.max + 1,
    });
    assert.equal(justAboveMax.valid, false, `${key} above max`);

    if (spec.min > 0) {
      const justBelowMin = validateInputs({
        ...DEFAULT_INPUTS,
        [key]: spec.min - 1,
      });
      assert.equal(justBelowMin.valid, false, `${key} below min`);
    }
  }

  assert.deepEqual(
    {
      annualSubscriptionPerSeat: [
        INPUT_SPECS.annualSubscriptionPerSeat.min,
        INPUT_SPECS.annualSubscriptionPerSeat.max,
      ],
      seats: [INPUT_SPECS.seats.min, INPUT_SPECS.seats.max],
      monthlyUsageCost: [
        INPUT_SPECS.monthlyUsageCost.min,
        INPUT_SPECS.monthlyUsageCost.max,
      ],
      hourlyValue: [INPUT_SPECS.hourlyValue.min, INPUT_SPECS.hourlyValue.max],
      setupHours: [INPUT_SPECS.setupHours.min, INPUT_SPECS.setupHours.max],
      monthlyMaintenanceHours: [
        INPUT_SPECS.monthlyMaintenanceHours.min,
        INPUT_SPECS.monthlyMaintenanceHours.max,
      ],
      expectedMonthlyHoursSaved: [
        INPUT_SPECS.expectedMonthlyHoursSaved.min,
        INPUT_SPECS.expectedMonthlyHoursSaved.max,
      ],
    },
    {
      annualSubscriptionPerSeat: [0, 100000],
      seats: [1, 500],
      monthlyUsageCost: [0, 50000],
      hourlyValue: [1, 2000],
      setupHours: [0, 2000],
      monthlyMaintenanceHours: [0, 500],
      expectedMonthlyHoursSaved: [0, 5000],
    },
  );
});

test("formatters present signed values and handle null payback", () => {
  assert.equal(formatCurrency(2350), "$2,350");
  assert.equal(formatCurrency(152.5), "$153");
  assert.equal(formatCurrency(null), "—");
  assert.equal(formatSignedCurrency(2330), "+$2,330");
  assert.equal(formatSignedCurrency(-120), "-$120");
  assert.equal(formatSignedCurrency(0), "$0");
  assert.equal(formatHours(3.0128), "3.0 hrs");
  assert.equal(formatPercent(99.1489), "+99.1%");
  assert.equal(formatPercent(-50), "-50.0%");
  assert.equal(formatPercent(null), "—");
  assert.equal(formatPayback(null), "Never");
  assert.equal(formatPayback(0), "Immediate");
  assert.equal(formatPayback(2.1895), "2.2 months");
});

test("calculator source performs no network, cookie, or storage access", () => {
  const source = readFileSync(
    new URL("../artifacts/ai-subscription-roi/calculator.js", import.meta.url),
    "utf8",
  );

  for (const forbidden of [
    "fetch(",
    "XMLHttpRequest",
    "sendBeacon",
    "localStorage",
    "sessionStorage",
    "document.cookie",
  ]) {
    assert.equal(
      source.includes(forbidden),
      false,
      `calculator.js must not reference ${forbidden}`,
    );
  }

  assert.match(source, /export const DEFAULT_INPUTS/);
  assert.match(source, /export function validateInputs/);
  assert.match(source, /export function calculateSubscriptionRoi/);
  assert.match(source, /export function initCalculator/);
});

