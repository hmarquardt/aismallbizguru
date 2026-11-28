/**
 * Bakery Demand Forecast & Bake-Quantity Simulator
 *
 * Deterministic, explainable weekday baselines over a fictional four-week
 * bakery POS dataset, plus exact discrete expected-value (newsvendor) bake
 * planning. Formulas and bounds follow ./methodology.md. Everything runs
 * locally in memory: no network calls, no storage, no external dependencies.
 */

export const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

export const MIN_COMPARABLE_DAYS = 3;

export const FORECAST_METHODS = [
  "same-weekday-avg",
  "weighted-weekday",
  "recent-7-day",
];

export const CENSORING_MODES = ["censoring-adjusted", "naive-sold"];

export const RISK_TOLERANCES = [
  "profit-optimal",
  "conservative",
  "high-availability",
];

export const DEFAULT_STOCKOUT_UPLIFT_PERCENT = 15;

const DEFAULT_FORECAST_METHOD = "same-weekday-avg";
const DEFAULT_CENSORING_MODE = "censoring-adjusted";
const DEFAULT_RISK_TOLERANCE = "profit-optimal";
const DEFAULT_TARGET_WEEKDAY = "Saturday";

const METHOD_LABELS = {
  "same-weekday-avg": "Same-weekday average",
  "weighted-weekday": "Weighted weekday (recency)",
  "recent-7-day": "Recent 7-day average",
  "fallback-recent": "Trailing-history fallback",
};

const CENSORING_LABELS = {
  "censoring-adjusted": "Stockout-censoring adjusted",
  "naive-sold": "Naive sold counts",
};

const RISK_LABELS = {
  "profit-optimal": "Profit-optimal",
  conservative: "Conservative",
  "high-availability": "High availability",
};

const MAX_DECIMALS = 10;

/**
 * Strip binary floating-point noise (e.g. 10.799999999999999) so money
 * amounts match the real-number formulas in methodology.md.
 */
function cleanMoney(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return value;
  }
  return Number(value.toFixed(MAX_DECIMALS));
}

function addDays(startIsoDate, offset) {
  const [year, month, day] = startIsoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + offset));
  return date.toISOString().slice(0, 10);
}

function weekdayOf(isoDate) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const jsDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return WEEKDAYS[(jsDay + 6) % 7];
}

/**
 * Expand compact `[baked, sold, stockoutTime?]` rows into full observations.
 * Censoring is derived, never hand-typed: a day is censored only when the
 * sellout time is known and every baked unit sold.
 */
function buildObservationSeries(startDate, rows) {
  return rows.map(([baked, sold, stockoutTime = null], dayIndex) => {
    const date = addDays(startDate, dayIndex);
    const sellout = stockoutTime ?? null;
    return {
      dayIndex,
      date,
      weekday: weekdayOf(date),
      baked,
      sold,
      stockoutTime: sellout,
      censored: sellout !== null && sold === baked,
    };
  });
}

const BUTTER_CROISSANT_HISTORY = buildObservationSeries("2026-10-05", [
  // Week 1 — Mon 2026-10-05 .. Sun 2026-10-11
  [46, 44],
  [44, 43],
  [48, 47],
  [47, 45],
  [62, 60],
  [74, 72],
  [66, 64],
  // Week 2
  [48, 46],
  [45, 44],
  [49, 48],
  [46, 44],
  [60, 59],
  [72, 72, "11:15 AM"],
  [68, 68, "12:05 PM"],
  // Week 3
  [47, 45],
  [46, 44],
  [50, 49],
  [48, 47],
  [64, 62],
  [76, 76, "11:40 AM"],
  [70, 67],
  // Week 4
  [52, 50],
  [47, 46],
  [51, 49],
  [49, 48],
  [59, 58],
  [80, 76],
  [72, 69],
]);

const SOURDOUGH_BOULE_HISTORY = buildObservationSeries("2026-10-05", [
  // Week 1
  [24, 23],
  [25, 24],
  [26, 25],
  [27, 26],
  [34, 33],
  [45, 42],
  [36, 35],
  // Week 2
  [25, 24],
  [26, 25],
  [24, 22],
  [28, 27],
  [36, 35],
  [44, 44, "10:50 AM"],
  [38, 36],
  // Week 3
  [27, 26],
  [23, 22],
  [25, 24],
  [26, 25],
  [33, 32],
  [46, 46, "11:05 AM"],
  [40, 38],
  // Week 4
  [28, 27],
  [24, 23],
  [26, 25],
  [22, 21],
  [35, 34],
  [48, 45],
  [39, 37],
]);

const SEASONAL_FRUIT_TART_HISTORY = buildObservationSeries("2026-10-05", [
  // Week 1
  [15, 14],
  [14, 13],
  [16, 15],
  [13, 12],
  [20, 19],
  [28, 26],
  [20, 19],
  // Week 2
  [13, 12],
  [15, 14],
  [14, 13],
  [16, 14],
  [19, 18],
  [32, 32, "12:10 PM"],
  [22, 20],
  // Week 3
  [16, 15],
  [13, 12],
  [15, 14],
  [14, 13],
  [21, 20],
  [26, 25],
  [19, 18],
  // Week 4
  [14, 13],
  [16, 15],
  [13, 12],
  [15, 14],
  [22, 21],
  [34, 33],
  [21, 20],
]);

const NEW_SEASONAL_SCONE_HISTORY = buildObservationSeries("2026-10-05", [
  [22, 20],
  [20, 18],
  [24, 22],
  [21, 19],
  [26, 24],
  [30, 28],
  [27, 25],
  [23, 21],
  [19, 17],
]);

export const SYNTHETIC_PRODUCTS = {
  "butter-croissant": {
    key: "butter-croissant",
    label: "Butter Croissant",
    price: 4.75,
    variableCost: 1.15,
    salvageValue: 0,
    shelfLife: "Same day only",
    history: BUTTER_CROISSANT_HISTORY,
  },
  "sourdough-boule": {
    key: "sourdough-boule",
    label: "Country Sourdough Boule",
    price: 8.5,
    variableCost: 2.4,
    salvageValue: 1.5,
    shelfLife: "Day-old discount / crouton salvage",
    history: SOURDOUGH_BOULE_HISTORY,
  },
  "seasonal-fruit-tart": {
    key: "seasonal-fruit-tart",
    label: "Seasonal Fruit Tart",
    price: 6.5,
    variableCost: 3.9,
    salvageValue: 0,
    shelfLife: "Same day only (high-cost perishable)",
    history: SEASONAL_FRUIT_TART_HISTORY,
  },
  "new-seasonal-scone": {
    key: "new-seasonal-scone",
    label: "Cardamom Pear Scone",
    price: 4.5,
    variableCost: 1.3,
    salvageValue: 0,
    shelfLife: "Same day only (limited 9-day launch history)",
    history: NEW_SEASONAL_SCONE_HISTORY,
  },
};

export const DEFAULT_PRODUCT_KEY = "butter-croissant";

