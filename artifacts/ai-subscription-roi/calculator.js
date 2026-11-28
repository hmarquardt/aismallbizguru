/**
 * AI Subscription ROI Calculator
 *
 * Deterministic Year 1 break-even model for a small-business AI subscription.
 * Formulas and bounds follow ./methodology.md. This module performs no network
 * requests and stores nothing: every calculation runs locally in memory.
 */

export const DEFAULT_INPUTS = {
  annualSubscriptionPerSeat: 240,
  seats: 2,
  monthlyUsageCost: 15,
  hourlyValue: 65,
  setupHours: 8,
  monthlyMaintenanceHours: 1.5,
  expectedMonthlyHoursSaved: 6,
};

export const SCENARIOS = {
  "solo-assistant": {
    label: "Solo owner · Writing & admin assistant",
    inputs: {
      annualSubscriptionPerSeat: 240,
      seats: 1,
      monthlyUsageCost: 0,
      hourlyValue: 75,
      setupHours: 4,
      monthlyMaintenanceHours: 1,
      expectedMonthlyHoursSaved: 5,
    },
  },
  "team-seats": {
    label: "3-person office · Team AI seats",
    inputs: {
      annualSubscriptionPerSeat: 360,
      seats: 3,
      monthlyUsageCost: 30,
      hourlyValue: 55,
      setupHours: 12,
      monthlyMaintenanceHours: 3,
      expectedMonthlyHoursSaved: 6,
    },
  },
  "tool-sprawl": {
    label: "Over-subscribed stack · Tool sprawl",
    inputs: {
      annualSubscriptionPerSeat: 600,
      seats: 5,
      monthlyUsageCost: 100,
      hourlyValue: 50,
      setupHours: 20,
      monthlyMaintenanceHours: 6,
      expectedMonthlyHoursSaved: 6,
    },
  },
};

export const INPUT_SPECS = {
  annualSubscriptionPerSeat: {
    label: "Annual subscription per seat",
    unit: "USD / year",
    min: 0,
    max: 100000,
    integer: false,
    step: 10,
  },
  seats: {
    label: "Seats / licenses",
    unit: "count",
    min: 1,
    max: 500,
    integer: true,
    step: 1,
  },
  monthlyUsageCost: {
    label: "Extra monthly usage / API fees",
    unit: "USD / month",
    min: 0,
    max: 50000,
    integer: false,
    step: 5,
  },
  hourlyValue: {
    label: "Hourly value of time",
    unit: "USD / hour",
    min: 1,
    max: 2000,
    integer: false,
    step: 5,
  },
  setupHours: {
    label: "One-time setup & training",
    unit: "hours",
    min: 0,
    max: 2000,
    integer: false,
    step: 1,
  },
  monthlyMaintenanceHours: {
    label: "Ongoing monthly maintenance & review",
    unit: "hours / month",
    min: 0,
    max: 500,
    integer: false,
    step: 0.5,
  },
  expectedMonthlyHoursSaved: {
    label: "Expected gross time saved (all seats)",
    unit: "hours / month",
    min: 0,
    max: 5000,
    integer: false,
    step: 1,
  },
};

const FIELD_KEYS = Object.keys(INPUT_SPECS);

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

function formatNumber(value) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(
    value,
  );
}

/**
 * Validate raw form values.
 * Returns numeric `values` (NaN where a field could not be parsed) plus
 * plain-English `errors` keyed by field name.
 */
export function validateInputs(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const values = {};
  const errors = {};

  for (const key of FIELD_KEYS) {
    const spec = INPUT_SPECS[key];
    const value = toFiniteNumber(source[key]);
    values[key] = value;

    if (!Number.isFinite(value)) {
      const isEmpty =
        source[key] === undefined ||
        source[key] === null ||
        (typeof source[key] === "string" && source[key].trim() === "");
      errors[key] = isEmpty
        ? `${spec.label} is required. Enter a number.`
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
      errors[key] = `${spec.label} must be a whole number.`;
    }
  }

  return { valid: Object.keys(errors).length === 0, values, errors };
}

