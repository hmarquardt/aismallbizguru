import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEFAULT_INPUTS,
  SCENARIOS,
  INPUT_SPECS,
  EVALUATION_MODES,
  validateInputs,
  calculateModelRouting,
  formatUsd,
  formatSignedUsd,
  formatUnitUsd,
  formatPercent,
  formatCount,
  initCalculator,
} from "../artifacts/model-routing-economics/calculator.js";

const CALCULATOR_PATH = new URL(
  "../artifacts/model-routing-economics/calculator.js",
  import.meta.url,
);

const closeTo = (actual, expected, epsilon = 1e-9) => {
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    `expected ${actual} to be within ${epsilon} of ${expected}`,
  );
};

const valuesFrom = (overrides = {}) => {
  const { valid, values, errors } = validateInputs({
    ...DEFAULT_INPUTS,
    ...overrides,
  });
  assert.equal(valid, true, JSON.stringify(errors));
  assert.deepEqual(errors, {});
  return values;
};

const SENSITIVITY_RATES = [0, 15, 30, 50, 75];

test("DEFAULT_INPUTS match the documented illustrative defaults", () => {
  assert.deepEqual(DEFAULT_INPUTS, {
    monthlyTasks: 10000,
    cheapCostPerAttempt: 0.002,
    premiumCostPerAttempt: 0.03,
    evaluationMode: "external-verifier",
    verifierCostPerTask: 0.0005,
    escalationRatePercent: 20,
    cheapRetryRatePercent: 10,
    premiumRetryRatePercent: 2,
    premiumErrorRatePercent: 2,
    cheapAcceptedErrorRatePercent: 2.5,
    selfEvalExtraErrorPercent: 6,
    humanCorrectionCostPerError: 4,
  });
  assert.deepEqual(EVALUATION_MODES, ["external-verifier", "self-escalation"]);
});

test("INPUT_SPECS expose the methodology bounds for every numeric input", () => {
  const bounds = {
    monthlyTasks: [1, 10000000, true],
    cheapCostPerAttempt: [0, 10, false],
    premiumCostPerAttempt: [0, 50, false],
    verifierCostPerTask: [0, 10, false],
    escalationRatePercent: [0, 100, false],
    cheapRetryRatePercent: [0, 200, false],
    premiumRetryRatePercent: [0, 200, false],
    premiumErrorRatePercent: [0, 100, false],
    cheapAcceptedErrorRatePercent: [0, 100, false],
    selfEvalExtraErrorPercent: [0, 100, false],
    humanCorrectionCostPerError: [0, 1000, false],
  };

  assert.deepEqual(Object.keys(INPUT_SPECS).sort(), Object.keys(bounds).sort());
  for (const [key, [min, max, integer]] of Object.entries(bounds)) {
    assert.equal(INPUT_SPECS[key].min, min, key);
    assert.equal(INPUT_SPECS[key].max, max, key);
    assert.equal(INPUT_SPECS[key].integer, integer, key);
    assert.equal(typeof INPUT_SPECS[key].label, "string");
  }
});