export const INPUT_SPECS = {
  sellingPrice: {
    label: "Selling price",
    unit: "USD / unit",
    min: 0.01,
    max: 500,
    integer: false,
    step: 0.05,
  },
  variableCost: {
    label: "Variable cost",
    unit: "USD / unit",
    min: 0,
    max: 500,
    integer: false,
    step: 0.05,
  },
  salvageValue: {
    label: "Salvage value",
    unit: "USD / unit",
    min: 0,
    max: 500,
    integer: false,
    step: 0.05,
  },
  stockoutUpliftPercent: {
    label: "Stockout uplift",
    unit: "% applied to sellout days",
    min: 0,
    max: 100,
    integer: false,
    step: 1,
  },
  bakeQuantity: {
    label: "Bake quantity",
    unit: "units",
    min: 0,
    max: 2000,
    integer: true,
    step: 1,
  },
};

const NUMERIC_KEYS = Object.keys(INPUT_SPECS);

const INTEGER_FORMATTER = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

function formatNumber(value) {
  return INTEGER_FORMATTER.format(value);
}

function toFiniteNumber(raw) {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : NaN;
  }
  if (typeof raw !== "string") {
    return NaN;
  }
  const trimmed = raw.trim();
  if (trimmed === "") {
    return NaN;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function isBlank(raw) {
  return (
    raw === undefined ||
    raw === null ||
    (typeof raw === "string" && raw.trim() === "")
  );
}

/**
 * Validate raw form values.
 * Returns parsed numeric `values` (NaN where a field could not be parsed),
 * resolved enum selections, and plain-English `errors` keyed by field name.
 */
export function validateInputs(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const values = {};
  const errors = {};

  for (const key of NUMERIC_KEYS) {
    const spec = INPUT_SPECS[key];
    const value = toFiniteNumber(source[key]);
    values[key] = value;

    if (!Number.isFinite(value)) {
      errors[key] = isBlank(source[key])
        ? `${spec.label} is required. Enter a number${spec.integer ? " (whole units)" : ""}.`
        : `${spec.label} must be a number between ${formatNumber(spec.min)} and ${formatNumber(spec.max)}.`;
      continue;
    }

    if (value < spec.min) {
      errors[key] =
        spec.min === 0
          ? `${spec.label} cannot be negative. Enter 0 or more.`
          : `${spec.label} must be at least ${formatNumber(spec.min)}.`;
      continue;
    }

    if (value > spec.max) {
      errors[key] = `${spec.label} must be ${formatNumber(spec.max)} or less.`;
      continue;
    }

    if (spec.integer && !Number.isInteger(value)) {
      errors[key] = `${spec.label} must be a whole number of units.`;
    }
  }

  // Cross-field rules: unsold salvage can never exceed the selling price or
  // the cost of making the item.
  if (!errors.salvageValue) {
    const salvage = values.salvageValue;
    if (
      Number.isFinite(salvage) &&
      Number.isFinite(values.sellingPrice) &&
      salvage > values.sellingPrice
    ) {
      errors.salvageValue =
        "Salvage value cannot exceed the selling price. Enter a salvage value at or below what a customer pays.";
    } else if (
      Number.isFinite(salvage) &&
      Number.isFinite(values.variableCost) &&
      salvage > values.variableCost
    ) {
      errors.salvageValue =
        "Salvage value cannot exceed the variable cost. Unsold items cannot recover more than they cost to make.";
    }
  }

  const targetWeekday = source.targetWeekday ?? DEFAULT_TARGET_WEEKDAY;
  values.targetWeekday = WEEKDAYS.includes(targetWeekday)
    ? targetWeekday
    : DEFAULT_TARGET_WEEKDAY;
  if (!WEEKDAYS.includes(targetWeekday)) {
    errors.targetWeekday = "Choose a weekday from the list.";
  }

  const forecastMethod = source.forecastMethod ?? DEFAULT_FORECAST_METHOD;
  values.forecastMethod = FORECAST_METHODS.includes(forecastMethod)
    ? forecastMethod
    : DEFAULT_FORECAST_METHOD;
  if (!FORECAST_METHODS.includes(forecastMethod)) {
    errors.forecastMethod = "Choose one of the three forecast methods.";
  }

  const censoringMode = source.censoringMode ?? DEFAULT_CENSORING_MODE;
  values.censoringMode = CENSORING_MODES.includes(censoringMode)
    ? censoringMode
    : DEFAULT_CENSORING_MODE;
  if (!CENSORING_MODES.includes(censoringMode)) {
    errors.censoringMode =
      "Choose whether sellout days are treated as censored demand or raw sold counts.";
  }

  const riskTolerance = source.riskTolerance ?? DEFAULT_RISK_TOLERANCE;
  values.riskTolerance = RISK_TOLERANCES.includes(riskTolerance)
    ? riskTolerance
    : DEFAULT_RISK_TOLERANCE;
  if (!RISK_TOLERANCES.includes(riskTolerance)) {
    errors.riskTolerance = "Choose a risk tolerance from the list.";
  }

  return { valid: Object.keys(errors).length === 0, values, errors };
}


function meanOf(numbers) {
  if (numbers.length === 0) {
    return 0;
  }
  let total = 0;
  for (const value of numbers) {
    total += value;
  }
  return total / numbers.length;
}

function sampleStdOf(numbers) {
  const n = numbers.length;
  if (n < 2) {
    return 0;
  }
  const mean = meanOf(numbers);
  let squared = 0;
  for (const value of numbers) {
    squared += (value - mean) ** 2;
  }
  return Math.sqrt(squared / (n - 1));
}

function resolveForecastOptions(options) {
  const source = options && typeof options === "object" ? options : {};
  const targetWeekday = WEEKDAYS.includes(source.targetWeekday)
    ? source.targetWeekday
    : DEFAULT_TARGET_WEEKDAY;
  const forecastMethod = FORECAST_METHODS.includes(source.forecastMethod)
    ? source.forecastMethod
    : DEFAULT_FORECAST_METHOD;
  const censoringMode = CENSORING_MODES.includes(source.censoringMode)
    ? source.censoringMode
    : DEFAULT_CENSORING_MODE;
  const uplift = Number.isFinite(source.stockoutUpliftPercent)
    ? Math.min(100, Math.max(0, source.stockoutUpliftPercent))
    : DEFAULT_STOCKOUT_UPLIFT_PERCENT;

  return {
    targetWeekday,
    forecastMethod,
    censoringMode,
    stockoutUpliftPercent: uplift,
  };
}

function effectiveDemandFor(observation, options) {
  if (
    options.censoringMode === "censoring-adjusted" &&
    observation.censored === true
  ) {
    return observation.sold * (1 + options.stockoutUpliftPercent / 100);
  }
  return observation.sold;
}

/**
 * Forecast one weekday using only the history array passed in. Callers slice
 * the history for walk-forward backtests, so no future row can leak in.
 */
export function computeDemandForecast(history, options = {}) {
  const rows = Array.isArray(history)
    ? history.filter(
        (row) =>
          row &&
          typeof row === "object" &&
          Number.isFinite(row.sold) &&
          typeof row.weekday === "string",
      )
    : [];
  const resolved = resolveForecastOptions(options);
  const annotated = rows.map((row) => ({
    ...row,
    effectiveDemand: effectiveDemandFor(row, resolved),
  }));

  const weekdayRows = annotated.filter(
    (row) => row.weekday === resolved.targetWeekday,
  );

  let usedRows = weekdayRows;
  let comparableRows = weekdayRows;
  let usedMethod = resolved.forecastMethod;
  let insufficientWeekdayData = false;
  let fallbackReason = null;

  if (resolved.forecastMethod === "recent-7-day") {
    usedRows = annotated.slice(-7);
    comparableRows = usedRows;
    if (annotated.length === 0) {
      insufficientWeekdayData = true;
      fallbackReason =
        "No prior sales days are available yet. Add history before forecasting.";
    }
  } else if (weekdayRows.length < MIN_COMPARABLE_DAYS) {
    insufficientWeekdayData = true;
    usedMethod = "fallback-recent";
    usedRows = annotated.slice(-7);
    const found =
      weekdayRows.length === 0
        ? `no past ${resolved.targetWeekday} observations`
        : `only ${weekdayRows.length} past ${resolved.targetWeekday} observation${weekdayRows.length === 1 ? "" : "s"}`;
    fallbackReason = `Insufficient weekday history: ${found} (minimum ${MIN_COMPARABLE_DAYS} comparable days). Using the trailing ${usedRows.length}-day average instead.`;
  }

  const demandValues = usedRows.map((row) => row.effectiveDemand);
  const soldValues = usedRows.map((row) => row.sold);

  let forecastMean;
  if (
    usedMethod === "weighted-weekday" &&
    weekdayRows.length >= MIN_COMPARABLE_DAYS
  ) {
    let weightedTotal = 0;
    let weightTotal = 0;
    weekdayRows.forEach((row, index) => {
      const weight = index + 1;
      weightedTotal += row.effectiveDemand * weight;
      weightTotal += weight;
    });
    forecastMean = weightTotal > 0 ? weightedTotal / weightTotal : 0;
  } else {
    forecastMean = meanOf(demandValues);
  }

  const naiveSoldMean = meanOf(soldValues);
  const sampleStd = sampleStdOf(demandValues);
  const forecastStd = Math.max(2, sampleStd || forecastMean * 0.12);

  return {
    forecastMean,
    naiveSoldMean,
    sampleStd,
    forecastStd,
    comparableCount: comparableRows.length,
    censoredCount: usedRows.filter((row) => row.censored === true).length,
    insufficientWeekdayData,
    usedMethod,
    fallbackReason,
    comparableRows,
  };
}


/**
 * Leakage-free walk-forward backtest: day t is forecast strictly from
 * history.slice(0, t), censored days are never scored, and days without
 * enough prior weekday history are skipped.
 */
export function runWalkForwardBacktest(history, options = {}) {
  const rows = Array.isArray(history) ? history : [];
  let scoredDays = 0;
  let skippedCensoredDays = 0;
  let skippedInsufficientDays = 0;
  let errorSum = 0;
  let absErrorSum = 0;

  for (let t = 1; t < rows.length; t += 1) {
    const day = rows[t];
    if (!day || typeof day !== "object") {
      continue;
    }
    if (day.censored === true) {
      skippedCensoredDays += 1;
      continue;
    }
    const forecast = computeDemandForecast(rows.slice(0, t), {
      ...options,
      targetWeekday: day.weekday,
    });
    if (forecast.insufficientWeekdayData) {
      skippedInsufficientDays += 1;
      continue;
    }
    const error = forecast.forecastMean - day.sold;
    errorSum += error;
    absErrorSum += Math.abs(error);
    scoredDays += 1;
  }

  return {
    scoredDays,
    skippedCensoredDays,
    skippedInsufficientDays,
    mae: scoredDays > 0 ? absErrorSum / scoredDays : null,
    bias: scoredDays > 0 ? errorSum / scoredDays : null,
  };
}

/**
 * Discrete Gaussian PMF over integer demands 0..maxDemand, normalized so the
 * probabilities sum to 1 within floating-point tolerance.
 */
export function buildDemandDistribution(mean, std, maxDemand) {
  const mu = Number.isFinite(mean) ? mean : 0;
  const sigma = Number.isFinite(std) ? Math.abs(std) : 0;
  const max = Math.max(
    0,
    Math.floor(Number.isFinite(maxDemand) ? maxDemand : 0),
  );

  if (sigma === 0) {
    const target = Math.min(max, Math.max(0, Math.round(mu)));
    return Array.from({ length: max + 1 }, (_, demand) => ({
      demand,
      prob: demand === target ? 1 : 0,
    }));
  }

  const weights = [];
  let total = 0;
  for (let demand = 0; demand <= max; demand += 1) {
    const z = (demand - mu) / sigma;
    const weight = Math.exp(-0.5 * z * z);
    weights.push(weight);
    total += weight;
  }

  if (!(total > 0) || !Number.isFinite(total)) {
    const target = Math.min(max, Math.max(0, Math.round(mu)));
    return Array.from({ length: max + 1 }, (_, demand) => ({
      demand,
      prob: demand === target ? 1 : 0,
    }));
  }

  return weights.map((weight, demand) => ({
    demand,
    prob: weight / total,
  }));
}

function readEconomics(economics) {
  const source = economics && typeof economics === "object" ? economics : {};
  return {
    sellingPrice: Number.isFinite(source.sellingPrice)
      ? source.sellingPrice
      : 0,
    variableCost: Number.isFinite(source.variableCost)
      ? source.variableCost
      : 0,
    salvageValue: Number.isFinite(source.salvageValue)
      ? source.salvageValue
      : 0,
  };
}

/**
 * Exact accounting for one bake quantity against one realized demand.
 * Unsold goods never enter revenue, and the stockout opportunity cost is
 * reported separately (never deducted a second time).
 */
export function evaluateSingleOutcome(bakeQuantity, demand, economics) {
  const { sellingPrice, variableCost, salvageValue } =
    readEconomics(economics);
  const quantity = Math.max(
    0,
    Number.isFinite(bakeQuantity) ? bakeQuantity : 0,
  );
  const realized = Math.max(0, Number.isFinite(demand) ? demand : 0);

  const unitsSold = Math.min(quantity, realized);
  const unsoldUnits = Math.max(0, quantity - realized);
  const lostSalesUnits = Math.max(0, realized - quantity);
  const salesRevenue = unitsSold * sellingPrice;
  const salvageRecovery = unsoldUnits * salvageValue;
  const productionCost = quantity * variableCost;
  const netContribution = salesRevenue + salvageRecovery - productionCost;
  const stockoutOpportunityCost =
    lostSalesUnits * Math.max(0, sellingPrice - variableCost);

  return {
    unitsSold,
    unsoldUnits,
    lostSalesUnits,
    salesRevenue: cleanMoney(salesRevenue),
    salvageRecovery: cleanMoney(salvageRecovery),
    productionCost: cleanMoney(productionCost),
    netContribution: cleanMoney(netContribution),
    stockoutOpportunityCost: cleanMoney(stockoutOpportunityCost),
  };
}

/**
 * Expected values for a bake quantity by direct summation over the full
 * discrete demand distribution.
 */
export function evaluateBakeQuantity(bakeQuantity, distribution, economics) {
  const points = Array.isArray(distribution) ? distribution : [];
  let expectedSold = 0;
  let expectedWaste = 0;
  let expectedLostSales = 0;
  let expectedRevenue = 0;
  let expectedSalvage = 0;
  let expectedNetContribution = 0;
  let expectedOpportunityCost = 0;
  let stockoutProbability = 0;
  let wasteProbability = 0;

  for (const point of points) {
    const prob = Number.isFinite(point.prob) ? point.prob : 0;
    if (prob === 0) {
      continue;
    }
    const outcome = evaluateSingleOutcome(
      bakeQuantity,
      point.demand,
      economics,
    );
    expectedSold += prob * outcome.unitsSold;
    expectedWaste += prob * outcome.unsoldUnits;
    expectedLostSales += prob * outcome.lostSalesUnits;
    expectedRevenue += prob * outcome.salesRevenue;
    expectedSalvage += prob * outcome.salvageRecovery;
    expectedNetContribution += prob * outcome.netContribution;
    expectedOpportunityCost += prob * outcome.stockoutOpportunityCost;
    if (point.demand > bakeQuantity) {
      stockoutProbability += prob;
    }
    if (point.demand < bakeQuantity) {
      wasteProbability += prob;
    }
  }

  const { variableCost } = readEconomics(economics);

  return {
    bakeQuantity,
    expectedSold,
    expectedWaste,
    expectedLostSales,
    expectedRevenue: cleanMoney(expectedRevenue),
    expectedSalvage: cleanMoney(expectedSalvage),
    productionCost: cleanMoney(bakeQuantity * variableCost),
    expectedNetContribution: cleanMoney(expectedNetContribution),
    expectedOpportunityCost: cleanMoney(expectedOpportunityCost),
    stockoutProbability,
    wasteProbability,
  };
}


function cumulativeProbabilities(distribution) {
  const cumulative = [];
  let running = 0;
  for (const point of distribution) {
    running += point.prob;
    cumulative.push(running);
  }
  return cumulative;
}

function quantileQuantity(distribution, cumulative, quantile) {
  if (!(quantile > 0)) {
    return 0;
  }
  const target = Math.min(quantile, 1);
  for (let index = 0; index < cumulative.length; index += 1) {
    if (cumulative[index] >= target) {
      return distribution[index].demand;
    }
  }
  return distribution[distribution.length - 1].demand;
}

function clampBake(value, max) {
  return Math.max(0, Math.min(max, Math.round(value)));
}

/**
 * Keep the three proof-table rows readable: distinct bake quantities while
 * preserving the recommended quantity whenever possible.
 */
function ensureDistinctQuantities(conservative, recommended, aggressive, max) {
  let low = clampBake(conservative, max);
  const base = clampBake(recommended, max);
  let high = clampBake(aggressive, max);

  if (low === base) {
    low = base > 0 ? base - 1 : Math.min(max, base + 1);
  }
  if (high === base) {
    high = base < max ? base + 1 : Math.max(0, base - 1);
  }
  if (low === high) {
    high = Math.min(max, Math.max(low, base) + 1);
  }
  if (low === base) {
    low = Math.max(0, base - 1);
  }

  return [low, base, high];
}

function scenarioProfit(bakeQuantity, demand, economics) {
  return evaluateSingleOutcome(bakeQuantity, demand, economics)
    .netContribution;
}

function buildScenarioMatrix({
  mean,
  std,
  recommendedBakeQuantity,
  maxDemand,
  demandScenarios,
  economics,
}) {
  const [conservativeQuantity, recommendedQuantity, aggressiveQuantity] =
    ensureDistinctQuantities(
      mean - 0.85 * std,
      recommendedBakeQuantity,
      mean + 1.15 * std,
      maxDemand,
    );

  const plans = [
    {
      key: "conservative",
      label: "Conservative",
      bakeQuantity: conservativeQuantity,
    },
    {
      key: "recommended",
      label: "Recommended",
      bakeQuantity: recommendedQuantity,
    },
    {
      key: "aggressive",
      label: "Aggressive",
      bakeQuantity: aggressiveQuantity,
    },
  ];

  const [lowScenario, baseScenario, highScenario] = demandScenarios;

  const rows = plans.map((plan) => {
    const lowProfit = scenarioProfit(
      plan.bakeQuantity,
      lowScenario.demand,
      economics,
    );
    const baseProfit = scenarioProfit(
      plan.bakeQuantity,
      baseScenario.demand,
      economics,
    );
    const highProfit = scenarioProfit(
      plan.bakeQuantity,
      highScenario.demand,
      economics,
    );
    const weightedExpectedProfit = cleanMoney(
      0.25 * lowProfit + 0.5 * baseProfit + 0.25 * highProfit,
    );
    return {
      ...plan,
      lowProfit,
      baseProfit,
      highProfit,
      weightedExpectedProfit,
      isBest: false,
    };
  });

  const bestProfit = Math.max(...rows.map((row) => row.weightedExpectedProfit));
  for (const row of rows) {
    row.isBest = Math.abs(row.weightedExpectedProfit - bestProfit) <= 1e-9;
  }

  return rows;
}


function buildVerdict({
  negativeMargin,
  criticalFractile,
  plannedBakeQuantity,
  recommendedBakeQuantity,
  plannedMetrics,
  optimalMetrics,
  sellingPrice,
  variableCost,
  overageCost,
}) {
  if (negativeMargin) {
    return {
      state: "negative",
      label: "Negative unit margin — do not bake",
      summary: `Each unit costs ${formatUsd(variableCost)} to make but sells for ${formatUsd(sellingPrice)}. Every sale loses money, so the profit-maximizing bake is 0 units. Raise the price above the variable cost or cut ingredient cost before baking.`,
    };
  }

  const materiality = Math.max(2, Math.round(recommendedBakeQuantity * 0.1));
  const difference = plannedBakeQuantity - recommendedBakeQuantity;
  const profitGap = cleanMoney(
    plannedMetrics.expectedNetContribution -
      optimalMetrics.expectedNetContribution,
  );

  if (Math.abs(difference) > materiality) {
    const direction = difference > 0 ? "above" : "below";
    const perishableNote =
      criticalFractile < 0.5
        ? " Unsold units cost more than missed sales here, so baking above the recommendation is especially expensive."
        : "";
    return {
      state: "caution",
      label: "Planned bake differs from the recommendation",
      summary: `You plan ${formatUnits(plannedBakeQuantity)}, ${formatUnits(Math.abs(difference))} ${direction} the recommended ${formatUnits(recommendedBakeQuantity)}. Expected contribution is ${formatSignedUsd(profitGap)} versus the best available plan.${perishableNote}`,
    };
  }

  if (criticalFractile < 0.5) {
    return {
      state: "caution",
      label: "High-cost perishable — bake conservatively",
      summary: `The critical fractile is ${formatPercent(criticalFractile * 100)}, below 50%: an unsold unit costs ${formatUsd(overageCost)} while a missed sale forgoes ${formatUsd(sellingPrice - variableCost)} in margin. A conservative bake protects profit better than an aggressive one.`,
    };
  }

  return {
    state: "positive",
    label: "Plan matches the profit-optimal bake",
    summary: `Baking ${formatUnits(plannedBakeQuantity)} is within ${formatUnits(materiality)} of the recommended ${formatUnits(recommendedBakeQuantity)}. Expected contribution is ${formatSignedUsd(plannedMetrics.expectedNetContribution)}; the best possible plan earns ${formatSignedUsd(optimalMetrics.expectedNetContribution)}.`,
  };
}


/**
 * Exact discrete newsvendor plan: critical fractile, target quantile by risk
 * tolerance, expected-value argmax, proof table, and an honest verdict.
 */
export function optimizeBakePlan({
  forecast,
  economics,
  riskTolerance,
  plannedBakeQuantity,
} = {}) {
  const mean = Math.max(
    0,
    Number.isFinite(forecast?.forecastMean) ? forecast.forecastMean : 0,
  );
  const std = Math.max(
    0.01,
    Number.isFinite(forecast?.forecastStd)
      ? forecast.forecastStd
      : Math.max(2, mean * 0.12),
  );
  const values = readEconomics(economics);
  const { sellingPrice, variableCost, salvageValue } = values;
  const tolerance = RISK_TOLERANCES.includes(riskTolerance)
    ? riskTolerance
    : DEFAULT_RISK_TOLERANCE;
  const plannedQuantity = Math.max(
    0,
    Math.round(
      Number.isFinite(plannedBakeQuantity) ? plannedBakeQuantity : mean,
    ),
  );

  const underageCost = Math.max(0, sellingPrice - variableCost);
  const overageCost = Math.max(0, variableCost - salvageValue);
  const negativeMargin = sellingPrice <= variableCost;

  let criticalFractile;
  if (negativeMargin) {
    criticalFractile = 0;
  } else if (underageCost > 0 && overageCost === 0) {
    criticalFractile = 1;
  } else {
    criticalFractile =
      underageCost + overageCost > 0
        ? underageCost / (underageCost + overageCost)
        : 0;
  }

  let targetQuantile;
  if (negativeMargin) {
    targetQuantile = 0;
  } else if (tolerance === "conservative") {
    targetQuantile = Math.min(criticalFractile, 0.55);
  } else if (tolerance === "high-availability") {
    targetQuantile = Math.max(criticalFractile, 0.85);
  } else if (overageCost === 0) {
    targetQuantile = Math.min(criticalFractile, 0.95);
  } else {
    targetQuantile = criticalFractile;
  }

  const maxDemand = Math.max(
    20,
    Math.ceil(mean + 4 * std),
    plannedQuantity + 10,
  );
  const distribution = buildDemandDistribution(mean, std, maxDemand);
  const cumulative = cumulativeProbabilities(distribution);

  let optimalBakeQuantity = 0;
  if (!negativeMargin) {
    let bestProfit = -Infinity;
    let massBelow = 0;
    let meanBelow = 0;
    for (let quantity = 0; quantity <= maxDemand; quantity += 1) {
      const expectedMinSold = meanBelow + quantity * (1 - massBelow);
      const expectedProfit =
        (sellingPrice - salvageValue) * expectedMinSold +
        (salvageValue - variableCost) * quantity;
      if (expectedProfit > bestProfit + 1e-9) {
        bestProfit = expectedProfit;
        optimalBakeQuantity = quantity;
      }
      const point = distribution[quantity];
      massBelow += point.prob;
      meanBelow += point.prob * quantity;
    }
  }

  const recommendedBakeQuantity = negativeMargin
    ? 0
    : quantileQuantity(distribution, cumulative, targetQuantile);

  const plannedMetrics = evaluateBakeQuantity(
    plannedQuantity,
    distribution,
    values,
  );
  const optimalMetrics = evaluateBakeQuantity(
    optimalBakeQuantity,
    distribution,
    values,
  );
  const recommendedMetrics = evaluateBakeQuantity(
    recommendedBakeQuantity,
    distribution,
    values,
  );

  const lowDemand = Math.max(0, Math.round(mean - 1.15 * std));
  const baseDemand = Math.max(0, Math.round(mean));
  const highDemand = Math.max(0, Math.round(mean + 1.15 * std));
  const demandScenarios = [
    { key: "low", label: "Low demand", probability: 0.25, demand: lowDemand },
    { key: "base", label: "Base demand", probability: 0.5, demand: baseDemand },
    {
      key: "high",
      label: "High demand",
      probability: 0.25,
      demand: highDemand,
    },
  ];

  const scenarioMatrix = buildScenarioMatrix({
    mean,
    std,
    recommendedBakeQuantity,
    maxDemand,
    demandScenarios,
    economics: values,
  });

  const verdict = buildVerdict({
    negativeMargin,
    criticalFractile,
    plannedBakeQuantity: plannedQuantity,
    recommendedBakeQuantity,
    plannedMetrics,
    optimalMetrics,
    sellingPrice,
    variableCost,
    overageCost,
  });

  return {
    forecastMean: mean,
    forecastStd: std,
    plannedBakeQuantity: plannedQuantity,
    underageCost,
    overageCost,
    criticalFractile,
    targetQuantile,
    optimalBakeQuantity,
    recommendedBakeQuantity,
    plannedMetrics,
    optimalMetrics,
    recommendedMetrics,
    scenarioMatrix,
    demandScenarios,
    verdict,
  };
}


const USD_FORMATTER = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const UNIT_FORMATTER = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 1,
});