function computeShares(totalCost, costs) {
  if (!(totalCost > 0)) {
    return { software: 0, setup: 0, maintenance: 0 };
  }

  const parts = [
    { key: "software", exact: (costs.software / totalCost) * 100 },
    { key: "setup", exact: (costs.setup / totalCost) * 100 },
    { key: "maintenance", exact: (costs.maintenance / totalCost) * 100 },
  ];

  const shares = {};
  let allocated = 0;
  for (const part of parts) {
    shares[part.key] = Math.floor(part.exact);
    allocated += shares[part.key];
  }

  const remainder = 100 - allocated;
  if (remainder > 0) {
    const ranked = [...parts].sort((a, b) => (b.exact % 1) - (a.exact % 1));
    for (let i = 0; i < remainder; i += 1) {
      shares[ranked[i % ranked.length].key] += 1;
    }
  }

  return shares;
}

/**
 * Calculate the complete Year 1 model for validated `values`.
 * Expects the numeric shape returned by validateInputs().values.
 * Amounts stay exact so totals reconcile; formatters round for display.
 */
export function calculateSubscriptionRoi(values) {
  const annualSubscriptionPerSeat = values.annualSubscriptionPerSeat;
  const seats = values.seats;
  const monthlyUsageCost = values.monthlyUsageCost;
  const hourlyValue = values.hourlyValue;
  const setupHours = values.setupHours;
  const monthlyMaintenanceHours = values.monthlyMaintenanceHours;
  const expectedMonthlyHoursSaved = values.expectedMonthlyHoursSaved;

  const annualSubscriptionCost = annualSubscriptionPerSeat * seats;
  const annualUsageCost = monthlyUsageCost * 12;
  const annualDirectSoftwareCost = annualSubscriptionCost + annualUsageCost;

  const setupCost = setupHours * hourlyValue;
  const annualMaintenanceHours = monthlyMaintenanceHours * 12;
  const annualMaintenanceCost = annualMaintenanceHours * hourlyValue;

  const firstYearTotalCost =
    annualDirectSoftwareCost + setupCost + annualMaintenanceCost;

  const firstYearBreakEvenHoursTotal = firstYearTotalCost / hourlyValue;
  const firstYearBreakEvenHoursPerMonth = firstYearBreakEvenHoursTotal / 12;
  const firstYearBreakEvenHoursPerWeek = firstYearBreakEvenHoursTotal / 52;
  const yearTwoBreakEvenHoursPerMonth =
    (annualDirectSoftwareCost / hourlyValue + annualMaintenanceHours) / 12;

  const annualGrossSavingsValue =
    expectedMonthlyHoursSaved * 12 * hourlyValue;
  const firstYearNetValue = annualGrossSavingsValue - firstYearTotalCost;
  const firstYearRoiPercent =
    firstYearTotalCost > 0
      ? (firstYearNetValue / firstYearTotalCost) * 100
      : null;

  const ongoingMonthlyCashCost = annualDirectSoftwareCost / 12;
  const ongoingMonthlyTotalCost =
    ongoingMonthlyCashCost + monthlyMaintenanceHours * hourlyValue;
  const netMonthlyContribution =
    expectedMonthlyHoursSaved * hourlyValue - ongoingMonthlyTotalCost;

  let paybackMonths;
  if (netMonthlyContribution <= 0) {
    paybackMonths = null;
  } else if (setupCost === 0) {
    paybackMonths = 0;
  } else {
    paybackMonths = setupCost / netMonthlyContribution;
  }

  const costShares = computeShares(firstYearTotalCost, {
    software: annualDirectSoftwareCost,
    setup: setupCost,
    maintenance: annualMaintenanceCost,
  });

  const verdict = buildVerdict({
    firstYearTotalCost,
    firstYearNetValue,
    netMonthlyContribution,
    expectedMonthlyHoursSaved,
  });

  return {
    annualSubscriptionCost,
    annualUsageCost,
    annualDirectSoftwareCost,
    setupCost,
    annualMaintenanceHours,
    annualMaintenanceCost,
    firstYearTotalCost,
    ongoingMonthlyCashCost,
    ongoingMonthlyTotalCost,
    firstYearBreakEvenHoursTotal,
    firstYearBreakEvenHoursPerMonth,
    firstYearBreakEvenHoursPerWeek,
    yearTwoBreakEvenHoursPerMonth,
    netMonthlyHoursSaved: expectedMonthlyHoursSaved - monthlyMaintenanceHours,
    annualGrossSavingsValue,
    firstYearNetValue,
    firstYearRoiPercent,
    netMonthlyContribution,
    paybackMonths,
    costShares,
    verdict,
  };
}

