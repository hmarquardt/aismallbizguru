import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  WEEKDAYS,
  MIN_COMPARABLE_DAYS,
  FORECAST_METHODS,
  CENSORING_MODES,
  RISK_TOLERANCES,
  SYNTHETIC_PRODUCTS,
  INPUT_SPECS,
  validateInputs,
  computeDemandForecast,
  runWalkForwardBacktest,
  buildDemandDistribution,
  evaluateSingleOutcome,
  evaluateBakeQuantity,
  optimizeBakePlan,
  formatUsd,
  formatSignedUsd,
  formatUnits,
  formatPercent,
  initBakerySimulator,
} from "../artifacts/bakery-demand-forecast/simulator.js";

const SIMULATOR_PATH = new URL(
  "../artifacts/bakery-demand-forecast/simulator.js",
  import.meta.url,
);

const closeTo = (actual, expected, epsilon = 1e-9) => {
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    `expected ${actual} to be within ${epsilon} of ${expected}`,
  );
};

const deepCopy = (rows) => rows.map((row) => ({ ...row }));

const weekdayFor = (isoDate) => {
  const [year, month, day] = isoDate.split("-").map(Number);
  const jsDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return WEEKDAYS[(jsDay + 6) % 7];
};

const economicsFor = (product) => ({
  sellingPrice: product.price,
  variableCost: product.variableCost,
  salvageValue: product.salvageValue,
});

const forecastFor = (product, overrides = {}) =>
  computeDemandForecast(product.history, {
    targetWeekday: "Saturday",
    forecastMethod: "same-weekday-avg",
    censoringMode: "censoring-adjusted",
    stockoutUpliftPercent: 15,
    ...overrides,
  });

const planFor = (product, forecast, overrides = {}) =>
  optimizeBakePlan({
    forecast,
    economics: economicsFor(product),
    riskTolerance: "profit-optimal",
    plannedBakeQuantity: Math.round(forecast.forecastMean),
    ...overrides,
  });

test("exports the documented constants and input bounds", () => {
  assert.deepEqual(WEEKDAYS, [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
  ]);
  assert.equal(MIN_COMPARABLE_DAYS, 3);
  assert.deepEqual(FORECAST_METHODS, [
    "same-weekday-avg",
    "weighted-weekday",
    "recent-7-day",
  ]);
  assert.deepEqual(CENSORING_MODES, ["censoring-adjusted", "naive-sold"]);
  assert.deepEqual(RISK_TOLERANCES, [
    "profit-optimal",
    "conservative",
    "high-availability",
  ]);

  assert.deepEqual(Object.keys(INPUT_SPECS), [
    "sellingPrice",
    "variableCost",
    "salvageValue",
    "stockoutUpliftPercent",
    "bakeQuantity",
  ]);
  assert.equal(INPUT_SPECS.sellingPrice.min, 0.01);
  assert.equal(INPUT_SPECS.sellingPrice.max, 500);
  assert.equal(INPUT_SPECS.variableCost.min, 0);
  assert.equal(INPUT_SPECS.variableCost.max, 500);
  assert.equal(INPUT_SPECS.salvageValue.min, 0);
  assert.equal(INPUT_SPECS.salvageValue.max, 500);
  assert.equal(INPUT_SPECS.stockoutUpliftPercent.min, 0);
  assert.equal(INPUT_SPECS.stockoutUpliftPercent.max, 100);
  assert.equal(INPUT_SPECS.bakeQuantity.min, 0);
  assert.equal(INPUT_SPECS.bakeQuantity.max, 2000);
  assert.equal(INPUT_SPECS.bakeQuantity.integer, true);

  assert.equal(typeof initBakerySimulator, "function");
  assert.equal(initBakerySimulator(), null);
});