const PERCENT_FORMATTER = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

function isMissing(value) {
  return value === null || value === undefined || !Number.isFinite(value);
}

export function formatUsd(value) {
  if (isMissing(value)) {
    return "—";
  }
  return USD_FORMATTER.format(value);
}

export function formatSignedUsd(value) {
  if (isMissing(value)) {
    return "—";
  }
  const formatted = USD_FORMATTER.format(Math.abs(value));
  if (value > 0) {
    return `+${formatted}`;
  }
  if (value < 0) {
    return `-${formatted}`;
  }
  return formatted;
}

export function formatUnits(value) {
  if (isMissing(value)) {
    return "—";
  }
  return `${UNIT_FORMATTER.format(value)} units`;
}

export function formatPercent(value) {
  if (isMissing(value)) {
    return "—";
  }
  return `${PERCENT_FORMATTER.format(value)}%`;
}

const INPUT_ID_MAP = {
  "selling-price": "sellingPrice",
  "variable-cost": "variableCost",
  "salvage-value": "salvageValue",
  "stockout-uplift": "stockoutUpliftPercent",
  "bake-quantity": "bakeQuantity",
};

const PRODUCT_FIELD_MAP = {
  sellingPrice: "price",
  variableCost: "variableCost",
  salvageValue: "salvageValue",
};