test("default inputs reproduce the exact monthly model from methodology.md", () => {
  const values = valuesFrom();
  const result = calculateModelRouting(values);

  assert.equal(result.effectiveVerifierCostPerTask, 0.0005);
  assert.equal(result.effectiveCheapErrorRate, 0.025);
  assert.equal(result.effectiveCheapErrorRatePercent, 2.5);

  // Strategy A — premium-only.
  assert.equal(result.premiumOnlyAttempts, 10200);
  assert.equal(result.premiumOnlyModelCost, 306);
  assert.equal(result.premiumOnlyFailedTasks, 200);
  assert.equal(result.premiumOnlyCorrectTasks, 9800);
  assert.equal(result.premiumOnlyHumanCost, 800);
  assert.equal(result.premiumOnlyTotalCost, 1106);
  assert.equal(result.premiumOnlyCostPerTask, 0.1106);
  closeTo(result.premiumOnlyCostPerCorrectTask, 1106 / 9800);
  assert.equal(result.premiumOnlyAccuracyPercent, 98);

  // Strategy B — cheap-first with escalation.
  assert.equal(result.routedCheapAttempts, 11000);
  assert.equal(result.routedCheapModelCost, 22);
  assert.equal(result.routedVerifierCost, 5);
  assert.equal(result.escalatedTasks, 2000);
  assert.equal(result.acceptedOnCheapTasks, 8000);
  assert.equal(result.routedPremiumAttempts, 2040);
  assert.equal(result.routedPremiumModelCost, 61.2);
  assert.equal(result.routedModelAndVerifierCost, 88.2);
  assert.equal(result.routedCheapFailedTasks, 200);
  assert.equal(result.routedEscalatedFailedTasks, 40);
  assert.equal(result.routedFailedTasks, 240);
  assert.equal(result.routedCorrectTasks, 9760);
  assert.equal(result.routedEffectiveErrorRate, 0.024);
  assert.equal(result.routedAccuracyPercent, 97.6);
  assert.equal(result.routedHumanCost, 960);
  assert.equal(result.routedTotalCost, 1048.2);
  assert.equal(result.routedCostPerTask, 0.10482);
  closeTo(result.routedCostPerCorrectTask, 1048.2 / 9760);

  // Comparison.
  assert.equal(result.monthlyModelSpendSavings, 217.8);
  assert.equal(result.monthlyTotalCostSavings, 57.8);
  assert.equal(result.annualTotalCostSavings, 693.6);
  assert.equal(result.qualityGapPercentPoints, -0.4);
  closeTo(result.costPerCorrectTaskDelta, 1106 / 9800 - 1048.2 / 9760);
  assert.equal(result.isTokenSavingsTrap, false);

  assert.equal(result.verdict.state, "positive");
  assert.equal(result.verdict.label, "Cheap-first routing wins");
  assert.equal(typeof result.verdict.summary, "string");
  assert.ok(result.verdict.summary.length > 0);
});

test("default inputs reproduce every documented break-even threshold", () => {
  const result = calculateModelRouting(valuesFrom());

  const premiumUnit = 1.02 * 0.03;
  const cheapUnit = 1.1 * 0.002 + 0.0005;
  closeTo(
    result.apiBreakEvenEscalationPercent,
    100 * (1 - cheapUnit / premiumUnit),
  );

  const deltaAt0 = cheapUnit + (0.025 - 0.02) * 4 - premiumUnit;
  const deltaAt1 = cheapUnit;
  closeTo(
    result.totalCostBreakEvenEscalationPercent,
    (-deltaAt0 / (deltaAt1 - deltaAt0)) * 100,
  );

  closeTo(
    result.maxCheapErrorRatePercent,
    (0.02 + (0.8 * premiumUnit - cheapUnit) / (0.8 * 4)) * 100,
  );
});

test("switching to self-escalation adds the documented silent-error penalty", () => {
  const external = calculateModelRouting(valuesFrom());
  const selfGraded = calculateModelRouting(
    valuesFrom({ evaluationMode: "self-escalation" }),
  );

  // The verifier no longer catches misses, so the base rate grows by the add-on.
  assert.equal(selfGraded.effectiveVerifierCostPerTask, 0);
  assert.equal(selfGraded.effectiveCheapErrorRate, 0.085);
  assert.equal(selfGraded.effectiveCheapErrorRatePercent, 8.5);

  assert.equal(selfGraded.routedCheapFailedTasks, 680);
  assert.equal(selfGraded.routedFailedTasks, 720);
  assert.equal(selfGraded.routedCorrectTasks, 9280);
  assert.equal(selfGraded.routedAccuracyPercent, 92.8);
  assert.equal(selfGraded.routedHumanCost, 2880);
  // Self-grading drops the $5 external verifier bill to $0 while adding $1,920 in cleanup.
  assert.equal(selfGraded.routedVerifierCost, 0);
  assert.equal(selfGraded.routedModelAndVerifierCost, 83.2);
  assert.equal(selfGraded.routedTotalCost, 2963.2);

  assert.equal(selfGraded.monthlyModelSpendSavings, 222.8);
  assert.equal(selfGraded.monthlyTotalCostSavings, -1857.2);
  assert.equal(
    selfGraded.monthlyTotalCostSavings,
    external.monthlyTotalCostSavings - 1915,
  );

  assert.equal(selfGraded.isTokenSavingsTrap, true);
  assert.equal(selfGraded.verdict.state, "negative");
  assert.equal(
    selfGraded.verdict.label,
    "Token-savings trap \u00b7 Premium-only wins",
  );
});