test("four fictional products expose the documented unit economics", () => {
  const keys = Object.keys(SYNTHETIC_PRODUCTS);
  assert.deepEqual(keys, [
    "butter-croissant",
    "sourdough-boule",
    "seasonal-fruit-tart",
    "new-seasonal-scone",
  ]);

  assert.deepEqual(
    {
      price: SYNTHETIC_PRODUCTS["butter-croissant"].price,
      variableCost: SYNTHETIC_PRODUCTS["butter-croissant"].variableCost,
      salvageValue: SYNTHETIC_PRODUCTS["butter-croissant"].salvageValue,
      shelfLife: SYNTHETIC_PRODUCTS["butter-croissant"].shelfLife,
    },
    {
      price: 4.75,
      variableCost: 1.15,
      salvageValue: 0,
      shelfLife: "Same day only",
    },
  );
  assert.equal(SYNTHETIC_PRODUCTS["sourdough-boule"].price, 8.5);
  assert.equal(SYNTHETIC_PRODUCTS["sourdough-boule"].variableCost, 2.4);
  assert.equal(SYNTHETIC_PRODUCTS["sourdough-boule"].salvageValue, 1.5);
  assert.equal(SYNTHETIC_PRODUCTS["seasonal-fruit-tart"].price, 6.5);
  assert.equal(SYNTHETIC_PRODUCTS["seasonal-fruit-tart"].variableCost, 3.9);
  assert.equal(SYNTHETIC_PRODUCTS["seasonal-fruit-tart"].salvageValue, 0);
  assert.equal(SYNTHETIC_PRODUCTS["new-seasonal-scone"].price, 4.5);
  assert.equal(SYNTHETIC_PRODUCTS["new-seasonal-scone"].variableCost, 1.3);
  assert.equal(SYNTHETIC_PRODUCTS["new-seasonal-scone"].salvageValue, 0);
});

test("synthetic history lengths, dates, and censoring invariants hold", () => {
  const products = SYNTHETIC_PRODUCTS;

  assert.equal(products["butter-croissant"].history.length, 28);
  assert.equal(products["sourdough-boule"].history.length, 28);
  assert.equal(products["seasonal-fruit-tart"].history.length, 28);
  assert.equal(products["new-seasonal-scone"].history.length, 9);

  for (const product of Object.values(products)) {
    let previousDate = null;
    product.history.forEach((observation, index) => {
      assert.equal(observation.dayIndex, index);
      assert.equal(observation.weekday, weekdayFor(observation.date));
      assert.ok(WEEKDAYS.includes(observation.weekday));
      assert.equal(typeof observation.date, "string");
      assert.match(observation.date, /^\d{4}-\d{2}-\d{2}$/);
      if (previousDate !== null) {
        const previous = new Date(`${previousDate}T00:00:00Z`).getTime();
        const current = new Date(`${observation.date}T00:00:00Z`).getTime();
        assert.equal(current - previous, 24 * 60 * 60 * 1000);
      }
      previousDate = observation.date;

      assert.ok(Number.isInteger(observation.baked));
      assert.ok(Number.isInteger(observation.sold));
      assert.ok(observation.sold >= 0);
      assert.ok(observation.sold <= observation.baked);
      assert.ok(
        observation.stockoutTime === null ||
          typeof observation.stockoutTime === "string",
      );
      assert.equal(typeof observation.censored, "boolean");
      if (observation.censored) {
        assert.equal(observation.sold, observation.baked);
        assert.notEqual(observation.stockoutTime, null);
      }
      if (observation.stockoutTime !== null) {
        assert.equal(observation.sold, observation.baked);
      }
    });
  }

  const countCensored = (key, weekday) =>
    products[key].history.filter(
      (observation) =>
        observation.censored &&
        (weekday === undefined || observation.weekday === weekday),
    ).length;

  assert.ok(countCensored("butter-croissant", "Saturday") >= 2);
  assert.equal(countCensored("butter-croissant", "Sunday"), 1);
  assert.equal(countCensored("sourdough-boule", "Saturday"), 2);
  assert.equal(countCensored("seasonal-fruit-tart", "Saturday"), 1);
  assert.equal(
    products["butter-croissant"].history.filter(
      (observation) => observation.weekday === "Saturday" && observation.censored,
    ).length,
    2,
  );

  // The two documented croissant sellouts are present verbatim.
  const croissantSaturdays = products["butter-croissant"].history.filter(
    (observation) => observation.weekday === "Saturday",
  );
  assert.ok(
    croissantSaturdays.some(
      (observation) =>
        observation.baked === 72 &&
        observation.sold === 72 &&
        observation.stockoutTime === "11:15 AM",
    ),
  );
  assert.ok(
    croissantSaturdays.some(
      (observation) =>
        observation.baked === 76 &&
        observation.sold === 76 &&
        observation.stockoutTime === "11:40 AM",
    ),
  );
});