function buildVerdict({
  firstYearTotalCost,
  firstYearNetValue,
  netMonthlyContribution,
  expectedMonthlyHoursSaved,
}) {
  if (firstYearTotalCost === 0 && expectedMonthlyHoursSaved === 0) {
    return {
      state: "neutral",
      label: "Zero cost & zero savings",
      summary:
        "No cost and no modeled time savings. Enter a real subscription price and the hours you expect the tool to return.",
    };
  }

  if (netMonthlyContribution <= 0) {
    return {
      state: "negative",
      label: "Does not break even",
      summary:
        "Monthly upkeep and cash cost meet or exceed the value of the hours saved. Cut seats or usage fees, or raise expected savings before subscribing.",
    };
  }

  if (firstYearNetValue < 0) {
    return {
      state: "caution",
      label: "Pays back after Year 1",
      summary:
        "The monthly run-rate is positive, but setup and first-year costs are not recovered within 12 months.",
    };
  }

  return {
    state: "positive",
    label: "Breaks even in Year 1",
    summary:
      "Modeled time savings exceed total first-year cost. Confirm the saved hours turn into billable work, avoided overtime, or reduced spend.",
  };
}

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const preciseCurrencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

const countFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

const oneDecimalFormatter = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function formatCurrency(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return currencyFormatter.format(value);
}

export function formatSignedCurrency(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  const formatted = currencyFormatter.format(Math.abs(value));
  if (value > 0) {
    return `+${formatted}`;
  }
  if (value < 0) {
    return `-${formatted}`;
  }
  return formatted;
}

export function formatHours(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return `${oneDecimalFormatter.format(value)} hrs`;
}

export function formatPercent(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  const formatted = oneDecimalFormatter.format(Math.abs(value));
  if (value > 0) {
    return `+${formatted}%`;
  }
  if (value < 0) {
    return `-${formatted}%`;
  }
  return `${formatted}%`;
}

export function formatPayback(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Never";
  }
  if (value === 0) {
    return "Immediate";
  }
  const months = oneDecimalFormatter.format(value);
  return `${months} ${value === 1 ? "month" : "months"}`;
}

function formatPreciseCurrency(value) {
  return preciseCurrencyFormatter.format(value);
}

function buildFormulaTrace(values, result) {
  const seatsLabel = values.seats === 1 ? "seat" : "seats";
  return [
    `Subscription: ${formatPreciseCurrency(values.annualSubscriptionPerSeat)}/yr × ${countFormatter.format(values.seats)} ${seatsLabel} = ${formatPreciseCurrency(result.annualSubscriptionCost)}`,
    `Usage/API: ${formatPreciseCurrency(values.monthlyUsageCost)}/mo × 12 = ${formatPreciseCurrency(result.annualUsageCost)}`,
    `Direct software: ${formatPreciseCurrency(result.annualSubscriptionCost)} + ${formatPreciseCurrency(result.annualUsageCost)} = ${formatPreciseCurrency(result.annualDirectSoftwareCost)}`,
    `Setup & training: ${formatHours(values.setupHours)} × ${formatPreciseCurrency(values.hourlyValue)} = ${formatPreciseCurrency(result.setupCost)}`,
    `Maintenance: ${formatHours(values.monthlyMaintenanceHours)}/mo × 12 = ${formatHours(result.annualMaintenanceHours)} × ${formatPreciseCurrency(values.hourlyValue)} = ${formatPreciseCurrency(result.annualMaintenanceCost)}`,
    `Year 1 total: ${formatPreciseCurrency(result.annualDirectSoftwareCost)} + ${formatPreciseCurrency(result.setupCost)} + ${formatPreciseCurrency(result.annualMaintenanceCost)} = ${formatPreciseCurrency(result.firstYearTotalCost)}`,
    `Break-even: ${formatPreciseCurrency(result.firstYearTotalCost)} ÷ ${formatPreciseCurrency(values.hourlyValue)} = ${formatHours(result.firstYearBreakEvenHoursTotal)} total · ${formatHours(result.firstYearBreakEvenHoursPerMonth)}/mo · ${formatHours(result.firstYearBreakEvenHoursPerWeek)}/wk`,
    `Run-rate: ${formatPreciseCurrency(result.ongoingMonthlyCashCost)}/mo cash + ${formatHours(values.monthlyMaintenanceHours)} × ${formatPreciseCurrency(values.hourlyValue)} = ${formatPreciseCurrency(result.ongoingMonthlyTotalCost)}/mo`,
    `Net monthly: ${formatHours(values.expectedMonthlyHoursSaved)} × ${formatPreciseCurrency(values.hourlyValue)} − ${formatPreciseCurrency(result.ongoingMonthlyTotalCost)} = ${formatPreciseCurrency(result.netMonthlyContribution)}`,
    `Payback: ${formatPayback(result.paybackMonths)}`,
  ].join("\n");
}