function clearNode(node) {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

function buildFormulaTrace(values, forecast, plan, backtests) {
  const methodLabel =
    METHOD_LABELS[forecast.usedMethod] ?? METHOD_LABELS["same-weekday-avg"];
  const censoringLabel =
    CENSORING_LABELS[values.censoringMode] ?? values.censoringMode;
  const upliftLine =
    values.censoringMode === "censoring-adjusted"
      ? `sellout days use sold × (1 + ${formatPercent(values.stockoutUpliftPercent)})`
      : "sellout days keep raw sold counts (no uplift)";
  const riskLabel =
    RISK_LABELS[values.riskTolerance] ?? values.riskTolerance;

  return [
    `Forecast (${methodLabel}): ${formatUnits(forecast.forecastMean)} mean from ${forecast.comparableCount} comparable day(s); ${upliftLine}; spread ${formatUnits(forecast.forecastStd)}.`,
    `Critical fractile: C_u ${formatUsd(plan.underageCost)} / (C_u ${formatUsd(plan.underageCost)} + C_o ${formatUsd(plan.overageCost)}) = ${formatPercent(plan.criticalFractile * 100)}; ${riskLabel} target quantile ${formatPercent(plan.targetQuantile * 100)}.`,
    `Bake plan: ${formatUnits(plan.recommendedBakeQuantity)} recommended, ${formatUnits(plan.optimalBakeQuantity)} expected-value optimum, ${formatUnits(plan.plannedBakeQuantity)} planned.`,
    `Planned economics: ${formatUsd(plan.plannedMetrics.expectedRevenue)} expected revenue + ${formatUsd(plan.plannedMetrics.expectedSalvage)} salvage − ${formatUsd(plan.plannedMetrics.productionCost)} production = ${formatSignedUsd(plan.plannedMetrics.expectedNetContribution)} expected contribution; ${formatUsd(plan.plannedMetrics.expectedOpportunityCost)} stockout opportunity cost is tracked separately.`,
    `Walk-forward backtest (${censoringLabel}): same-weekday MAE ${formatUnits(backtests.weekday.mae)} (${backtests.weekday.scoredDays} scored), recent-7 MAE ${formatUnits(backtests.recent.mae)} (${backtests.recent.scoredDays} scored). Censored days are never scored.`,
  ].join("\n");
}


/**
 * Wire the simulator form and proof tables. Returns null when the expected
 * markup is absent so the module can be imported in non-DOM environments.
 */
export function initBakerySimulator(root = undefined) {
  const scope = root ?? (typeof document !== "undefined" ? document : null);
  if (!scope || typeof scope.querySelector !== "function") {
    return null;
  }

  const form = scope.querySelector("#bakery-simulator-form");
  if (!form) {
    return null;
  }
  const doc = form.ownerDocument ?? scope;

  const productButtons = Array.from(scope.querySelectorAll("[data-product]"));
  const resetButton = scope.querySelector("[data-action='reset']");
  const useRecommendedButton = scope.querySelector(
    "[data-action='use-recommended']",
  );
  const weekdaySelect = scope.querySelector("#target-weekday");
  const methodSelect = scope.querySelector("#forecast-method");
  const censoringInputs = Array.from(
    scope.querySelectorAll("input[name='censoringMode']"),
  );
  const upliftField = scope.querySelector("#field-stockout-uplift");
  const riskSelect = scope.querySelector("#risk-tolerance");
  const matrixBody = scope.querySelector("tbody[data-matrix-body]");
  const historyBody = scope.querySelector("tbody[data-history-body]");

  const inputs = {};
  for (const [id, key] of Object.entries(INPUT_ID_MAP)) {
    const input = scope.querySelector(`#${id}`);
    if (input) {
      inputs[key] = input;
    }
  }
  const bakeInput = inputs.bakeQuantity ?? null;

  const defaultProduct = SYNTHETIC_PRODUCTS[DEFAULT_PRODUCT_KEY];
  let activeProductKey = productButtons[0]?.getAttribute("data-product");
  if (!SYNTHETIC_PRODUCTS[activeProductKey]) {
    activeProductKey = DEFAULT_PRODUCT_KEY;
  }

  function activeProduct() {
    return SYNTHETIC_PRODUCTS[activeProductKey] ?? defaultProduct;
  }

  function readCensoringMode() {
    const checked = censoringInputs.find((input) => input.checked);
    if (checked) {
      return checked.value;
    }
    if (censoringInputs.length === 0) {
      return DEFAULT_CENSORING_MODE;
    }
    return "";
  }

  function syncCensoringFields(mode) {
    if (upliftField) {
      upliftField.hidden = mode === "naive-sold";
    }
  }

  function readInputs() {
    const product = activeProduct();
    const raw = {
      targetWeekday: weekdaySelect
        ? weekdaySelect.value
        : DEFAULT_TARGET_WEEKDAY,
      forecastMethod: methodSelect
        ? methodSelect.value
        : DEFAULT_FORECAST_METHOD,
      censoringMode: readCensoringMode(),
      riskTolerance: riskSelect ? riskSelect.value : DEFAULT_RISK_TOLERANCE,
    };
    for (const [id, key] of Object.entries(INPUT_ID_MAP)) {
      const input = inputs[key];
      if (input) {
        raw[key] = input.value;
        continue;
      }
      if (key === "bakeQuantity") {
        const last = product.history[product.history.length - 1];
        raw[key] = String(Math.round(last?.sold ?? 0));
        continue;
      }
      raw[key] = String(product[PRODUCT_FIELD_MAP[key]] ?? "");
    }
    return raw;
  }

  function applyProductEconomics(product) {
    if (!product) {
      return;
    }
    for (const [key, productKey] of Object.entries(PRODUCT_FIELD_MAP)) {
      const input = inputs[key];
      if (input) {
        input.value = String(product[productKey]);
      }
    }
  }

  function updateProductButtons() {
    for (const button of productButtons) {
      button.setAttribute(
        "aria-pressed",
        button.getAttribute("data-product") === activeProductKey
          ? "true"
          : "false",
      );
    }
  }

  function clearErrors() {
    for (const id of Object.keys(INPUT_ID_MAP)) {
      const error = scope.querySelector(`#error-${id}`);
      if (error) {
        error.textContent = "";
        error.hidden = true;
      }
      const input = inputs[INPUT_ID_MAP[id]] ?? scope.querySelector(`#${id}`);
      if (input) {
        input.removeAttribute("aria-invalid");
      }
    }
  }

  function showErrors(errors) {
    for (const [id, key] of Object.entries(INPUT_ID_MAP)) {
      const message = errors[key];
      const error = scope.querySelector(`#error-${id}`);
      const input = inputs[key] ?? scope.querySelector(`#${id}`);
      if (error) {
        error.textContent = message ?? "";
        error.hidden = !message;
      }
      if (input) {
        if (message) {
          input.setAttribute("aria-invalid", "true");
        } else {
          input.removeAttribute("aria-invalid");
        }
      }
    }
  }

  function setBakeToRecommended() {
    if (!bakeInput) {
      return;
    }
    const product = activeProduct();
    const raw = readInputs();
    const uplift = toFiniteNumber(raw.stockoutUpliftPercent);
    const price = toFiniteNumber(raw.sellingPrice);
    const cost = toFiniteNumber(raw.variableCost);
    const salvage = toFiniteNumber(raw.salvageValue);
    if (![price, cost, salvage].every(Number.isFinite)) {
      return;
    }
    const forecast = computeDemandForecast(product.history, {
      targetWeekday: raw.targetWeekday,
      forecastMethod: raw.forecastMethod,
      censoringMode: raw.censoringMode,
      stockoutUpliftPercent: Number.isFinite(uplift)
        ? uplift
        : DEFAULT_STOCKOUT_UPLIFT_PERCENT,
    });
    const plan = optimizeBakePlan({
      forecast,
      economics: {
        sellingPrice: price,
        variableCost: cost,
        salvageValue: salvage,
      },
      riskTolerance: raw.riskTolerance,
      plannedBakeQuantity: 0,
    });
    bakeInput.value = String(plan.recommendedBakeQuantity);
  }


  function setOutput(name, value) {
    for (const node of scope.querySelectorAll(`[data-output='${name}']`)) {
      node.textContent = value;
    }
  }

  function setVerdictBadge(text, state) {
    for (const node of scope.querySelectorAll("[data-output='verdict-badge']")) {
      node.textContent = text;
      node.setAttribute("data-verdict-state", state);
    }
  }

  function setBannerHidden(selector, hidden) {
    for (const node of scope.querySelectorAll(selector)) {
      node.hidden = hidden;
    }
  }

  function renderMatrix(rows) {
    if (!matrixBody) {
      return;
    }
    clearNode(matrixBody);
    for (const row of rows) {
      const tr = doc.createElement("tr");
      if (row.isBest) {
        tr.className = "matrix-row matrix-row--best";
      }
      const planCell = doc.createElement("td");
      planCell.textContent = `${row.label} (${row.bakeQuantity})`;
      tr.appendChild(planCell);

      for (const profit of [row.lowProfit, row.baseProfit, row.highProfit]) {
        const cell = doc.createElement("td");
        cell.textContent = formatUsd(profit);
        tr.appendChild(cell);
      }

      const weightedCell = doc.createElement("td");
      weightedCell.textContent = row.isBest
        ? `${formatUsd(row.weightedExpectedProfit)} `
        : formatUsd(row.weightedExpectedProfit);
      if (row.isBest) {
        const bestPill = doc.createElement("span");
        bestPill.className = "status-pill status-pill--best";
        bestPill.textContent = "Best";
        weightedCell.appendChild(bestPill);
      }
      tr.appendChild(weightedCell);
      matrixBody.appendChild(tr);
    }
  }

  function renderHistory(rows, censoringMode, stockoutUpliftPercent) {
    if (!historyBody) {
      return;
    }
    clearNode(historyBody);
    for (const observation of rows) {
      const effectiveDemand = effectiveDemandFor(observation, {
        censoringMode,
        stockoutUpliftPercent,
      });
      const tr = doc.createElement("tr");

      const dateCell = doc.createElement("td");
      dateCell.textContent = observation.date;
      tr.appendChild(dateCell);

      const bakedCell = doc.createElement("td");
      bakedCell.textContent = String(observation.baked);
      tr.appendChild(bakedCell);

      const soldCell = doc.createElement("td");
      soldCell.textContent = String(observation.sold);
      tr.appendChild(soldCell);

      const statusCell = doc.createElement("td");
      const statusPill = doc.createElement("span");
      if (observation.censored === true) {
        statusPill.className = "status-pill status-pill--censored";
        statusPill.textContent = `Sold out ${observation.stockoutTime}`;
      } else {
        statusPill.className = "status-pill status-pill--open";
        statusPill.textContent = "Sold through close";
      }
      statusCell.appendChild(statusPill);
      tr.appendChild(statusCell);

      const usedCell = doc.createElement("td");
      usedCell.textContent = UNIT_FORMATTER.format(effectiveDemand);
      tr.appendChild(usedCell);

      historyBody.appendChild(tr);
    }
  }


  function render(values, { snapBake = false } = {}) {
    const history = activeProduct().history;
    const forecast = computeDemandForecast(history, {
      targetWeekday: values.targetWeekday,
      forecastMethod: values.forecastMethod,
      censoringMode: values.censoringMode,
      stockoutUpliftPercent: values.stockoutUpliftPercent,
    });
    const economics = {
      sellingPrice: values.sellingPrice,
      variableCost: values.variableCost,
      salvageValue: values.salvageValue,
    };

    let planned = values.bakeQuantity;
    let plan = optimizeBakePlan({
      forecast,
      economics,
      riskTolerance: values.riskTolerance,
      plannedBakeQuantity: planned,
    });

    if (snapBake && plan.recommendedBakeQuantity !== planned) {
      planned = plan.recommendedBakeQuantity;
      if (bakeInput) {
        bakeInput.value = String(planned);
      }
      plan = optimizeBakePlan({
        forecast,
        economics,
        riskTolerance: values.riskTolerance,
        plannedBakeQuantity: planned,
      });
    }

    const weekdayBacktest = runWalkForwardBacktest(history, {
      forecastMethod: "same-weekday-avg",
      censoringMode: values.censoringMode,
      stockoutUpliftPercent: values.stockoutUpliftPercent,
    });
    const recentBacktest = runWalkForwardBacktest(history, {
      forecastMethod: "recent-7-day",
      censoringMode: values.censoringMode,
      stockoutUpliftPercent: values.stockoutUpliftPercent,
    });

    setVerdictBadge(plan.verdict.label, plan.verdict.state);

    const censoringNote =
      values.censoringMode === "censoring-adjusted"
        ? forecast.censoredCount === 0
          ? "No sellout-censored days in this sample, so observed sales already equal demand."
          : `${forecast.censoredCount} sellout-censored day(s) in this sample use sold × (1 + ${formatPercent(values.stockoutUpliftPercent)}), an explicit illustrative uplift rather than observed demand.`
        : forecast.censoredCount === 0
          ? "Naive mode uses raw sold counts. No sellout-censored days in this sample, so no censoring bias applies."
          : `Naive mode uses raw sold counts, so the ${forecast.censoredCount} sellout-censored day(s) in this sample bias the forecast downward.`;

    const insufficientNote = forecast.insufficientWeekdayData
      ? (forecast.fallbackReason ??
        "Not enough comparable weekday history; using a trailing-history fallback.")
      : "";

    setBannerHidden("[data-censoring-banner]", forecast.censoredCount === 0);
    setBannerHidden(
      "[data-insufficient-banner]",
      !forecast.insufficientWeekdayData,
    );

    const plannedMetrics = plan.plannedMetrics;
    const outputs = {
      "verdict-summary": plan.verdict.summary,
      "censoring-note": censoringNote,
      "insufficient-note": insufficientNote,
      "recommended-bake": formatUnits(plan.recommendedBakeQuantity),
      "planned-bake": formatUnits(planned),
      "forecast-mean": formatUnits(forecast.forecastMean),
      "naive-mean": formatUnits(forecast.naiveSoldMean),
      "forecast-std": `±${formatUnits(forecast.forecastStd)}`,
      "critical-fractile": formatPercent(plan.criticalFractile * 100),
      "underage-cost": formatUsd(plan.underageCost),
      "overage-cost": formatUsd(plan.overageCost),
      "expected-profit": formatUsd(plannedMetrics.expectedNetContribution),
      "optimal-profit": formatUsd(plan.optimalMetrics.expectedNetContribution),
      "expected-sold": formatUnits(plannedMetrics.expectedSold),
      "expected-waste": formatUnits(plannedMetrics.expectedWaste),
      "expected-lost": formatUnits(plannedMetrics.expectedLostSales),
      "expected-revenue": formatUsd(plannedMetrics.expectedRevenue),
      "expected-salvage": formatUsd(plannedMetrics.expectedSalvage),
      "production-cost": formatUsd(plannedMetrics.productionCost),
      "opportunity-cost": formatUsd(plannedMetrics.expectedOpportunityCost),
      "stockout-prob": formatPercent(plannedMetrics.stockoutProbability * 100),
      "waste-prob": formatPercent(plannedMetrics.wasteProbability * 100),
      "backtest-weekday-mae": formatUnits(weekdayBacktest.mae),
      "backtest-recent-mae": formatUnits(recentBacktest.mae),
      "backtest-scored-days": `${weekdayBacktest.scoredDays} days`,
      "formula-trace": buildFormulaTrace(values, forecast, plan, {
        weekday: weekdayBacktest,
        recent: recentBacktest,
      }),
      "results-status": `${plan.verdict.label}. Planned ${formatUnits(planned)} versus recommended ${formatUnits(plan.recommendedBakeQuantity)}; expected contribution ${formatSignedUsd(plannedMetrics.expectedNetContribution)} versus optimal ${formatSignedUsd(plan.optimalMetrics.expectedNetContribution)}.`,
    };

    for (const [name, text] of Object.entries(outputs)) {
      setOutput(name, text);
    }

    renderMatrix(plan.scenarioMatrix);
    const displayedRows =
      forecast.usedMethod === "fallback-recent"
        ? history.slice(-7)
        : forecast.comparableRows;
    renderHistory(
      displayedRows,
      values.censoringMode,
      values.stockoutUpliftPercent,
    );

    return { forecast, plan, values };
  }


  function renderInvalid() {
    setVerdictBadge("Check inputs", "invalid");
    setOutput(
      "verdict-summary",
      "One or more fields need attention. Fix the highlighted inputs to recalculate the bake plan.",
    );
    setOutput("censoring-note", "");
    setOutput("insufficient-note", "");
    setOutput("results-status", "Fix the highlighted inputs to see the bake plan.");
    setBannerHidden("[data-censoring-banner]", true);
    setBannerHidden("[data-insufficient-banner]", true);
    if (matrixBody) {
      clearNode(matrixBody);
    }
    if (historyBody) {
      clearNode(historyBody);
    }
  }

  function handleFormEvent(event) {
    if (
      event &&
      event.type === "submit" &&
      typeof event.preventDefault === "function"
    ) {
      event.preventDefault();
    }

    syncCensoringFields(readCensoringMode());

    const { valid, values, errors } = validateInputs(readInputs());
    showErrors(errors);

    if (!valid) {
      renderInvalid();
      return null;
    }

    const directBakeEdit = Boolean(
      event &&
        event.target === bakeInput &&
        (event.type === "input" || event.type === "change"),
    );

    return render(values, { snapBake: !directBakeEdit });
  }

  function selectProduct(key) {
    const product = SYNTHETIC_PRODUCTS[key];
    if (!product) {
      return;
    }
    activeProductKey = key;
    applyProductEconomics(product);
    clearErrors();
    updateProductButtons();
    setBakeToRecommended();
    handleFormEvent(null);
  }

  function resetToDefaults() {
    activeProductKey = DEFAULT_PRODUCT_KEY;
    applyProductEconomics(SYNTHETIC_PRODUCTS[DEFAULT_PRODUCT_KEY]);
    if (weekdaySelect) {
      weekdaySelect.value = DEFAULT_TARGET_WEEKDAY;
    }
    if (methodSelect) {
      methodSelect.value = DEFAULT_FORECAST_METHOD;
    }
    for (const input of censoringInputs) {
      input.checked = input.value === DEFAULT_CENSORING_MODE;
    }
    if (inputs.stockoutUpliftPercent) {
      inputs.stockoutUpliftPercent.value = String(
        DEFAULT_STOCKOUT_UPLIFT_PERCENT,
      );
    }
    if (riskSelect) {
      riskSelect.value = DEFAULT_RISK_TOLERANCE;
    }
    clearErrors();
    updateProductButtons();
    syncCensoringFields(readCensoringMode());
    setBakeToRecommended();
    handleFormEvent(null);
  }

  form.addEventListener("submit", handleFormEvent);
  form.addEventListener("input", handleFormEvent);
  form.addEventListener("change", handleFormEvent);

  for (const button of productButtons) {
    button.addEventListener("click", () => {
      selectProduct(button.getAttribute("data-product"));
    });
  }

  if (resetButton) {
    resetButton.addEventListener("click", () => {
      resetToDefaults();
    });
  }

  if (useRecommendedButton) {
    useRecommendedButton.addEventListener("click", () => {
      setBakeToRecommended();
      handleFormEvent(null);
    });
  }

  clearErrors();
  updateProductButtons();
  syncCensoringFields(readCensoringMode());

  const initial = validateInputs(readInputs());
  if (initial.valid) {
    render(initial.values, { snapBake: false });
  } else {
    applyProductEconomics(activeProduct());
    setBakeToRecommended();
    const retry = validateInputs(readInputs());
    if (retry.valid) {
      render(retry.values, { snapBake: false });
    } else {
      renderInvalid();
    }
  }

  return {
    render,
    handleSubmit: handleFormEvent,
    readInputs,
    syncCensoringFields,
    selectProduct,
  };
}

if (typeof document !== "undefined") {
  const boot = () => initBakerySimulator(document);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
}