test("censoring-adjusted forecasts exceed naive sold averages on sellout Saturdays", () => {
  const croissant = SYNTHETIC_PRODUCTS["butter-croissant"];
  const adjusted = forecastFor(croissant, {
    targetWeekday: "Saturday",
    censoringMode: "censoring-adjusted",
  });
  const naive = forecastFor(croissant, {
    targetWeekday: "Saturday",
    censoringMode: "naive-sold",
  });

  assert.equal(adjusted.censoredCount, 2);
  assert.equal(adjusted.comparableCount, 4);
  assert.ok(
    adjusted.forecastMean > naive.forecastMean,
    `expected adjusted ${adjusted.forecastMean} > naive ${naive.forecastMean}`,
  );
  closeTo(naive.forecastMean, naive.naiveSoldMean);

  const Saturdays = croissant.history.filter(
    (observation) => observation.weekday === "Saturday",
  );
  const rawAverage =
    Saturdays.reduce((total, observation) => total + observation.sold, 0) /
    Saturdays.length;
  closeTo(naive.forecastMean, rawAverage);
  closeTo(naive.naiveSoldMean, rawAverage);

  const zeroUplift = forecastFor(croissant, {
    targetWeekday: "Saturday",
    censoringMode: "censoring-adjusted",
    stockoutUpliftPercent: 0,
  });
  closeTo(zeroUplift.forecastMean, naive.forecastMean);

  const sundayNaive = forecastFor(croissant, {
    targetWeekday: "Sunday",
    censoringMode: "naive-sold",
  });
  const sundayAdjusted = forecastFor(croissant, {
    targetWeekday: "Sunday",
    censoringMode: "censoring-adjusted",
  });
  assert.ok(sundayAdjusted.forecastMean > sundayNaive.forecastMean);
});

test("limited scone history triggers the explicit fallback for every weekday", () => {
  const scone = SYNTHETIC_PRODUCTS["new-seasonal-scone"];

  for (const weekday of WEEKDAYS) {
    const forecast = forecastFor(scone, { targetWeekday: weekday });
    assert.equal(
      forecast.insufficientWeekdayData,
      true,
      `${weekday} should lack comparable history`,
    );
    assert.equal(forecast.usedMethod, "fallback-recent");
    assert.ok(forecast.fallbackReason.length > 0);
    assert.ok(forecast.comparableCount < MIN_COMPARABLE_DAYS);
    assert.ok(forecast.forecastMean > 0);
  }

  const saturday = forecastFor(scone, { targetWeekday: "Saturday" });
  assert.equal(saturday.comparableCount, 1);
  assert.ok(saturday.fallbackReason.includes("minimum 3"));

  // recent-7-day never needs the weekday fallback.
  const recent = forecastFor(scone, {
    targetWeekday: "Saturday",
    forecastMethod: "recent-7-day",
  });
  assert.equal(recent.insufficientWeekdayData, false);
  closeTo(recent.comparableCount, 7);
});