test("the three preset scenarios land on their documented verdicts", () => {
  const routing = calculateModelRouting(
    validateInputs(SCENARIOS["verified-routing-wins"].inputs).values,
  );
  assert.equal(routing.verdict.state, "positive");
  assert.equal(routing.isTokenSavingsTrap, false);
  closeTo(routing.monthlyTotalCostSavings, 177.625);
  assert.ok(routing.qualityGapPercentPoints > -1);

  const selfGrading = calculateModelRouting(
    validateInputs(SCENARIOS["self-grading-trap"].inputs).values,
  );
  assert.equal(selfGrading.verdict.state, "negative");
  assert.equal(selfGrading.isTokenSavingsTrap, true);
  closeTo(selfGrading.monthlyTotalCostSavings, -5971.45);
  assert.ok(selfGrading.monthlyModelSpendSavings > 0);

  const contract = calculateModelRouting(
    validateInputs(SCENARIOS["high-escalation-overhead"].inputs).values,
  );
  assert.equal(contract.verdict.state, "negative");
  closeTo(contract.monthlyTotalCostSavings, -516.1);

  for (const scenario of Object.values(SCENARIOS)) {
    assert.equal(typeof scenario.label, "string");
    const { valid, errors } = validateInputs(scenario.inputs);
    assert.equal(valid, true, JSON.stringify(errors));
  }
});

const ESCALATION_GRID = [0, 5, 10, 20, 35, 50, 65, 80, 95, 100];

const BREAK_EVEN_INPUTS = [
  {
    cheapCostPerAttempt: 0.001,
    premiumCostPerAttempt: 0.05,
    verifierCostPerTask: 0.0002,
    cheapRetryRatePercent: 5,
    premiumRetryRatePercent: 1,
    cheapAcceptedErrorRatePercent: 1.5,
    premiumErrorRatePercent: 1,
    humanCorrectionCostPerError: 5,
  },
  {
    cheapCostPerAttempt: 0.004,
    premiumCostPerAttempt: 0.03,
    verifierCostPerTask: 0.001,
    cheapRetryRatePercent: 12,
    premiumRetryRatePercent: 3,
    cheapAcceptedErrorRatePercent: 2,
    premiumErrorRatePercent: 3,
    humanCorrectionCostPerError: 4,
  },
  {
    cheapCostPerAttempt: 0.002,
    premiumCostPerAttempt: 0.012,
    verifierCostPerTask: 0.0004,
    cheapRetryRatePercent: 20,
    premiumRetryRatePercent: 5,
    cheapAcceptedErrorRatePercent: 2,
    premiumErrorRatePercent: 4,
    humanCorrectionCostPerError: 30,
  },
  {
    cheapCostPerAttempt: 0.0008,
    premiumCostPerAttempt: 0.05,
    verifierCostPerTask: 0.0001,
    cheapRetryRatePercent: 0,
    premiumRetryRatePercent: 0,
    cheapAcceptedErrorRatePercent: 0.5,
    premiumErrorRatePercent: 0.5,
    humanCorrectionCostPerError: 8,
  },
];

