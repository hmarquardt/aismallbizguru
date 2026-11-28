/**
 * Model Routing Economics Calculator
 *
 * Deterministic monthly operating model comparing premium-model-only execution
 * against cheap-first routing with escalation. Formulas and bounds follow
 * ./methodology.md. This module performs no network calls and stores nothing:
 * every calculation runs locally in memory.
 */

export const DEFAULT_INPUTS = {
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
};

export const SCENARIOS = {
  "verified-routing-wins": {
    label: "Verified invoice extraction (routing wins)",
    inputs: {
      monthlyTasks: 25000,
      cheapCostPerAttempt: 0.0015,
      premiumCostPerAttempt: 0.025,
      evaluationMode: "external-verifier",
      verifierCostPerTask: 0.0002,
      escalationRatePercent: 15,
      cheapRetryRatePercent: 8,
      premiumRetryRatePercent: 2,
      premiumErrorRatePercent: 1.5,
      cheapAcceptedErrorRatePercent: 1.8,
      selfEvalExtraErrorPercent: 5,
      humanCorrectionCostPerError: 5,
    },
  },
  "self-grading-trap": {
    label: "Customer quotes with self-grading (token-savings trap)",
    inputs: {
      monthlyTasks: 5000,
      cheapCostPerAttempt: 0.002,
      premiumCostPerAttempt: 0.03,
      evaluationMode: "self-escalation",
      verifierCostPerTask: 0,
      escalationRatePercent: 25,
      cheapRetryRatePercent: 12,
      premiumRetryRatePercent: 2,
      premiumErrorRatePercent: 2,
      cheapAcceptedErrorRatePercent: 4,
      selfEvalExtraErrorPercent: 7,
      humanCorrectionCostPerError: 18,
    },
  },
  "high-escalation-overhead": {
    label: "Complex contract review at 65% escalation (premium wins)",
    inputs: {
      monthlyTasks: 2000,
      cheapCostPerAttempt: 0.005,
      premiumCostPerAttempt: 0.04,
      evaluationMode: "external-verifier",
      verifierCostPerTask: 0.004,
      escalationRatePercent: 65,
      cheapRetryRatePercent: 25,
      premiumRetryRatePercent: 5,
      premiumErrorRatePercent: 3,
      cheapAcceptedErrorRatePercent: 6,
      selfEvalExtraErrorPercent: 8,
      humanCorrectionCostPerError: 25,
    },
  },
};

export const EVALUATION_MODES = ["external-verifier", "self-escalation"];

export const INPUT_SPECS = {
  monthlyTasks: {
    label: "Monthly task volume",
    unit: "tasks / month",
    min: 1,
    max: 10000000,
    integer: true,
    step: 100,
  },
  cheapCostPerAttempt: {
    label: "Cheap model cost per attempt",
    unit: "USD / attempt",
    min: 0,
    max: 10,
    integer: false,
    step: 0.0005,
  },
  premiumCostPerAttempt: {
    label: "Premium model cost per attempt",
    unit: "USD / attempt",
    min: 0,
    max: 50,
    integer: false,
    step: 0.005,
  },
  verifierCostPerTask: {
    label: "External check / router cost",
    unit: "USD / task",
    min: 0,
    max: 10,
    integer: false,
    step: 0.0001,
  },
  escalationRatePercent: {
    label: "Escalation rate to premium",
    unit: "% of tasks",
    min: 0,
    max: 100,
    integer: false,
    step: 1,
  },
  cheapRetryRatePercent: {
    label: "Cheap model retry rate",
    unit: "% extra attempts",
    min: 0,
    max: 200,
    integer: false,
    step: 1,
  },
  premiumRetryRatePercent: {
    label: "Premium model retry rate",
    unit: "% extra attempts",
    min: 0,
    max: 200,
    integer: false,
    step: 1,
  },
  premiumErrorRatePercent: {
    label: "Premium model error rate",
    unit: "% of tasks",
    min: 0,
    max: 100,
    integer: false,
    step: 0.5,
  },
  cheapAcceptedErrorRatePercent: {
    label: "Accepted cheap-task error rate",
    unit: "% of tasks",
    min: 0,
    max: 100,
    integer: false,
    step: 0.5,
  },
  selfEvalExtraErrorPercent: {
    label: "Self-grading blind-spot add-on",
    unit: "% of tasks",
    min: 0,
    max: 100,
    integer: false,
    step: 0.5,
  },
  humanCorrectionCostPerError: {
    label: "Human correction cost per failed task",
    unit: "USD / failed task",
    min: 0,
    max: 1000,
    integer: false,
    step: 1,
  },
};