test("walk-forward backtest never leaks future days and never scores censored days", () => {
  const croissant = SYNTHETIC_PRODUCTS["butter-croissant"];
  const history = deepCopy(croissant.history);
  const k = 20;
  const options = {
    targetWeekday: "Monday",
    forecastMethod: "same-weekday-avg",
    censoringMode: "censoring-adjusted",
    stockoutUpliftPercent: 15,
  };

  const beforeForecast = computeDemandForecast(history.slice(0, k), options);

  for (let index = k; index < history.length; index += 1) {
    history[index].baked = 5000;
    history[index].sold = 5000;
    history[index].stockoutTime = "9:00 AM";
    history[index].censored = true;
  }

  const afterForecast = computeDemandForecast(history.slice(0, k), options);
  assert.deepEqual(afterForecast, beforeForecast);
  assert.equal(afterForecast.forecastMean, beforeForecast.forecastMean);

  // Two histories identical through day 21, with every later day censored but
  // carrying different volumes. Backtest metrics must be identical: the only
  // rows read while scoring day t are rows 0..t-1.
  const baseOptions = {
    forecastMethod: "same-weekday-avg",
    censoringMode: "censoring-adjusted",
    stockoutUpliftPercent: 15,
  };
  const lastScoredDay = 21;
  const base = deepCopy(croissant.history);
  const variant = deepCopy(croissant.history);
  for (let index = lastScoredDay + 1; index < base.length; index += 1) {
    base[index].baked = 5000;
    base[index].sold = 5000;
    base[index].stockoutTime = "9:00 AM";
    base[index].censored = true;
    variant[index].baked = 4000;
    variant[index].sold = 4000;
    variant[index].stockoutTime = "10:30 AM";
    variant[index].censored = true;
  }
  const baseBacktest = runWalkForwardBacktest(base, baseOptions);
  const variantBacktest = runWalkForwardBacktest(variant, baseOptions);
  assert.deepEqual(variantBacktest, baseBacktest);
  assert.ok(baseBacktest.scoredDays > 0);

  // Reconstruct the censored-day exclusion from first principles.
  const original = croissant.history;
  const backtest = runWalkForwardBacktest(original, baseOptions);
  const manualErrors = [];
  let censoredDays = 0;
  let insufficientDays = 0;

  for (let t = 1; t < original.length; t += 1) {
    const day = original[t];
    if (day.censored === true) {
      censoredDays += 1;
      continue;
    }
    const forecast = computeDemandForecast(original.slice(0, t), {
      ...baseOptions,
      targetWeekday: day.weekday,
    });
    if (forecast.insufficientWeekdayData) {
      insufficientDays += 1;
      continue;
    }
    manualErrors.push(forecast.forecastMean - day.sold);
  }

  assert.equal(backtest.scoredDays, manualErrors.length);
  assert.equal(backtest.skippedCensoredDays, censoredDays);
  assert.equal(backtest.skippedInsufficientDays, insufficientDays);
  assert.equal(
    backtest.scoredDays + censoredDays + insufficientDays,
    original.length - 1,
  );

  const manualMae =
    manualErrors.reduce((total, error) => total + Math.abs(error), 0) /
    manualErrors.length;
  const manualBias =
    manualErrors.reduce((total, error) => total + error, 0) /
    manualErrors.length;
  closeTo(backtest.mae, manualMae, 1e-12);
  closeTo(backtest.bias, manualBias, 1e-12);

  const censoredSaturdays = original.filter(
    (observation) =>
      observation.weekday === "Saturday" && observation.censored === true,
  );
  assert.equal(censoredSaturdays.length, 2);
  for (const observation of censoredSaturdays) {
    assert.equal(observation.sold, observation.baked);
  }
});