const INPUT_ID_MAP = {
  "annual-subscription": "annualSubscriptionPerSeat",
  seats: "seats",
  "monthly-usage": "monthlyUsageCost",
  "hourly-value": "hourlyValue",
  "setup-hours": "setupHours",
  "monthly-maintenance": "monthlyMaintenanceHours",
  "monthly-saved": "expectedMonthlyHoursSaved",
};

const OUTPUT_FIELDS = {
  "verdict-summary": (result) => result.verdict.summary,
  "break-even-monthly": (result) =>
    `${formatHours(result.firstYearBreakEvenHoursPerMonth)}/mo`,
  "break-even-weekly": (result) =>
    `${formatHours(result.firstYearBreakEvenHoursPerWeek)}/wk`,
  "break-even-total": (result) =>
    `${formatHours(result.firstYearBreakEvenHoursTotal)} total`,
  "year-two-break-even": (result) =>
    `${formatHours(result.yearTwoBreakEvenHoursPerMonth)}/mo`,
  "payback-months": (result) => formatPayback(result.paybackMonths),
  "first-year-net": (result) => formatSignedCurrency(result.firstYearNetValue),
  "first-year-roi": (result) => formatPercent(result.firstYearRoiPercent),
  "first-year-total-cost": (result) => formatCurrency(result.firstYearTotalCost),
  "annual-direct-cost": (result) =>
    formatCurrency(result.annualDirectSoftwareCost),
  "annual-subscription-cost": (result) =>
    formatCurrency(result.annualSubscriptionCost),
  "annual-usage-cost": (result) => formatCurrency(result.annualUsageCost),
  "setup-cost": (result) => formatCurrency(result.setupCost),
  "maintenance-cost": (result) => formatCurrency(result.annualMaintenanceCost),
  "gross-savings-value": (result) =>
    formatCurrency(result.annualGrossSavingsValue),
  "net-monthly-hours": (result) =>
    `${result.netMonthlyHoursSaved > 0 ? "+" : ""}${formatHours(result.netMonthlyHoursSaved)}/mo`,
  "net-monthly-contribution": (result) =>
    `${formatSignedCurrency(result.netMonthlyContribution)}/mo`,
};