test("total-cost break-even escalation is the exact point where routing ties", () => {
  let checkedInterior = 0;

  for (const overrides of BREAK_EVEN_INPUTS) {
    const base = valuesFrom(overrides);
    const breakEven = calculateModelRouting({
      ...base,
      escalationRatePercent: 0,
    }).totalCostBreakEvenEscalationPercent;

    assert.equal(typeof breakEven, "number");
    assert.ok(breakEven > 0 && breakEven < 100, `break-even ${breakEven}`);
    checkedInterior += 1;

    for (const escalationRatePercent of ESCALATION_GRID) {
      const result = calculateModelRouting({
        ...base,
        escalationRatePercent,
      });
      if (escalationRatePercent <= breakEven) {
        assert.ok(
          result.monthlyTotalCostSavings >= -1e-6,
          `${escalationRatePercent}% <= ${breakEven}% should not lose money: ${result.monthlyTotalCostSavings}`,
        );
      } else {
        assert.ok(
          result.monthlyTotalCostSavings <= 1e-6,
          `${escalationRatePercent}% > ${breakEven}% should not save money: ${result.monthlyTotalCostSavings}`,
        );
      }
    }

    const atBreakEven = calculateModelRouting({
      ...base,
      escalationRatePercent: breakEven,
    });
    closeTo(atBreakEven.monthlyTotalCostSavings, 0, 1e-6);
  }

  assert.ok(checkedInterior >= 3);
});

test("max tolerable cheap error rate is where routing margin reaches zero", () => {
  let checked = 0;

  for (const overrides of BREAK_EVEN_INPUTS) {
    const base = valuesFrom(overrides);
    const maxRate = calculateModelRouting({
      ...base,
      escalationRatePercent: 20,
    }).maxCheapErrorRatePercent;

    if (maxRate === null || maxRate <= 0 || maxRate > 100) {
      continue;
    }

    const atMax = calculateModelRouting({
      ...base,
      escalationRatePercent: 20,
      cheapAcceptedErrorRatePercent: maxRate,
    });

    closeTo(atMax.effectiveCheapErrorRatePercent, maxRate, 1e-9);
    closeTo(atMax.monthlyTotalCostSavings, 0, 1e-6);
    checked += 1;
  }

  assert.ok(checked >= 2, `expected at least 2 interior max rates, saw ${checked}`);

  const zeroHuman = calculateModelRouting(
    valuesFrom({ humanCorrectionCostPerError: 0 }),
  );
  assert.equal(zeroHuman.maxCheapErrorRatePercent, null);

  const fullyEscalated = calculateModelRouting(
    valuesFrom({ escalationRatePercent: 100 }),
  );
  assert.equal(fullyEscalated.maxCheapErrorRatePercent, null);
});

test("sensitivity rows match direct runs at 0/15/30/50/75 percent escalation", () => {
  const values = valuesFrom();
  const result = calculateModelRouting(values);

  assert.equal(result.sensitivityRows.length, 5);
  assert.deepEqual(
    result.sensitivityRows.map((row) => row.escalationRatePercent),
    SENSITIVITY_RATES,
  );

  for (const row of result.sensitivityRows) {
    const direct = calculateModelRouting({
      ...values,
      escalationRatePercent: row.escalationRatePercent,
    });

    assert.equal(row.routedModelAndVerifierCost, direct.routedModelAndVerifierCost);
    assert.equal(row.routedHumanCost, direct.routedHumanCost);
    assert.equal(row.routedTotalCost, direct.routedTotalCost);
    assert.equal(row.routedCostPerCorrectTask, direct.routedCostPerCorrectTask);
    assert.equal(row.routedAccuracyPercent, direct.routedAccuracyPercent);
    assert.equal(row.monthlyTotalCostSavings, direct.monthlyTotalCostSavings);
    assert.equal(
      row.winner,
      direct.monthlyTotalCostSavings > 0.005
        ? "routing"
        : direct.monthlyTotalCostSavings < -0.005
          ? "premium"
          : "tie",
    );
  }

  assert.equal(result.sensitivityRows[0].routedTotalCost, 1027);
  assert.equal(result.sensitivityRows[0].winner, "routing");
  assert.equal(result.sensitivityRows[4].routedTotalCost, 1106.5);
  assert.equal(result.sensitivityRows[4].winner, "premium");
});