test("single-outcome accounting avoids double counting and unsold revenue", () => {
  const croissant = economicsFor(SYNTHETIC_PRODUCTS["butter-croissant"]);

  const overbaked = evaluateSingleOutcome(100, 60, croissant);
  assert.equal(overbaked.unitsSold, 60);
  assert.equal(overbaked.unsoldUnits, 40);
  assert.equal(overbaked.lostSalesUnits, 0);
  assert.equal(overbaked.stockoutOpportunityCost, 0);
  closeTo(overbaked.salesRevenue, 60 * 4.75);
  closeTo(overbaked.salvageRecovery, 0);
  closeTo(overbaked.productionCost, 100 * 1.15);
  closeTo(overbaked.netContribution, 170);
  closeTo(
    overbaked.netContribution,
    overbaked.salesRevenue +
      overbaked.salvageRecovery -
      overbaked.productionCost,
  );
  closeTo(
    overbaked.netContribution,
    overbaked.unitsSold * (4.75 - 1.15) -
      overbaked.unsoldUnits * (1.15 - 0),
  );

  const underbaked = evaluateSingleOutcome(50, 80, croissant);
  assert.equal(underbaked.unitsSold, 50);
  assert.equal(underbaked.unsoldUnits, 0);
  assert.equal(underbaked.lostSalesUnits, 30);
  closeTo(underbaked.netContribution, 50 * (4.75 - 1.15));
  closeTo(
    underbaked.netContribution,
    underbaked.salesRevenue +
      underbaked.salvageRecovery -
      underbaked.productionCost,
  );
  // The opportunity cost is reported but never deducted a second time.
  closeTo(underbaked.stockoutOpportunityCost, 30 * (4.75 - 1.15));
  closeTo(underbaked.netContribution, 180);
  assert.ok(
    Math.abs(
      underbaked.netContribution -
        (underbaked.unitsSold * (4.75 - 1.15) -
          underbaked.stockoutOpportunityCost),
    ) > 100,
  );

  const sourdough = economicsFor(SYNTHETIC_PRODUCTS["sourdough-boule"]);
  const salvage = evaluateSingleOutcome(100, 60, sourdough);
  closeTo(salvage.salesRevenue, 60 * 8.5);
  closeTo(salvage.salvageRecovery, 40 * 1.5);
  closeTo(salvage.productionCost, 100 * 2.4);
  closeTo(
    salvage.netContribution,
    salvage.salesRevenue + salvage.salvageRecovery - salvage.productionCost,
  );
  closeTo(
    salvage.netContribution,
    salvage.unitsSold * (8.5 - 2.4) -
      salvage.unsoldUnits * (2.4 - 1.5),
  );

  const zeroBake = evaluateSingleOutcome(0, 25, croissant);
  assert.equal(zeroBake.netContribution, 0);
  assert.equal(zeroBake.productionCost, 0);
  closeTo(zeroBake.stockoutOpportunityCost, 25 * 3.6);

  const zeroDemand = evaluateSingleOutcome(10, 0, croissant);
  closeTo(zeroDemand.netContribution, -10 * 1.15);
  assert.equal(zeroDemand.salesRevenue, 0);

  // Expected values must reconcile with the same accounting identity.
  const distribution = buildDemandDistribution(45, 7, 90);
  const expected = evaluateBakeQuantity(50, distribution, croissant);
  closeTo(
    expected.expectedNetContribution,
    expected.expectedRevenue +
      expected.expectedSalvage -
      expected.productionCost,
    1e-9,
  );
  closeTo(expected.productionCost, 50 * 1.15);
  assert.ok(expected.expectedSold >= 0);
  assert.ok(expected.expectedWaste >= 0);
  assert.ok(expected.expectedLostSales >= 0);
  assert.ok(
    expected.stockoutProbability > 0 && expected.stockoutProbability < 1,
  );
  assert.ok(expected.wasteProbability > 0 && expected.wasteProbability < 1);
});

test("discrete Gaussian demand PMF sums to one", () => {
  for (const [mean, std, maxDemand] of [
    [42.5, 6.25, 90],
    [0, 2, 20],
    [120, 3.5, 150],
    [30.2, 5.66, 60],
  ]) {
    const distribution = buildDemandDistribution(mean, std, maxDemand);
    assert.equal(distribution.length, maxDemand + 1);
    let total = 0;
    distribution.forEach((point, index) => {
      assert.equal(point.demand, index);
      assert.ok(point.prob >= 0);
      total += point.prob;
    });
    closeTo(total, 1, 1e-9);
  }

  const degenerate = buildDemandDistribution(10, 0, 20);
  closeTo(
    degenerate.reduce((total, point) => total + point.prob, 0),
    1,
    1e-9,
  );
  assert.equal(degenerate[10].prob, 1);
});