export function initCalculator(root = undefined) {
  const scope = root ?? (typeof document !== "undefined" ? document : null);
  if (!scope || typeof scope.querySelector !== "function") {
    return null;
  }

  const form = scope.querySelector("#roi-calculator-form");
  if (!form) {
    return null;
  }

  const inputs = {};
  for (const [id, key] of Object.entries(INPUT_ID_MAP)) {
    const input = scope.querySelector(`#${id}`);
    if (input) {
      inputs[key] = input;
    }
  }

  const scenarioButtons = Array.from(scope.querySelectorAll("[data-scenario]"));
  const resetButton = scope.querySelector("[data-action='reset']");

  function setInputValues(values) {
    for (const [key, input] of Object.entries(inputs)) {
      const next = values[key];
      if (typeof next === "number" && Number.isFinite(next)) {
        input.value = String(next);
      }
    }
  }

  function clearErrors() {
    for (const id of Object.keys(INPUT_ID_MAP)) {
      const error = scope.querySelector(`#error-${id}`);
      if (error) {
        error.textContent = "";
        error.hidden = true;
      }
      const input = scope.querySelector(`#${id}`);
      if (input) {
        input.removeAttribute("aria-invalid");
      }
    }
  }

  function showErrors(errors) {
    for (const [id, key] of Object.entries(INPUT_ID_MAP)) {
      const message = errors[key];
      const error = scope.querySelector(`#error-${id}`);
      const input = scope.querySelector(`#${id}`);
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

  function render(values) {
    const result = calculateSubscriptionRoi(values);

    const badge = scope.querySelector("[data-output='verdict-badge']");
    if (badge) {
      badge.textContent = result.verdict.label;
      badge.setAttribute("data-verdict-state", result.verdict.state);
    }

    for (const [name, read] of Object.entries(OUTPUT_FIELDS)) {
      const value = read(result);
      const nodes =
        typeof scope.querySelectorAll === "function"
          ? scope.querySelectorAll(`[data-output='${name}']`)
          : [];
      if (nodes.length > 0) {
        for (const node of nodes) {
          node.textContent = value;
        }
      } else {
        const node = scope.querySelector(`[data-output='${name}']`);
        if (node) {
          node.textContent = value;
        }
      }
    }

    const trace = scope.querySelector("[data-output='formula-trace']");
    if (trace) {
      trace.textContent = buildFormulaTrace(values, result);
    }

    const status = scope.querySelector("[data-output='results-status']");
    if (status) {
      status.textContent = `${result.verdict.label}. Year 1 break-even: ${formatHours(result.firstYearBreakEvenHoursPerMonth)} per month.`;
    }

    const shares = result.costShares;
    for (const key of ["software", "setup", "maintenance"]) {
      const bar = scope.querySelector(`progress[data-bar='${key}']`);
      if (bar) {
        bar.value = shares[key];
        bar.setAttribute("aria-valuetext", `${shares[key]}% of Year 1 cost`);
      }
    }

    return result;
  }

  function readInputs() {
    const raw = {};
    for (const [id, key] of Object.entries(INPUT_ID_MAP)) {
      const input = inputs[key] ?? scope.querySelector(`#${id}`);
      raw[key] = input ? input.value : "";
    }
    return raw;
  }

  function updateAriaPressed(activeScenario) {
    for (const button of scenarioButtons) {
      button.setAttribute(
        "aria-pressed",
        button.getAttribute("data-scenario") === activeScenario
          ? "true"
          : "false",
      );
    }
  }

  function handleSubmit(event) {
    if (event && event.type === "submit" && typeof event.preventDefault === "function") {
      event.preventDefault();
    }
    const { valid, values, errors } = validateInputs(readInputs());
    showErrors(errors);
    if (!valid) {
      const badge = scope.querySelector("[data-output='verdict-badge']");
      if (badge) {
        badge.textContent = "Check inputs";
        badge.setAttribute("data-verdict-state", "invalid");
      }
      const summary = scope.querySelector("[data-output='verdict-summary']");
      if (summary) {
        summary.textContent =
          "One or more fields need attention. Fix the highlighted inputs to recalculate.";
      }
      const status = scope.querySelector("[data-output='results-status']");
      if (status) {
        status.textContent = "Fix the highlighted inputs to see results.";
      }
      return null;
    }
    updateAriaPressed(null);
    return render(values);
  }

  form.addEventListener("submit", handleSubmit);
  form.addEventListener("input", handleSubmit);
  form.addEventListener("change", handleSubmit);

  for (const button of scenarioButtons) {
    button.addEventListener("click", () => {
      const key = button.getAttribute("data-scenario");
      const scenario = SCENARIOS[key];
      if (!scenario) {
        return;
      }
      clearErrors();
      setInputValues(scenario.inputs);
      updateAriaPressed(key);
      render(scenario.inputs);
    });
  }

  if (resetButton) {
    resetButton.addEventListener("click", () => {
      clearErrors();
      setInputValues(DEFAULT_INPUTS);
      updateAriaPressed(null);
      render(DEFAULT_INPUTS);
    });
  }

  clearErrors();
  updateAriaPressed(null);

  const initial = validateInputs(readInputs());
  if (initial.valid) {
    render(initial.values);
  } else {
    setInputValues(DEFAULT_INPUTS);
    render(DEFAULT_INPUTS);
  }

  return { render, handleSubmit, readInputs };
}

if (typeof document !== "undefined") {
  const boot = () => initCalculator(document);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
}