const NUMERIC_KEYS = Object.keys(INPUT_SPECS);

const SENSITIVITY_ESCALATION_RATES = [0, 15, 30, 50, 75];

// Verdicts treat differences inside this monthly band as a tie.
const TIE_BAND_USD = 0.005;

const MAX_DECIMALS = 12;

/**
 * Strip binary floating-point noise (e.g. 61.199999999999996) so amounts match
 * the real-number formulas in methodology.md.
 */
function clean(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return value;
  }
  return Number(value.toFixed(MAX_DECIMALS));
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

const integerFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

function formatNumber(value) {
  return integerFormatter.format(value);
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

  const mode = source.evaluationMode;
  values.evaluationMode = mode;
  if (!EVALUATION_MODES.includes(mode)) {
    errors.evaluationMode =
      "Choose how escalation is triggered: external verifier or cheap-model self-grading.";
  }

  for (const key of NUMERIC_KEYS) {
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

/**
 * Cost model for one escalation rate. `premium` does not depend on escalation;
 * `routed` is the cheap-first strategy with escalation.
 */
function computeStrategies(values) {
  const monthlyTasks = values.monthlyTasks;
  const cheapCostPerAttempt = values.cheapCostPerAttempt;
  const premiumCostPerAttempt = values.premiumCostPerAttempt;
  const verifierCostPerTask = values.verifierCostPerTask;
  const escalationRate = values.escalationRatePercent / 100;
  const cheapRetryRate = values.cheapRetryRatePercent / 100;
  const premiumRetryRate = values.premiumRetryRatePercent / 100;
  const premiumErrorRate = values.premiumErrorRatePercent / 100;
  const cheapAcceptedErrorRate = values.cheapAcceptedErrorRatePercent / 100;
  const selfEvalExtraErrorRate = values.selfEvalExtraErrorPercent / 100;
  const humanCorrectionCostPerError = values.humanCorrectionCostPerError;
  const usesExternalVerifier = values.evaluationMode === "external-verifier";

  const effectiveVerifierCostPerTask = usesExternalVerifier
    ? verifierCostPerTask
    : 0;
  const effectiveCheapErrorRate = clean(
    usesExternalVerifier
      ? cheapAcceptedErrorRate
      : Math.min(1, cheapAcceptedErrorRate + selfEvalExtraErrorRate),
  );

  // Strategy A — premium-model-only.
  const premiumOnlyAttempts = clean(monthlyTasks * (1 + premiumRetryRate));
  const premiumOnlyModelCost = clean(
    premiumOnlyAttempts * premiumCostPerAttempt,
  );
  const premiumOnlyFailedTasks = clean(monthlyTasks * premiumErrorRate);
  const premiumOnlyCorrectTasks = clean(monthlyTasks - premiumOnlyFailedTasks);
  const premiumOnlyHumanCost = clean(
    premiumOnlyFailedTasks * humanCorrectionCostPerError,
  );
  const premiumOnlyTotalCost = clean(
    premiumOnlyModelCost + premiumOnlyHumanCost,
  );
  const premiumOnlyCostPerTask = clean(premiumOnlyTotalCost / monthlyTasks);
  const premiumOnlyCostPerCorrectTask =
    premiumOnlyCorrectTasks > 0
      ? clean(premiumOnlyTotalCost / premiumOnlyCorrectTasks)
      : null;
  const premiumOnlyAccuracyPercent = clean((1 - premiumErrorRate) * 100);

  // Strategy B — cheap-first with escalation.
  const routedCheapAttempts = clean(monthlyTasks * (1 + cheapRetryRate));
  const routedCheapModelCost = clean(routedCheapAttempts * cheapCostPerAttempt);
  // The external check / router line is billed only in external-verifier mode
  // (N x effectiveVerifierCostPerTask); self-grading removes verifier spend
  // while adding silent blind-spot errors.
  const routedVerifierCost = clean(monthlyTasks * effectiveVerifierCostPerTask);
  const escalatedTasks = clean(monthlyTasks * escalationRate);
  const acceptedOnCheapTasks = clean(monthlyTasks * (1 - escalationRate));
  const routedPremiumAttempts = clean(escalatedTasks * (1 + premiumRetryRate));
  const routedPremiumModelCost = clean(
    routedPremiumAttempts * premiumCostPerAttempt,
  );
  const routedModelAndVerifierCost = clean(
    routedCheapModelCost + routedVerifierCost + routedPremiumModelCost,
  );

  const routedCheapFailedTasks = clean(
    acceptedOnCheapTasks * effectiveCheapErrorRate,
  );
  const routedEscalatedFailedTasks = clean(escalatedTasks * premiumErrorRate);
  const routedFailedTasks = clean(
    routedCheapFailedTasks + routedEscalatedFailedTasks,
  );
  const routedCorrectTasks = clean(monthlyTasks - routedFailedTasks);
  const routedEffectiveErrorRate = clean(routedFailedTasks / monthlyTasks);
  const routedAccuracyPercent = clean((1 - routedEffectiveErrorRate) * 100);
  const routedHumanCost = clean(
    routedFailedTasks * humanCorrectionCostPerError,
  );
  const routedTotalCost = clean(routedModelAndVerifierCost + routedHumanCost);
  const routedCostPerTask = clean(routedTotalCost / monthlyTasks);
  const routedCostPerCorrectTask =
    routedCorrectTasks > 0 ? clean(routedTotalCost / routedCorrectTasks) : null;

  return {
    effectiveVerifierCostPerTask,
    effectiveCheapErrorRate,
    premiumOnlyAttempts,
    premiumOnlyModelCost,
    premiumOnlyFailedTasks,
    premiumOnlyCorrectTasks,
    premiumOnlyHumanCost,
    premiumOnlyTotalCost,
    premiumOnlyCostPerTask,
    premiumOnlyCostPerCorrectTask,
    premiumOnlyAccuracyPercent,
    routedCheapAttempts,
    routedCheapModelCost,
    routedVerifierCost,
    escalatedTasks,
    acceptedOnCheapTasks,
    routedPremiumAttempts,
    routedPremiumModelCost,
    routedModelAndVerifierCost,
    routedCheapFailedTasks,
    routedEscalatedFailedTasks,
    routedFailedTasks,
    routedCorrectTasks,
    routedEffectiveErrorRate,
    routedAccuracyPercent,
    routedHumanCost,
    routedTotalCost,
    routedCostPerTask,
    routedCostPerCorrectTask,
  };
}

function pickWinner(monthlySavings) {
  if (
    !Number.isFinite(monthlySavings) ||
    Math.abs(monthlySavings) <= TIE_BAND_USD
  ) {
    return "tie";
  }
  return monthlySavings > 0 ? "routing" : "premium";
}

function buildSensitivityRows(values, premiumOnlyTotalCost) {
  return SENSITIVITY_ESCALATION_RATES.map((escalationRatePercent) => {
    const row = computeStrategies({
      ...values,
      escalationRatePercent,
    });
    const monthlyTotalCostSavings = clean(
      premiumOnlyTotalCost - row.routedTotalCost,
    );
    return {
      escalationRatePercent,
      routedModelAndVerifierCost: row.routedModelAndVerifierCost,
      routedHumanCost: row.routedHumanCost,
      routedTotalCost: row.routedTotalCost,
      routedCostPerCorrectTask: row.routedCostPerCorrectTask,
      routedAccuracyPercent: row.routedAccuracyPercent,
      monthlyTotalCostSavings,
      winner: pickWinner(monthlyTotalCostSavings),
    };
  });
}

export function calculateModelRouting(values) {
  const result = computeStrategies(values);
  const {
    effectiveVerifierCostPerTask,
    effectiveCheapErrorRate,
    premiumOnlyModelCost,
    premiumOnlyTotalCost,
    premiumOnlyCostPerCorrectTask,
    premiumOnlyAccuracyPercent,
    routedModelAndVerifierCost,
    routedTotalCost,
    routedAccuracyPercent,
    routedCostPerCorrectTask,
  } = result;

  const monthlyModelSpendSavings = clean(
    premiumOnlyModelCost - routedModelAndVerifierCost,
  );
  const monthlyTotalCostSavings = clean(premiumOnlyTotalCost - routedTotalCost);
  const annualTotalCostSavings = clean(monthlyTotalCostSavings * 12);
  const qualityGapPercentPoints = clean(
    routedAccuracyPercent - premiumOnlyAccuracyPercent,
  );
  const costPerCorrectTaskDelta =
    premiumOnlyCostPerCorrectTask !== null &&
    routedCostPerCorrectTask !== null
      ? clean(premiumOnlyCostPerCorrectTask - routedCostPerCorrectTask)
      : null;
  const isTokenSavingsTrap =
    monthlyModelSpendSavings > 0 && monthlyTotalCostSavings < 0;

  // Break-even conditions (see methodology.md).
  const escalationRate = values.escalationRatePercent / 100;
  const cheapRetryRate = values.cheapRetryRatePercent / 100;
  const premiumRetryRate = values.premiumRetryRatePercent / 100;
  const premiumErrorRate = values.premiumErrorRatePercent / 100;
  const humanCorrectionCostPerError = values.humanCorrectionCostPerError;

  const premiumUnitCost =
    (1 + premiumRetryRate) * values.premiumCostPerAttempt;
  const cheapUnitCost =
    (1 + cheapRetryRate) * values.cheapCostPerAttempt +
    effectiveVerifierCostPerTask;

  const apiBreakEvenEscalationPercent =
    premiumUnitCost <= 0
      ? null
      : clean(100 * (1 - cheapUnitCost / premiumUnitCost));

  const deltaAt0 =
    cheapUnitCost +
    (effectiveCheapErrorRate - premiumErrorRate) * humanCorrectionCostPerError -
    premiumUnitCost;
  const deltaAt1 = cheapUnitCost;
  const slope = deltaAt1 - deltaAt0;

  let totalCostBreakEvenEscalationPercent;
  if (deltaAt0 >= 0) {
    totalCostBreakEvenEscalationPercent = null;
  } else if (slope <= 0) {
    totalCostBreakEvenEscalationPercent = 100;
  } else {
    totalCostBreakEvenEscalationPercent = clean(
      Math.min(100, Math.max(0, (-deltaAt0 / slope) * 100)),
    );
  }

  const maxCheapErrorRatePercent =
    escalationRate >= 1 || humanCorrectionCostPerError === 0
      ? null
      : clean(
          (premiumErrorRate +
            ((1 - escalationRate) * premiumUnitCost - cheapUnitCost) /
              ((1 - escalationRate) * humanCorrectionCostPerError)) *
            100,
        );

  const finalized = {
    ...result,
    effectiveCheapErrorRatePercent: clean(effectiveCheapErrorRate * 100),
    monthlyModelSpendSavings,
    monthlyTotalCostSavings,
    annualTotalCostSavings,
    qualityGapPercentPoints,
    costPerCorrectTaskDelta,
    isTokenSavingsTrap,
    apiBreakEvenEscalationPercent,
    totalCostBreakEvenEscalationPercent,
    maxCheapErrorRatePercent,
    sensitivityRows: buildSensitivityRows(values, premiumOnlyTotalCost),
  };

  return {
    ...finalized,
    verdict: buildVerdict(finalized),
  };
}

function buildVerdict(result) {
  const {
    routedCorrectTasks,
    premiumOnlyCorrectTasks,
    isTokenSavingsTrap,
    monthlyTotalCostSavings,
    monthlyModelSpendSavings,
    routedHumanCost,
    premiumOnlyHumanCost,
    annualTotalCostSavings,
    qualityGapPercentPoints,
    routedCostPerCorrectTask,
    premiumOnlyCostPerCorrectTask,
  } = result;

  if (routedCorrectTasks === 0 && premiumOnlyCorrectTasks === 0) {
    return {
      state: "neutral",
      label: "No correct outputs modeled",
      summary:
        "Every modeled task fails on both strategies, so cost per correct task cannot be compared. Lower the error rates before trusting this comparison.",
    };
  }

  if (isTokenSavingsTrap) {
    const extraCleanup = clean(routedHumanCost - premiumOnlyHumanCost);
    return {
      state: "negative",
      label: "Token-savings trap · Premium-only wins",
      summary: `Raw API spend drops ${formatUsd(monthlyModelSpendSavings)} per month, but human cleanup rises ${formatUsd(extraCleanup)}, so total cost increases ${formatUsd(Math.abs(monthlyTotalCostSavings))} per month. Premium-only is cheaper overall.`,
    };
  }

  if (monthlyTotalCostSavings < -TIE_BAND_USD) {
    return {
      state: "negative",
      label: "Premium-only is cheaper overall",
      summary: `Premium-only costs ${formatUsd(Math.abs(monthlyTotalCostSavings))} less per month once retries, verification, and cleanup are counted. Raise the cheap model's reliability or lower the escalation rate before switching.`,
    };
  }

  if (Math.abs(monthlyTotalCostSavings) <= TIE_BAND_USD) {
    return {
      state: "neutral",
      label: "Roughly break-even",
      summary:
        "Routing and premium-only land within a few cents per month of each other. Decide on latency, maintenance effort, and quality risk rather than token price.",
    };
  }

  if (qualityGapPercentPoints < -1.0) {
    return {
      state: "caution",
      label: "Routing saves money, check quality drop",
      summary: `Routing saves ${formatUsd(monthlyTotalCostSavings)} per month, but accuracy falls ${oneDecimalFormatter.format(Math.abs(qualityGapPercentPoints))} percentage points. Confirm the cheaper answers are genuinely acceptable before switching.`,
    };
  }

  return {
    state: "positive",
    label: "Cheap-first routing wins",
    summary: `Routing saves ${formatUsd(monthlyTotalCostSavings)} per month (${formatUsd(annualTotalCostSavings)} per year). Cost per correct task is ${formatUnitUsd(routedCostPerCorrectTask)} versus ${formatUnitUsd(premiumOnlyCostPerCorrectTask)} premium-only, and accuracy stays within ${oneDecimalFormatter.format(Math.abs(qualityGapPercentPoints))} percentage points.`,
  };
}

const usdFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const unitUsdFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

const countFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

const oneDecimalFormatter = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function formatUsd(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return usdFormatter.format(value);
}

export function formatSignedUsd(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  const formatted = usdFormatter.format(Math.abs(value));
  if (value > 0) {
    return `+${formatted}`;
  }
  if (value < 0) {
    return `-${formatted}`;
  }
  return formatted;
}

export function formatUnitUsd(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return unitUsdFormatter.format(value);
}

export function formatPercent(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return `${oneDecimalFormatter.format(value)}%`;
}

export function formatCount(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return countFormatter.format(value);
}

function formatSignedPoints(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  const formatted = oneDecimalFormatter.format(Math.abs(value));
  if (value > 0) {
    return `+${formatted} pp`;
  }
  if (value < 0) {
    return `-${formatted} pp`;
  }
  return `${formatted} pp`;
}

function buildFormulaTrace(values, result) {
  const modeLabel =
    values.evaluationMode === "external-verifier"
      ? "external verifier"
      : "cheap-model self-grading";
  const verb = result.isTokenSavingsTrap ? "trap" : "comparison";

  return [
    `Premium-only: ${formatCount(values.monthlyTasks)} tasks × ${(1 + values.premiumRetryRatePercent / 100).toFixed(2)} attempts × ${formatUnitUsd(values.premiumCostPerAttempt)} = ${formatUsd(result.premiumOnlyModelCost)}; ${formatCount(result.premiumOnlyFailedTasks)} failed × ${formatUsd(values.humanCorrectionCostPerError)} = ${formatUsd(result.premiumOnlyHumanCost)} → ${formatUsd(result.premiumOnlyTotalCost)}/mo (${formatUnitUsd(result.premiumOnlyCostPerCorrectTask)} per correct task)`,
    `Routed (${modeLabel}, ${formatPercent(values.escalationRatePercent)} escalation): ${formatUsd(result.routedCheapModelCost)} cheap + ${formatUsd(result.routedVerifierCost)} check + ${formatUsd(result.routedPremiumModelCost)} escalated = ${formatUsd(result.routedModelAndVerifierCost)}/mo`,
    `Human cleanup: (${formatCount(result.acceptedOnCheapTasks)} × ${formatPercent(result.effectiveCheapErrorRatePercent)} + ${formatCount(result.escalatedTasks)} × ${formatPercent(values.premiumErrorRatePercent)}) = ${formatCount(result.routedFailedTasks)} failed × ${formatUsd(values.humanCorrectionCostPerError)} = ${formatUsd(result.routedHumanCost)}/mo`,
    `Routed total: ${formatUsd(result.routedModelAndVerifierCost)} + ${formatUsd(result.routedHumanCost)} = ${formatUsd(result.routedTotalCost)}/mo (${formatUnitUsd(result.routedCostPerCorrectTask)} per correct task)`,
    `Break-even (${verb}): API-only ${formatPercent(result.apiBreakEvenEscalationPercent)} escalation · total cost ${formatPercent(result.totalCostBreakEvenEscalationPercent)} escalation · max silent cheap error ${formatPercent(result.maxCheapErrorRatePercent)}`,
  ].join("\n");
}

const INPUT_ID_MAP = {
  "monthly-tasks": "monthlyTasks",
  "cheap-cost": "cheapCostPerAttempt",
  "premium-cost": "premiumCostPerAttempt",
  "verifier-cost": "verifierCostPerTask",
  "escalation-rate": "escalationRatePercent",
  "cheap-retry-rate": "cheapRetryRatePercent",
  "premium-retry-rate": "premiumRetryRatePercent",
  "premium-error-rate": "premiumErrorRatePercent",
  "cheap-error-rate": "cheapAcceptedErrorRatePercent",
  "self-eval-penalty": "selfEvalExtraErrorPercent",
  "human-correction-cost": "humanCorrectionCostPerError",
};

const OUTPUT_FIELDS = {
  "verdict-summary": (result) => result.verdict.summary,
  "trap-callout": (result) => {
    if (!result.isTokenSavingsTrap) {
      return "No token-savings trap: total cost moves in the same direction as model spend.";
    }
    const extraFailures =
      result.routedFailedTasks - result.premiumOnlyFailedTasks;
    return `${formatSignedUsd(result.monthlyModelSpendSavings)}/mo in raw model spend, but ${formatSignedUsd(result.monthlyTotalCostSavings)}/mo in total cost after ${formatCount(extraFailures)} extra human corrections.`;
  },
  "monthly-total-savings": (result) =>
    `${formatSignedUsd(result.monthlyTotalCostSavings)}/mo`,
  "annual-total-savings": (result) =>
    `${formatSignedUsd(result.annualTotalCostSavings)}/yr`,
  "monthly-api-savings": (result) =>
    `${formatSignedUsd(result.monthlyModelSpendSavings)}/mo`,
  "cost-per-correct-delta": (result) =>
    result.costPerCorrectTaskDelta === null
      ? "—"
      : `${formatUnitUsd(Math.abs(result.costPerCorrectTaskDelta))} ${result.costPerCorrectTaskDelta >= 0 ? "less" : "more"}/task`,
  "quality-gap": (result) => formatSignedPoints(result.qualityGapPercentPoints),
  "effective-cheap-error": (result) =>
    formatPercent(result.effectiveCheapErrorRatePercent),
  "premium-total-cost": (result) => formatUsd(result.premiumOnlyTotalCost),
  "premium-model-cost": (result) => formatUsd(result.premiumOnlyModelCost),
  "premium-human-cost": (result) => formatUsd(result.premiumOnlyHumanCost),
  "premium-failed-tasks": (result) =>
    formatCount(result.premiumOnlyFailedTasks),
  "premium-accuracy": (result) =>
    formatPercent(result.premiumOnlyAccuracyPercent),
  "premium-cost-per-correct": (result) =>
    formatUnitUsd(result.premiumOnlyCostPerCorrectTask),
  "routed-total-cost": (result) => formatUsd(result.routedTotalCost),
  "routed-model-cost": (result) =>
    formatUsd(result.routedModelAndVerifierCost),
  "routed-cheap-cost": (result) => formatUsd(result.routedCheapModelCost),
  "routed-verifier-cost": (result) => formatUsd(result.routedVerifierCost),
  "routed-escalated-cost": (result) => formatUsd(result.routedPremiumModelCost),
  "routed-human-cost": (result) => formatUsd(result.routedHumanCost),
  "routed-failed-tasks": (result) => formatCount(result.routedFailedTasks),
  "routed-accuracy": (result) => formatPercent(result.routedAccuracyPercent),
  "routed-cost-per-correct": (result) =>
    formatUnitUsd(result.routedCostPerCorrectTask),
  "api-breakeven-escalation": (result) =>
    result.apiBreakEvenEscalationPercent === null
      ? "—"
      : formatPercent(result.apiBreakEvenEscalationPercent),
  "total-breakeven-escalation": (result) =>
    result.totalCostBreakEvenEscalationPercent === null
      ? "—"
      : formatPercent(result.totalCostBreakEvenEscalationPercent),
  "max-cheap-error-rate": (result) =>
    result.maxCheapErrorRatePercent === null
      ? "—"
      : formatPercent(result.maxCheapErrorRatePercent),
};

const WINNER_LABELS = {
  routing: "Routing",
  premium: "Premium",
  tie: "Tie",
};

export function initCalculator(root = undefined) {
  const scope = root ?? (typeof document !== "undefined" ? document : null);
  if (!scope || typeof scope.querySelector !== "function") {
    return null;
  }

  const form = scope.querySelector("#routing-calculator-form");
  if (!form) {
    return null;
  }

  const doc = form.ownerDocument ?? scope;

  const inputs = {};
  for (const [id, key] of Object.entries(INPUT_ID_MAP)) {
    const input = scope.querySelector(`#${id}`);
    if (input) {
      inputs[key] = input;
    }
  }

  const modeInputs = Array.from(
    scope.querySelectorAll("input[name='evaluationMode']"),
  );
  const verifierField = scope.querySelector("#field-verifier-cost");
  const selfEvalField = scope.querySelector("#field-self-eval-penalty");
  const scenarioButtons = Array.from(scope.querySelectorAll("[data-scenario]"));
  const resetButton = scope.querySelector("[data-action='reset']");
  const sensitivityBody =
    scope.querySelector("tbody[data-sensitivity-body]") ??
    scope.querySelector("[data-sensitivity-body]");

  function readMode() {
    const checked = modeInputs.find((input) => input.checked);
    if (checked) {
      return checked.value;
    }
    if (modeInputs.length === 0) {
      return DEFAULT_INPUTS.evaluationMode;
    }
    return "";
  }

  function syncModeFields(mode) {
    if (verifierField) {
      verifierField.hidden = mode === "self-escalation";
    }
    if (selfEvalField) {
      selfEvalField.hidden = mode !== "self-escalation";
    }
  }

  function readInputs() {
    const raw = { evaluationMode: readMode() };
    for (const [id, key] of Object.entries(INPUT_ID_MAP)) {
      const input = inputs[key] ?? scope.querySelector(`#${id}`);
      raw[key] = input ? input.value : "";
    }
    return raw;
  }

  function setInputValues(values) {
    for (const [key, input] of Object.entries(inputs)) {
      const next = values[key];
      if (typeof next === "number" && Number.isFinite(next)) {
        input.value = String(next);
      }
    }
    if (typeof values.evaluationMode === "string") {
      for (const input of modeInputs) {
        input.checked = input.value === values.evaluationMode;
      }
    }
    syncModeFields(values.evaluationMode ?? readMode());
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

  function setTrapVisible(visible) {
    for (const banner of scope.querySelectorAll("[data-trap-banner]")) {
      banner.hidden = !visible;
    }
  }

  function clearSensitivityRows() {
    if (!sensitivityBody) {
      return;
    }
    while (sensitivityBody.firstChild) {
      sensitivityBody.removeChild(sensitivityBody.firstChild);
    }
  }

  function renderSensitivity(rows) {
    if (!sensitivityBody) {
      return;
    }
    clearSensitivityRows();
    for (const row of rows) {
      const tr = doc.createElement("tr");
      const cells = [
        `${countFormatter.format(row.escalationRatePercent)}%`,
        formatUsd(row.routedModelAndVerifierCost),
        formatUsd(row.routedHumanCost),
        formatUsd(row.routedTotalCost),
        formatUnitUsd(row.routedCostPerCorrectTask),
      ];
      for (const text of cells) {
        const td = doc.createElement("td");
        td.textContent = text;
        tr.appendChild(td);
      }
      const winnerCell = doc.createElement("td");
      const pill = doc.createElement("span");
      pill.className = `winner-pill winner-pill--${row.winner}`;
      pill.textContent = WINNER_LABELS[row.winner];
      winnerCell.appendChild(pill);
      tr.appendChild(winnerCell);
      sensitivityBody.appendChild(tr);
    }
  }

  function render(values) {
    const result = calculateModelRouting(values);

    setVerdictBadge(result.verdict.label, result.verdict.state);

    for (const [name, read] of Object.entries(OUTPUT_FIELDS)) {
      setOutput(name, read(result));
    }

    setOutput("formula-trace", buildFormulaTrace(values, result));
    setOutput(
      "results-status",
      `${result.verdict.label}. Total monthly cost ${formatUsd(result.routedTotalCost)} routed versus ${formatUsd(result.premiumOnlyTotalCost)} premium-only (${formatSignedUsd(result.monthlyTotalCostSavings)}/mo).`,
    );

    setTrapVisible(result.isTokenSavingsTrap);
    renderSensitivity(result.sensitivityRows);

    return result;
  }

  function renderInvalid() {
    setVerdictBadge("Check inputs", "invalid");
    setOutput(
      "verdict-summary",
      "One or more fields need attention. Fix the highlighted inputs to recalculate.",
    );
    setOutput("results-status", "Fix the highlighted inputs to see results.");
    setTrapVisible(false);
    clearSensitivityRows();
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
    if (
      event &&
      event.type === "submit" &&
      typeof event.preventDefault === "function"
    ) {
      event.preventDefault();
    }

    const { valid, values, errors } = validateInputs(readInputs());
    showErrors(errors);

    if (!valid) {
      renderInvalid();
      return null;
    }

    updateAriaPressed(null);
    return render(values);
  }

  function handleChange(event) {
    syncModeFields(readMode());
    return handleSubmit(event);
  }

  form.addEventListener("submit", handleSubmit);
  form.addEventListener("input", handleSubmit);
  form.addEventListener("change", handleChange);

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
  syncModeFields(readMode());

  const initial = validateInputs(readInputs());
  if (initial.valid) {
    render(initial.values);
  } else {
    setInputValues(DEFAULT_INPUTS);
    render(DEFAULT_INPUTS);
  }

  return { render, handleSubmit, readInputs, syncModeFields };
}

if (typeof document !== "undefined") {
  const boot = () => initCalculator(document);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
}