test("high-cost fruit tart is a conservative-bake counterexample", () => {
  const tart = SYNTHETIC_PRODUCTS["seasonal-fruit-tart"];
  const forecast = forecastFor(tart, { targetWeekday: "Saturday" });
  const plan = planFor(tart, forecast);

  closeTo(plan.criticalFractile, 0.4, 1e-12);
  closeTo(plan.underageCost, 2.6, 1e-12);
  closeTo(plan.overageCost, 3.9, 1e-12);
  assert.ok(
    plan.optimalBakeQuantity < forecast.forecastMean,
    `expected optimal ${plan.optimalBakeQuantity} < mean ${forecast.forecastMean}`,
  );

  const conservative = plan.scenarioMatrix.find(
    (row) => row.key === "conservative",
  );
  const recommended = plan.scenarioMatrix.find(
    (row) => row.key === "recommended",
  );
  const aggressive = plan.scenarioMatrix.find((row) => row.key === "aggressive");

  assert.ok(conservative.bakeQuantity < forecast.forecastMean);
  assert.ok(aggressive.bakeQuantity > forecast.forecastMean);
  assert.ok(
    conservative.weightedExpectedProfit > aggressive.weightedExpectedProfit,
    `expected conservative ${conservative.weightedExpectedProfit} > aggressive ${aggressive.weightedExpectedProfit}`,
  );
  assert.equal(recommended.isBest, true);
  assert.equal(plan.verdict.state, "caution");

  // The exact expected-value optimum must beat conservative and aggressive.
  assert.ok(
    plan.optimalMetrics.expectedNetContribution >=
      conservative.weightedExpectedProfit - 1e-9,
  );
  assert.ok(
    plan.optimalMetrics.expectedNetContribution >
      plan.recommendedMetrics.expectedNetContribution - 1e-9,
  );
});

test("high-margin butter croissant bakes above the forecast mean", () => {
  const croissant = SYNTHETIC_PRODUCTS["butter-croissant"];
  const forecast = forecastFor(croissant, { targetWeekday: "Saturday" });
  const plan = planFor(croissant, forecast);

  closeTo(plan.criticalFractile, 3.6 / 4.75, 1e-12);
  closeTo(plan.underageCost, 3.6, 1e-12);
  closeTo(plan.overageCost, 1.15, 1e-12);
  assert.ok(
    plan.optimalBakeQuantity > forecast.forecastMean,
    `expected optimal ${plan.optimalBakeQuantity} > mean ${forecast.forecastMean}`,
  );
  assert.ok(plan.recommendedBakeQuantity > forecast.forecastMean);
  assert.ok(plan.targetQuantile > 0.7 && plan.targetQuantile < 0.8);

  // The reported optimum is a true argmax of expected net contribution.
  const maxDemand = Math.max(
    20,
    Math.ceil(forecast.forecastMean + 4 * forecast.forecastStd),
    Math.round(forecast.forecastMean) + 10,
  );
  const distribution = buildDemandDistribution(
    forecast.forecastMean,
    forecast.forecastStd,
    maxDemand,
  );
  let best = -Infinity;
  for (let quantity = 40; quantity <= maxDemand; quantity += 1) {
    const metrics = evaluateBakeQuantity(
      quantity,
      distribution,
      economicsFor(croissant),
    );
    best = Math.max(best, metrics.expectedNetContribution);
  }
  assert.ok(plan.optimalMetrics.expectedNetContribution >= best - 1e-6);
  assert.ok(
    plan.optimalMetrics.expectedNetContribution >=
      plan.plannedMetrics.expectedNetContribution - 1e-9,
  );
});