test("edge cases: escalation extremes, total failure, and free fixes", () => {
  const none = calculateModelRouting(valuesFrom({ escalationRatePercent: 0 }));
  assert.equal(none.escalatedTasks, 0);
  assert.equal(none.acceptedOnCheapTasks, 10000);
  assert.equal(none.routedPremiumModelCost, 0);
  assert.equal(none.routedModelAndVerifierCost, 27);
  assert.equal(none.routedFailedTasks, 250);
  assert.equal(none.monthlyTotalCostSavings, 79);
  assert.equal(none.verdict.state, "positive");

  const all = calculateModelRouting(valuesFrom({ escalationRatePercent: 100 }));
  assert.equal(all.escalatedTasks, 10000);
  assert.equal(all.acceptedOnCheapTasks, 0);
  assert.equal(all.routedCheapFailedTasks, 0);
  assert.equal(all.routedPremiumAttempts, all.premiumOnlyAttempts);
  assert.equal(all.routedFailedTasks, all.premiumOnlyFailedTasks);
  // Every task pays the cheap attempt plus the check before the premium call.
  closeTo(all.monthlyTotalCostSavings, -(all.routedCheapModelCost + all.routedVerifierCost));
  assert.equal(all.monthlyTotalCostSavings, -27);
  assert.equal(all.verdict.state, "negative");

  const doomed = calculateModelRouting(
    valuesFrom({
      premiumErrorRatePercent: 100,
      cheapAcceptedErrorRatePercent: 100,
    }),
  );
  assert.equal(doomed.premiumOnlyCorrectTasks, 0);
  assert.equal(doomed.routedCorrectTasks, 0);
  assert.equal(doomed.premiumOnlyCostPerCorrectTask, null);
  assert.equal(doomed.routedCostPerCorrectTask, null);
  assert.equal(doomed.costPerCorrectTaskDelta, null);
  assert.equal(doomed.verdict.state, "neutral");
  assert.equal(doomed.verdict.label, "No correct outputs modeled");

  const freeFixes = calculateModelRouting(
    valuesFrom({ humanCorrectionCostPerError: 0 }),
  );
  assert.equal(freeFixes.premiumOnlyHumanCost, 0);
  assert.equal(freeFixes.routedHumanCost, 0);
  assert.equal(freeFixes.routedTotalCost, 88.2);
  assert.equal(freeFixes.monthlyTotalCostSavings, 217.8);
  assert.equal(freeFixes.annualTotalCostSavings, 2613.6);
  assert.equal(freeFixes.maxCheapErrorRatePercent, null);
  assert.equal(freeFixes.verdict.state, "positive");
  assert.equal(freeFixes.sensitivityRows[0].routedHumanCost, 0);

  const quietQualityDrop = calculateModelRouting(
    valuesFrom({
      humanCorrectionCostPerError: 0,
      cheapAcceptedErrorRatePercent: 20,
      premiumErrorRatePercent: 1,
      escalationRatePercent: 10,
    }),
  );
  assert.ok(quietQualityDrop.monthlyTotalCostSavings > 0);
  assert.ok(quietQualityDrop.qualityGapPercentPoints < -1);
  assert.equal(quietQualityDrop.verdict.state, "caution");
  assert.equal(
    quietQualityDrop.verdict.label,
    "Routing saves money, check quality drop",
  );

  const breakEven = calculateModelRouting(valuesFrom()).totalCostBreakEvenEscalationPercent;
  const atBreakEven = calculateModelRouting(
    valuesFrom({ escalationRatePercent: breakEven }),
  );
  assert.equal(atBreakEven.verdict.state, "neutral");
  assert.equal(atBreakEven.verdict.label, "Roughly break-even");
});