test("risk tolerances shift the recommended quantile in the documented direction", () => {
  const croissant = SYNTHETIC_PRODUCTS["butter-croissant"];
  const forecast = forecastFor(croissant, { targetWeekday: "Saturday" });
  const profit = planFor(croissant, forecast, {
    riskTolerance: "profit-optimal",
  });
  const conservative = planFor(croissant, forecast, {
    riskTolerance: "conservative",
  });
  const availability = planFor(croissant, forecast, {
    riskTolerance: "high-availability",
  });

  closeTo(conservative.targetQuantile, 0.55);
  closeTo(availability.targetQuantile, 0.85);
  assert.ok(
    conservative.recommendedBakeQuantity < profit.recommendedBakeQuantity,
  );
  assert.ok(
    availability.recommendedBakeQuantity >= profit.recommendedBakeQuantity,
  );

  assert.equal(profit.scenarioMatrix.length, 3);
  assert.equal(
    new Set(profit.scenarioMatrix.map((row) => row.bakeQuantity)).size,
    3,
  );
  closeTo(
    profit.demandScenarios.reduce(
      (total, scenario) => total + scenario.probability,
      0,
    ),
    1,
  );
  for (const row of profit.scenarioMatrix) {
    closeTo(
      row.weightedExpectedProfit,
      0.25 * row.lowProfit + 0.5 * row.baseProfit + 0.25 * row.highProfit,
      1e-9,
    );
  }
});

test("edge cases: negative margin, free production, and rejected inputs", () => {
  const negative = validateInputs({
    sellingPrice: 1,
    variableCost: 2,
    salvageValue: 0.5,
    stockoutUpliftPercent: 15,
    bakeQuantity: 40,
  });
  assert.equal(negative.valid, true, JSON.stringify(negative.errors));

  const negativePlan = optimizeBakePlan({
    forecast: { forecastMean: 40, forecastStd: 8 },
    economics: { sellingPrice: 1, variableCost: 2, salvageValue: 0.5 },
    riskTolerance: "profit-optimal",
    plannedBakeQuantity: 40,
  });
  assert.equal(negativePlan.criticalFractile, 0);
  assert.equal(negativePlan.optimalBakeQuantity, 0);
  assert.equal(negativePlan.recommendedBakeQuantity, 0);
  assert.equal(negativePlan.verdict.state, "negative");
  assert.match(negativePlan.verdict.label, /do not bake/i);
  assert.equal(negativePlan.optimalMetrics.expectedNetContribution, 0);
  assert.ok(negativePlan.verdict.summary.length > 0);

  const freeProduction = optimizeBakePlan({
    forecast: { forecastMean: 40, forecastStd: 8 },
    economics: { sellingPrice: 5, variableCost: 0, salvageValue: 0 },
    riskTolerance: "profit-optimal",
    plannedBakeQuantity: 40,
  });
  assert.equal(freeProduction.criticalFractile, 1);
  closeTo(freeProduction.targetQuantile, 0.95);
  assert.ok(freeProduction.recommendedBakeQuantity > 0);
  assert.notEqual(freeProduction.verdict.state, "negative");

  const salvageAboveCost = validateInputs({
    sellingPrice: 5,
    variableCost: 1,
    salvageValue: 2,
    stockoutUpliftPercent: 15,
    bakeQuantity: 10,
  });
  assert.equal(salvageAboveCost.valid, false);
  assert.ok(salvageAboveCost.errors.salvageValue.length > 0);
  assert.match(salvageAboveCost.errors.salvageValue, /variable cost/i);

  const salvageAbovePrice = validateInputs({
    sellingPrice: 1.5,
    variableCost: 5,
    salvageValue: 2,
    stockoutUpliftPercent: 15,
    bakeQuantity: 10,
  });
  assert.equal(salvageAbovePrice.valid, false);
  assert.match(salvageAbovePrice.errors.salvageValue, /selling price/i);

  const baseInputs = {
    sellingPrice: 5,
    variableCost: 1,
    salvageValue: 0,
    stockoutUpliftPercent: 15,
    bakeQuantity: 10,
  };

  for (const bakeQuantity of [-1, "", "   ", 2.5, NaN, Infinity, "many"]) {
    const result = validateInputs({ ...baseInputs, bakeQuantity });
    assert.equal(result.valid, false, `bakeQuantity ${String(bakeQuantity)}`);
    assert.ok(result.errors.bakeQuantity);
  }

  for (const [patch, field] of [
    [{ sellingPrice: 0 }, "sellingPrice"],
    [{ sellingPrice: 500.01 }, "sellingPrice"],
    [{ sellingPrice: "" }, "sellingPrice"],
    [{ variableCost: -0.01 }, "variableCost"],
    [{ variableCost: 501 }, "variableCost"],
    [{ salvageValue: -1 }, "salvageValue"],
    [{ salvageValue: 501 }, "salvageValue"],
    [{ stockoutUpliftPercent: -1 }, "stockoutUpliftPercent"],
    [{ stockoutUpliftPercent: 101 }, "stockoutUpliftPercent"],
    [{ stockoutUpliftPercent: "" }, "stockoutUpliftPercent"],
    [{ bakeQuantity: 2001 }, "bakeQuantity"],
    [{ bakeQuantity: -0.5 }, "bakeQuantity"],
  ]) {
    const result = validateInputs({ ...baseInputs, ...patch });
    assert.equal(result.valid, false, JSON.stringify(patch));
    assert.ok(result.errors[field], `missing error for ${field}`);
  }

  for (const [patch, field] of [
    [{ forecastMethod: "magic" }, "forecastMethod"],
    [{ censoringMode: "magic" }, "censoringMode"],
    [{ riskTolerance: "magic" }, "riskTolerance"],
    [{ targetWeekday: "Funday" }, "targetWeekday"],
  ]) {
    const result = validateInputs({ ...baseInputs, ...patch });
    assert.equal(result.valid, false, JSON.stringify(patch));
    assert.ok(result.errors[field]);
  }

  const boundaries = validateInputs({
    sellingPrice: 0.01,
    variableCost: 0,
    salvageValue: 0,
    stockoutUpliftPercent: 0,
    bakeQuantity: 0,
  });
  assert.equal(boundaries.valid, true, JSON.stringify(boundaries.errors));

  const upperBoundaries = validateInputs({
    sellingPrice: 500,
    variableCost: 500,
    salvageValue: 500,
    stockoutUpliftPercent: 100,
    bakeQuantity: 2000,
  });
  assert.equal(upperBoundaries.valid, true, JSON.stringify(upperBoundaries.errors));
});