test("invalid inputs are rejected field by field", () => {
  const cases = [
    ["empty", { monthlyTasks: "" }, "monthlyTasks"],
    ["whitespace", { cheapCostPerAttempt: "   " }, "cheapCostPerAttempt"],
    ["negative", { premiumCostPerAttempt: -0.01 }, "premiumCostPerAttempt"],
    ["fractional tasks", { monthlyTasks: 1000.5 }, "monthlyTasks"],
    ["zero tasks", { monthlyTasks: 0 }, "monthlyTasks"],
    ["escalation over 100", { escalationRatePercent: 101 }, "escalationRatePercent"],
    ["retry over 200", { cheapRetryRatePercent: 200.5 }, "cheapRetryRatePercent"],
    ["human cost over 1000", { humanCorrectionCostPerError: 1000.5 }, "humanCorrectionCostPerError"],
    ["NaN", { verifierCostPerTask: Number.NaN }, "verifierCostPerTask"],
    ["Infinity", { selfEvalExtraErrorPercent: Number.POSITIVE_INFINITY }, "selfEvalExtraErrorPercent"],
    ["bad mode", { evaluationMode: "auto-route" }, "evaluationMode"],
    ["empty mode", { evaluationMode: "" }, "evaluationMode"],
  ];

  for (const [name, override, key] of cases) {
    const { valid, errors, values } = validateInputs({
      ...DEFAULT_INPUTS,
      ...override,
    });
    assert.equal(valid, false, name);
    assert.equal(typeof errors[key], "string", name);
    assert.ok(errors[key].length > 0, name);
    if (key === "evaluationMode") {
      assert.equal(values.evaluationMode, override.evaluationMode, name);
    } else {
      assert.equal(Object.hasOwn(values, key), true, name);
      assert.equal(typeof values[key], "number", name);
    }
  }

  const { evaluationMode: _mode, ...withoutMode } = DEFAULT_INPUTS;
  const missing = validateInputs(withoutMode);
  assert.equal(missing.valid, false);
  assert.ok(missing.errors.evaluationMode);

  assert.equal(validateInputs(null).valid, false);
  assert.equal(validateInputs({}).valid, false);
  assert.ok(validateInputs({}).errors.monthlyTasks);

  const parsed = validateInputs({
    ...DEFAULT_INPUTS,
    monthlyTasks: "2500",
    cheapCostPerAttempt: " 0.002 ",
  });
  assert.equal(parsed.valid, true);
  assert.equal(parsed.values.monthlyTasks, 2500);
  assert.equal(parsed.values.cheapCostPerAttempt, 0.002);
  assert.equal(parsed.values.evaluationMode, "external-verifier");
});

test("calculator source stays offline and free of markup injection", () => {
  const source = readFileSync(CALCULATOR_PATH, "utf8");
  const forbidden = [
    "fetch(",
    "XMLHttpRequest",
    "sendBeacon",
    "document.cookie",
    "localStorage",
    "sessionStorage",
    "innerHTML",
    "outerHTML",
    "insertAdjacentHTML",
    "eval(",
  ];

  for (const token of forbidden) {
    assert.equal(source.includes(token), false, `source must not contain ${token}`);
  }

  assert.equal(/^\s*import\s/m.test(source), false, "no imports allowed");
  assert.equal(source.includes("require("), false, "no CommonJS requires allowed");
});

test("formatters are display-safe and initCalculator stays inert without a form", () => {
  assert.equal(formatUsd(1106), "$1,106.00");
  assert.equal(formatUsd(1048.2), "$1,048.20");
  assert.equal(formatUsd(null), "—");
  assert.equal(formatUsd(Number.NaN), "—");

  assert.equal(formatSignedUsd(57.8), "+$57.80");
  assert.equal(formatSignedUsd(-1862.2), "-$1,862.20");
  assert.equal(formatSignedUsd(0), "$0.00");

  assert.equal(formatUnitUsd(0.0005), "$0.0005");
  assert.equal(formatUnitUsd(0.107397540984), "$0.1074");

  assert.equal(formatPercent(97.6), "97.6%");
  assert.equal(formatPercent(null), "—");

  assert.equal(formatCount(9760), "9,760");
  assert.equal(formatCount(null), "—");

  assert.equal(typeof initCalculator, "function");
  assert.equal(initCalculator(), null);
  assert.equal(initCalculator({ querySelector: () => null }), null);
});