test("simulator source stays local-only and DOM-safe", () => {
  const source = readFileSync(SIMULATOR_PATH, "utf8");

  const forbiddenSnippets = [
    "fetch(",
    "XMLHttpRequest",
    "sendBeacon",
    "localStorage",
    "sessionStorage",
    "document.cookie",
    "innerHTML",
  ];
  for (const snippet of forbiddenSnippets) {
    assert.equal(
      source.includes(snippet),
      false,
      `simulator.js must not contain ${snippet}`,
    );
  }

  assert.equal(/^\s*import\s/m.test(source), false);
  assert.equal(source.includes("require("), false);
  assert.ok(source.includes("export function initBakerySimulator"));
  assert.ok(source.includes("textContent"));
});

test("formatters render stable, readable values", () => {
  assert.equal(formatUsd(1234.5), "$1,234.50");
  assert.equal(formatUsd(null), "—");
  assert.equal(formatUsd(Number.NaN), "—");

  assert.equal(formatSignedUsd(12.3), "+$12.30");
  assert.equal(formatSignedUsd(-12.3), "-$12.30");
  assert.equal(formatSignedUsd(0), "$0.00");

  assert.equal(formatUnits(85), "85 units");
  assert.equal(formatUnits(78.55), "78.6 units");
  assert.equal(formatUnits(null), "—");

  assert.equal(formatPercent(75.79), "75.8%");
  assert.equal(formatPercent(40), "40.0%");
  assert.equal(formatPercent(15), "15.0%");
  assert.equal(formatPercent(null), "—");
});

