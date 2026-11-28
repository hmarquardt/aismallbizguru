/**
 * OBOPOA-001: The Plumber — reviewed service reports demo.
 *
 * Deterministic, rule-based extraction of synthetic technician notes. This
 * module makes no network requests, stores nothing, and never sends a message.
 * Every unknown stays explicit so an office reviewer can correct it.
 */

export const SYNTHETIC_FIXTURES = {
  "water-heater-thermocouple": {
    label: "Complete synthetic note · Water heater",
    note: `Customer: Jordan Ellis (Synthetic)
Address: 412 Cedar Lane, Unit B (Synthetic)
Issue: Pilot light would not stay lit on 40-gallon gas water heater.
Work: Tested millivolt output at 4mV, replaced thermocouple, relit pilot, and verified stable flame and 120F outlet temp.
Materials: 1x 24-inch universal thermocouple; 1x burner chamber gasket.
Observed: Flue draft looked clean; noticed slight sediment sound during recovery.
Uncertain: Heater serial label partially faded — could not confirm exact manufacture year.
Follow-up: Recommend tank flush at next annual service if customer approves. No pricing quoted on site.`,
  },
  "kitchen-drain-incomplete": {
    label: "Incomplete note · Missing customer & parts",
    note: `Cleared slow kitchen sink drain at the back-alley duplex. Snaked about 20 feet through the cleanout and restored flow. P-trap washer looked worn. Customer was not home — left voicemail asking whether they want us to return to replace the trap assembly. Need to check with dispatch for customer name and billing address.`,
  },
  "shutoff-valve-contradictory": {
    label: "Contradictory note · Conflicting leak status",
    note: `Customer: Samira Patel (Synthetic)
Address: 88 Maple Court (Synthetic)
Issue: Shutoff valve under upstairs hall bath sink was dripping.
Work: Replaced 1/2-inch quarter-turn angle stop and braided supply line. Tested under pressure — no leaks after replacement.
Observed: Also noticed a slow drip still coming from the compression nut when leaving.
Follow-up: Customer asked about price for replacing the toilet fill valve next week.`,
  },
};

const CUSTOMER_LABELS = ["customer", "homeowner", "client", "tenant"];
const ADDRESS_LABELS = ["address", "site", "location"];
const EQUIPMENT_LABELS = ["equipment", "unit", "area"];
const ISSUE_LABELS = ["issue", "problem", "complaint"];
const WORK_LABELS = ["work", "completed", "did"];
const MATERIALS_LABELS = ["materials", "parts", "used"];
const OBSERVATION_LABELS = ["observed", "observation", "noticed"];
const UNCERTAINTY_LABELS = ["uncertain", "unknown", "unsure"];
const FOLLOW_UP_LABELS = ["follow-up", "follow up", "followup", "recommend", "next"];

const EQUIPMENT_PHRASES = [
  "water heater",
  "kitchen sink",
  "hall bath sink",
  "shutoff valve",
  "angle stop",
  "P-trap",
  "toilet fill valve",
  "sump pump",
  "main line",
  "garbage disposal",
];

const ACTION_VERB_PATTERN =
  /\b(replaced|installed|cleared|snaked|tested|tightened|flushed|repaired|relit|verified|restored|shut off|checked)\b/i;

const SYMPTOM_PATTERN =
  /\b(dripping|dripped|leaking|leaked|slow[^.]*\bdrain|clogged|would not stay lit|no hot water|backed up|not draining)\b/i;

const CONDITION_PATTERN =
  /\b(looked worn|looked clean|sediment|faded|corroded|slow drip|under pressure|pressure)\b/i;

const UNCERTAINTY_PATTERN =
  /\b(could not confirm|need to check|not sure|faded|ask dispatch|unknown|unclear)\b/i;

const FOLLOW_UP_PATTERN =
  /\b(recommend|left voicemail|return to|next week|asked about price|follow up|estimate)\b/i;

const NO_LEAK_PATTERN = /\b(no leaks?|leak-free|completely dry)\b/i;
const ACTIVE_LEAK_PATTERN =
  /\b(slow drip|still dripping|still leaking|still weeping|active leak)\b/i;
const COMPLETION_PATTERN = /\b(fixed|restored|resolved|completed)\b/i;
const UNFINISHED_PATTERN =
  /\b(could not finish|still clogged|still broken|did not fix|still not working)\b/i;
const WATER_OFF_PATTERN = /\b(left water off|water shut off)\b/i;
const WATER_ON_PATTERN = /\b(water back on|restored water)\b/i;

const DOLLAR_PATTERN = /\$\s?(?:\d[\d,]*(?:\.\d{1,2})?|\.\d{1,2})/g;

const PRICING_FALLBACK =
  "Not stated in note — office pricing required before quoting";

function asText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function cleanItem(value) {
  return String(value)
    .replace(/\s+/g, " ")
    .replace(/^and\s+/i, "")
    .replace(/[.;]+$/, "")
    .trim();
}

function pushUnique(list, value) {
  const cleaned = cleanItem(value);
  if (!cleaned) {
    return;
  }
  const key = cleaned.toLowerCase();
  if (!list.some((item) => item.toLowerCase() === key)) {
    list.push(cleaned);
  }
}

function splitSentences(text) {
  const matches = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g);
  return (matches ?? []).map((sentence) => sentence.trim()).filter(Boolean);
}

function splitClauses(content) {
  return content
    .split(/;|,(?=\s+[A-Za-z0-9])/)
    .map(cleanItem)
    .filter(Boolean);
}

function parseLabeledLines(text) {
  const labeled = new Map();
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z][A-Za-z /-]*?)\s*:\s*(.*)$/);
    if (!match) {
      continue;
    }
    const label = match[1].trim().toLowerCase().replace(/\s+/g, " ");
    const value = match[2].trim();
    if (value && !labeled.has(label)) {
      labeled.set(label, value);
    }
  }
  return labeled;
}

function readLabel(labeled, labels) {
  for (const label of labels) {
    const value = labeled.get(label);
    if (value) {
      return value;
    }
  }
  return null;
}

function unlabeledSentences(text) {
  const kept = [];
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*[A-Za-z][A-Za-z /-]*?\s*:\s*\S/.test(line)) {
      continue;
    }
    kept.push(line);
  }
  return splitSentences(kept.join(" "));
}

function findEquipment(labeled, text) {
  const explicit = readLabel(labeled, EQUIPMENT_LABELS);
  if (explicit) {
    return explicit;
  }
  const lower = text.toLowerCase();
  let best = null;
  let bestIndex = Number.POSITIVE_INFINITY;
  for (const phrase of EQUIPMENT_PHRASES) {
    const index = lower.indexOf(phrase.toLowerCase());
    if (index !== -1 && index < bestIndex) {
      best = phrase;
      bestIndex = index;
    }
  }
  return best;
}

function findReportedIssue(labeled, sentences) {
  const explicit = readLabel(labeled, ISSUE_LABELS);
  if (explicit) {
    return explicit;
  }
  for (const sentence of sentences) {
    const symptom = sentence.match(SYMPTOM_PATTERN);
    if (!symptom) {
      continue;
    }
    const firstWord = sentence.match(/^([A-Za-z]+)/);
    if (firstWord && ACTION_VERB_PATTERN.test(firstWord[1])) {
      const phrase = symptom[0].trim();
      return `${phrase.charAt(0).toUpperCase()}${phrase.slice(1)}`;
    }
    return sentence;
  }
  return null;
}

function collectCompletedWork(labeled, sentences) {
  const completed = [];
  const workLabel = readLabel(labeled, WORK_LABELS);
  if (workLabel) {
    for (const sentence of splitSentences(workLabel)) {
      for (const clause of splitClauses(sentence)) {
        pushUnique(completed, clause);
      }
    }
  }
  for (const sentence of sentences) {
    if (ACTION_VERB_PATTERN.test(sentence)) {
      pushUnique(completed, sentence);
    }
  }
  return completed;
}

function collectMaterials(labeled, source) {
  const materials = [];
  const materialsLabel = readLabel(labeled, MATERIALS_LABELS);
  if (materialsLabel) {
    for (const item of splitClauses(materialsLabel)) {
      pushUnique(materials, item);
    }
    return materials;
  }

  const futurePattern = /\b(next week|return to|estimate|recommend|approve)\b/i;
  const replacementPattern = /\b(?:replaced|installed)\s+([^,.;]+)/gi;
  let match = replacementPattern.exec(source);
  while (match) {
    const captured = match[1];
    if (!futurePattern.test(captured)) {
      for (const part of captured.split(/\s+and\s+/i)) {
        pushUnique(materials, part);
      }
    }
    match = replacementPattern.exec(source);
  }

  const quantityPattern = /\b\d+\s*x\s+([^,.;]+)/gi;
  match = quantityPattern.exec(source);
  while (match) {
    const prefix = source.slice(Math.max(0, match.index - 24), match.index);
    const captured = match[1];
    if (!futurePattern.test(captured) && !/(replaced|installed)\s*$/i.test(prefix)) {
      for (const part of captured.split(/\s+and\s+/i)) {
        pushUnique(materials, part);
      }
    }
    match = quantityPattern.exec(source);
  }

  return materials;
}

function collectObservations(labeled, sentences) {
  const observations = [];
  const observedLabel = readLabel(labeled, OBSERVATION_LABELS);
  if (observedLabel) {
    for (const clause of splitClauses(observedLabel)) {
      pushUnique(observations, clause);
    }
  }
  for (const sentence of sentences) {
    if (CONDITION_PATTERN.test(sentence)) {
      pushUnique(observations, sentence);
    }
  }
  return observations;
}

function collectUncertainties(labeled, sentences) {
  const uncertainties = [];
  const uncertaintyLabel = readLabel(labeled, UNCERTAINTY_LABELS);
  if (uncertaintyLabel) {
    for (const sentence of splitSentences(uncertaintyLabel)) {
      pushUnique(uncertainties, sentence);
    }
  }
  for (const sentence of sentences) {
    if (UNCERTAINTY_PATTERN.test(sentence)) {
      pushUnique(uncertainties, sentence);
    }
  }
  return uncertainties;
}

function collectFollowUpActions(labeled, sentences) {
  const followUps = [];
  const followUpLabel = readLabel(labeled, FOLLOW_UP_LABELS);
  if (followUpLabel) {
    for (const sentence of splitSentences(followUpLabel)) {
      pushUnique(followUps, sentence);
    }
  }
  for (const sentence of sentences) {
    if (FOLLOW_UP_PATTERN.test(sentence)) {
      pushUnique(followUps, sentence);
    }
  }
  return followUps;
}

function detectContradictions(text) {
  const contradictions = [];

  if (NO_LEAK_PATTERN.test(text) && ACTIVE_LEAK_PATTERN.test(text)) {
    const noLeak = text.match(NO_LEAK_PATTERN)[0];
    const activeLeak = text.match(ACTIVE_LEAK_PATTERN)[0];
    contradictions.push(
      `Leak status conflict: note states "${noLeak}" but also reports an active "${activeLeak}".`,
    );
  }

  if (COMPLETION_PATTERN.test(text) && UNFINISHED_PATTERN.test(text)) {
    const finished = text.match(COMPLETION_PATTERN)[0];
    const unfinished = text.match(UNFINISHED_PATTERN)[0];
    contradictions.push(
      `Completion conflict: note states "${finished}" but also reports "${unfinished}".`,
    );
  }

  if (WATER_OFF_PATTERN.test(text) && WATER_ON_PATTERN.test(text)) {
    contradictions.push(
      "Shutoff conflict: note mentions both leaving the water off and restoring the water.",
    );
  }

  return contradictions;
}

function findPrices(text) {
  const matches = text.match(DOLLAR_PATTERN);
  return matches ? [...new Set(matches.map((amount) => amount.trim()))] : [];
}

function buildPricingNote(prices) {
  if (prices.length === 0) {
    return PRICING_FALLBACK;
  }
  return `Technician note mentions ${prices.join(", ")} — verify office rate before quoting customer`;
}

function buildMissingFields(report, hasPrice) {
  const missing = [];
  if (!report.customerName) {
    missing.push("Customer name");
  }
  if (!report.serviceAddress) {
    missing.push("Service address");
  }
  if (!report.reportedIssue) {
    missing.push("Reported issue");
  }
  if (report.completedWork.length === 0) {
    missing.push("Completed work");
  }
  if (report.materialsUsed.length === 0) {
    missing.push("Confirmed materials used");
  }
  if (!hasPrice) {
    missing.push("Pricing / rate authorization");
  }
  return missing;
}

function buildCustomerFollowUpDraft(report) {
  const name = report.customerName ?? "[VERIFY: Customer name]";
  const address = report.serviceAddress ?? "[VERIFY: Service address]";
  const lines = [
    `Hi ${name},`,
    "",
    `Thanks for having us at ${address}. Here is a summary of the visit for your records:`,
    "",
  ];

  if (report.reportedIssue) {
    lines.push(`Reported issue: ${report.reportedIssue}`);
  } else {
    lines.push("Reported issue: [VERIFY: Reported issue]");
  }

  if (report.completedWork.length > 0) {
    lines.push("Completed work:");
    for (const item of report.completedWork) {
      lines.push(`- ${item}`);
    }
  } else {
    lines.push("Completed work: [VERIFY: Completed work]");
  }

  if (report.materialsUsed.length > 0) {
    lines.push(`Materials used: ${report.materialsUsed.join("; ")}`);
  } else {
    lines.push("Materials used: [VERIFY: Confirmed materials used]");
  }

  if (report.observations.length > 0) {
    lines.push(`Observations: ${report.observations.join("; ")}`);
  }

  if (report.contradictions.length > 0) {
    lines.push("");
    lines.push("[BLOCKED: Resolve contradiction with technician before sending]");
  }

  if (report.followUpActions.length > 0) {
    lines.push("");
    lines.push("Next steps:");
    for (const item of report.followUpActions) {
      lines.push(`- ${item}`);
    }
  }

  lines.push("");
  if (report.missingFields.includes("Pricing / rate authorization")) {
    lines.push(`Pricing: ${report.pricingNote}`);
  } else {
    lines.push(
      "Pricing: [VERIFY: Office rate] — the technician note includes a figure that must be confirmed before any quote.",
    );
  }
  lines.push("");
  lines.push(
    "This draft was prepared from the technician's note and needs office approval before it is shared.",
  );
  return lines.join("\n");
}

function buildStructuredTextSummary(report) {
  const block = (heading, items) => {
    if (items.length === 0) {
      return [`${heading}: Not stated in note`];
    }
    return [`${heading}:`, ...items.map((item) => `- ${item}`)];
  };

  return [
    "Service report — draft for office review",
    `Customer: ${report.customerName ?? "Not stated in note"}`,
    `Service address: ${report.serviceAddress ?? "Not stated in note"}`,
    `Equipment / area: ${report.equipmentOrArea ?? "Not stated in note"}`,
    `Reported issue: ${report.reportedIssue ?? "Not stated in note"}`,
    ...block("Completed work", report.completedWork),
    ...block("Materials used", report.materialsUsed),
    ...block("Observations", report.observations),
    ...block("Uncertainties", report.uncertainties),
    ...block("Contradictions", report.contradictions),
    ...block("Follow-up actions", report.followUpActions),
    `Pricing: ${report.pricingNote}`,
  ].join("\n");
}


function buildEmptyReport() {
  return {
    isEmpty: true,
    customerName: null,
    serviceAddress: null,
    equipmentOrArea: null,
    reportedIssue: null,
    completedWork: [],
    materialsUsed: [],
    observations: [],
    uncertainties: [],
    contradictions: [],
    followUpActions: [],
    missingFields: [
      "Technician note",
      "Customer name",
      "Service address",
      "Completed work",
      "Pricing / rate authorization",
    ],
    pricingNote: PRICING_FALLBACK,
    customerFollowUpDraft: "",
    structuredTextSummary: "",
  };
}

/**
 * Extract a structured draft from one technician note.
 * Deterministic string rules only — no model calls, no invented details.
 */
export function extractServiceReport(rawNote) {
  const text = asText(rawNote);
  if (!text) {
    return buildEmptyReport();
  }

  const labeled = parseLabeledLines(text);
  const looseSentences = unlabeledSentences(text);
  const allSentences = [
    ...[...labeled.values()].flatMap((value) => splitSentences(value)),
    ...looseSentences,
  ];

  const customerName = readLabel(labeled, CUSTOMER_LABELS);
  const serviceAddress = readLabel(labeled, ADDRESS_LABELS);
  const equipmentOrArea = findEquipment(labeled, text);
  const reportedIssue = findReportedIssue(labeled, looseSentences);
  const completedWork = collectCompletedWork(labeled, looseSentences);
  const materialSource = [
    readLabel(labeled, WORK_LABELS) ?? "",
    ...looseSentences,
  ].join(" ");
  const materialsUsed = collectMaterials(labeled, materialSource);
  const observations = collectObservations(labeled, looseSentences);
  const uncertainties = collectUncertainties(labeled, allSentences);
  const contradictions = detectContradictions(text);
  const followUpActions = collectFollowUpActions(labeled, allSentences);
  const prices = findPrices(text);
  const pricingNote = buildPricingNote(prices);

  if (!customerName) {
    pushUnique(uncertainties, "Customer name is not stated in the technician note.");
  }
  if (!serviceAddress) {
    pushUnique(uncertainties, "Service address is not stated in the technician note.");
  }
  if (materialsUsed.length === 0) {
    pushUnique(
      uncertainties,
      "No confirmed materials were recorded for the completed work.",
    );
  }

  const report = {
    isEmpty: false,
    customerName,
    serviceAddress,
    equipmentOrArea,
    reportedIssue,
    completedWork,
    materialsUsed,
    observations,
    uncertainties,
    contradictions,
    followUpActions,
    missingFields: [],
    pricingNote,
    customerFollowUpDraft: "",
    structuredTextSummary: "",
  };

  report.missingFields = buildMissingFields(report, prices.length > 0);
  report.customerFollowUpDraft = buildCustomerFollowUpDraft(report);
  report.structuredTextSummary = buildStructuredTextSummary(report);
  return report;
}

/**
 * Human approval is the only path to copying a draft. A note edit resets the
 * caller's checks, which drops the state back to draft or blocked.
 */
export function evaluateApprovalGate({ isEmpty, contradictions, checks } = {}) {
  const conflicts = Array.isArray(contradictions) ? contradictions : [];
  const flags = checks && typeof checks === "object" ? checks : {};
  const missingRequirements = [];

  if (isEmpty) {
    missingRequirements.push("Non-empty technician note");
  }
  if (!flags.facts) {
    missingRequirements.push("Facts verified against the note");
  }
  if (!flags.unknowns) {
    missingRequirements.push("Unknown fields reviewed");
  }
  if (!flags.manualSend) {
    missingRequirements.push("Manual send acknowledged");
  }
  if (conflicts.length > 0 && !flags.contradictionsResolved) {
    missingRequirements.push("Contradictions resolved with technician");
  }

  const canApprove =
    !isEmpty &&
    Boolean(flags.facts) &&
    Boolean(flags.unknowns) &&
    Boolean(flags.manualSend) &&
    (conflicts.length === 0 || Boolean(flags.contradictionsResolved));

  let state = "draft";
  if (isEmpty) {
    state = "blocked";
  } else if (conflicts.length > 0 && !flags.contradictionsResolved) {
    state = "blocked";
  } else if (canApprove) {
    state = "ready";
  } else if (
    flags.facts ||
    flags.unknowns ||
    flags.manualSend ||
    flags.contradictionsResolved
  ) {
    state = "in-review";
  }

  return { canApprove, state, missingRequirements };
}


export const ECON_DEFAULTS = {
  monthlyServiceCalls: 160,
  manualDocMinutesPerCall: 12,
  aiReviewMinutesPerCall: 3,
  hourlyLaborValue: 65,
  setupHours: 12,
  monthlyMaintenanceHours: 1.5,
  operatingCostPerCall: 0.08,
  monthlyPlatformFee: 35,
};

export const ECON_SCENARIOS = {
  "two-truck-shop": {
    label: "Two-truck shop · 160 calls / month",
    inputs: {
      monthlyServiceCalls: 160,
      manualDocMinutesPerCall: 12,
      aiReviewMinutesPerCall: 3,
      hourlyLaborValue: 65,
      setupHours: 12,
      monthlyMaintenanceHours: 1.5,
      operatingCostPerCall: 0.08,
      monthlyPlatformFee: 35,
    },
  },
  "tiny-shop-not-worth-it": {
    label: "Solo low-volume · 30 calls / month",
    inputs: {
      monthlyServiceCalls: 30,
      manualDocMinutesPerCall: 10,
      aiReviewMinutesPerCall: 9,
      hourlyLaborValue: 65,
      setupHours: 4,
      monthlyMaintenanceHours: 1.5,
      operatingCostPerCall: 0.25,
      monthlyPlatformFee: 29,
    },
  },
};

export const ECON_INPUT_SPECS = {
  monthlyServiceCalls: {
    label: "Service calls completed",
    unit: "calls / month",
    min: 1,
    max: 10000,
    integer: true,
    step: 1,
  },
  manualDocMinutesPerCall: {
    label: "Manual documentation time",
    unit: "minutes / call",
    min: 0,
    max: 120,
    integer: false,
    step: 1,
  },
  aiReviewMinutesPerCall: {
    label: "Review time with a draft",
    unit: "minutes / call",
    min: 0,
    max: 120,
    integer: false,
    step: 1,
  },
  hourlyLaborValue: {
    label: "Loaded hourly labor value",
    unit: "USD / hour",
    min: 1,
    max: 500,
    integer: false,
    step: 5,
  },
  setupHours: {
    label: "One-time setup & training",
    unit: "hours",
    min: 0,
    max: 500,
    integer: false,
    step: 1,
  },
  monthlyMaintenanceHours: {
    label: "Monthly maintenance & review",
    unit: "hours / month",
    min: 0,
    max: 200,
    integer: false,
    step: 0.5,
  },
  operatingCostPerCall: {
    label: "Operating cost per call",
    unit: "USD / call",
    min: 0,
    max: 20,
    integer: false,
    step: 0.01,
  },
  monthlyPlatformFee: {
    label: "Monthly platform fee",
    unit: "USD / month",
    min: 0,
    max: 5000,
    integer: false,
    step: 5,
  },
};

const ECON_FIELD_KEYS = Object.keys(ECON_INPUT_SPECS);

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

function formatCount(value) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}

/**
 * Validate raw workflow-economics form values.
 * Returns numeric `values` plus plain-English `errors` keyed by field name.
 */
export function validateEconomicsInputs(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const values = {};
  const errors = {};

  for (const key of ECON_FIELD_KEYS) {
    const spec = ECON_INPUT_SPECS[key];
    const value = toFiniteNumber(source[key]);
    values[key] = value;

    if (!Number.isFinite(value)) {
      const isEmpty =
        source[key] === undefined ||
        source[key] === null ||
        (typeof source[key] === "string" && source[key].trim() === "");
      errors[key] = isEmpty
        ? `${spec.label} is required. Enter a number.`
        : `${spec.label} must be a number between ${formatCount(spec.min)} and ${formatCount(spec.max)}.`;
      continue;
    }

    if (value < spec.min) {
      errors[key] =
        spec.min === 0
          ? `${spec.label} cannot be negative. Enter 0 or more.`
          : `${spec.label} must be at least ${formatCount(spec.min)}.`;
      continue;
    }

    if (value > spec.max) {
      errors[key] = `${spec.label} must be ${formatCount(spec.max)} or less.`;
      continue;
    }

    if (spec.integer && !Number.isInteger(value)) {
      errors[key] = `${spec.label} must be a whole number.`;
    }
  }

  return { valid: Object.keys(errors).length === 0, values, errors };
}


function buildWorkflowVerdict({
  firstYearTotalCost,
  grossMonthlyHoursSaved,
  firstYearNetValue,
  netMonthlyContribution,
}) {
  if (firstYearTotalCost === 0 && grossMonthlyHoursSaved === 0) {
    return {
      state: "neutral",
      label: "Zero cost & zero savings",
      summary:
        "No modeled cost and no modeled time savings. Enter a real subscription cost and a realistic call volume.",
    };
  }

  if (netMonthlyContribution <= 0) {
    return {
      state: "negative",
      label: "Does not pay back",
      summary:
        "Monthly upkeep and cash cost meet or exceed the value of the hours reclaimed. Raise call volume, cut review time, or wait.",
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
    label: "Pays back in Year 1",
    summary:
      "Modeled time value exceeds total first-year cost. Confirm the reclaimed hours turn into billable work, avoided overtime, or reduced admin spend.",
  };
}

/**
 * Calculate the Year 1 workflow economics for validated `values`.
 * Formulas and bounds follow ./methodology.md.
 */
export function calculateWorkflowEconomics(values) {
  const monthlyServiceCalls = values.monthlyServiceCalls;
  const manualDocMinutesPerCall = values.manualDocMinutesPerCall;
  const aiReviewMinutesPerCall = values.aiReviewMinutesPerCall;
  const hourlyLaborValue = values.hourlyLaborValue;
  const setupHours = values.setupHours;
  const monthlyMaintenanceHours = values.monthlyMaintenanceHours;
  const operatingCostPerCall = values.operatingCostPerCall;
  const monthlyPlatformFee = values.monthlyPlatformFee;

  const netMinutesSavedPerCall =
    manualDocMinutesPerCall - aiReviewMinutesPerCall;
  const grossMonthlyHoursSaved =
    (monthlyServiceCalls * netMinutesSavedPerCall) / 60;
  const netMonthlyHoursReclaimed =
    grossMonthlyHoursSaved - monthlyMaintenanceHours;

  const monthlyOperatingCashCost =
    monthlyServiceCalls * operatingCostPerCall + monthlyPlatformFee;
  const annualOperatingCashCost = monthlyOperatingCashCost * 12;

  const setupCost = setupHours * hourlyLaborValue;
  const annualMaintenanceHours = monthlyMaintenanceHours * 12;
  const annualMaintenanceCost = annualMaintenanceHours * hourlyLaborValue;

  const firstYearTotalCost =
    annualOperatingCashCost + setupCost + annualMaintenanceCost;

  const annualGrossTimeValue = grossMonthlyHoursSaved * 12 * hourlyLaborValue;
  const firstYearNetValue = annualGrossTimeValue - firstYearTotalCost;

  const netMonthlyContribution =
    netMonthlyHoursReclaimed * hourlyLaborValue - monthlyOperatingCashCost;

  let paybackMonths = null;
  if (netMonthlyContribution > 0) {
    paybackMonths = setupCost === 0 ? 0 : setupCost / netMonthlyContribution;
  }

  const verdict = buildWorkflowVerdict({
    firstYearTotalCost,
    grossMonthlyHoursSaved,
    firstYearNetValue,
    netMonthlyContribution,
  });

  return {
    netMinutesSavedPerCall,
    grossMonthlyHoursSaved,
    netMonthlyHoursReclaimed,
    monthlyOperatingCashCost,
    annualOperatingCashCost,
    setupCost,
    annualMaintenanceHours,
    annualMaintenanceCost,
    firstYearTotalCost,
    annualGrossTimeValue,
    firstYearNetValue,
    netMonthlyContribution,
    paybackMonths,
    verdict,
  };
}

const econCurrencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const econPreciseCurrencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

const econHoursFormatter = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

function formatEconCurrency(value) {
  if (!Number.isFinite(value)) {
    return "—";
  }
  return econCurrencyFormatter.format(value);
}

function formatEconSignedCurrency(value) {
  if (!Number.isFinite(value)) {
    return "—";
  }
  const formatted = econCurrencyFormatter.format(Math.abs(value));
  if (value > 0) {
    return `+${formatted}`;
  }
  if (value < 0) {
    return `-${formatted}`;
  }
  return formatted;
}

function formatEconHours(value) {
  if (!Number.isFinite(value)) {
    return "—";
  }
  return `${econHoursFormatter.format(value)} hrs`;
}

function formatEconPayback(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Never";
  }
  if (value === 0) {
    return "Immediate";
  }
  const months = econHoursFormatter.format(value);
  return `${months} ${value === 1 ? "month" : "months"}`;
}


function formatEconPreciseCurrency(value) {
  if (!Number.isFinite(value)) {
    return "—";
  }
  return econPreciseCurrencyFormatter.format(value);
}

function buildEconTrace(values, result) {
  return [
    `Net minutes saved per call: ${values.manualDocMinutesPerCall} − ${values.aiReviewMinutesPerCall} = ${result.netMinutesSavedPerCall} min`,
    `Gross monthly hours: ${formatCount(values.monthlyServiceCalls)} calls × ${result.netMinutesSavedPerCall} min ÷ 60 = ${formatEconHours(result.grossMonthlyHoursSaved)}`,
    `Net monthly hours: ${formatEconHours(result.grossMonthlyHoursSaved)} − ${formatEconHours(values.monthlyMaintenanceHours)} = ${formatEconHours(result.netMonthlyHoursReclaimed)}`,
    `Monthly cash: ${formatCount(values.monthlyServiceCalls)} × ${formatEconPreciseCurrency(values.operatingCostPerCall)} + ${formatEconPreciseCurrency(values.monthlyPlatformFee)} = ${formatEconPreciseCurrency(result.monthlyOperatingCashCost)}`,
    `Setup: ${formatEconHours(values.setupHours)} × ${formatEconPreciseCurrency(values.hourlyLaborValue)} = ${formatEconPreciseCurrency(result.setupCost)}`,
    `Annual maintenance: ${formatEconHours(values.monthlyMaintenanceHours)} × 12 × ${formatEconPreciseCurrency(values.hourlyLaborValue)} = ${formatEconPreciseCurrency(result.annualMaintenanceCost)}`,
    `Year 1 total: ${formatEconPreciseCurrency(result.annualOperatingCashCost)} + ${formatEconPreciseCurrency(result.setupCost)} + ${formatEconPreciseCurrency(result.annualMaintenanceCost)} = ${formatEconPreciseCurrency(result.firstYearTotalCost)}`,
    `Year 1 time value: ${formatEconHours(result.grossMonthlyHoursSaved)} × 12 × ${formatEconPreciseCurrency(values.hourlyLaborValue)} = ${formatEconPreciseCurrency(result.annualGrossTimeValue)}`,
    `Year 1 net: ${formatEconPreciseCurrency(result.annualGrossTimeValue)} − ${formatEconPreciseCurrency(result.firstYearTotalCost)} = ${formatEconPreciseCurrency(result.firstYearNetValue)}`,
    `Net monthly contribution: ${formatEconHours(result.netMonthlyHoursReclaimed)} × ${formatEconPreciseCurrency(values.hourlyLaborValue)} − ${formatEconPreciseCurrency(result.monthlyOperatingCashCost)} = ${formatEconPreciseCurrency(result.netMonthlyContribution)}`,
    `Payback: ${formatEconPayback(result.paybackMonths)}`,
  ].join("\n");
}

const ECON_INPUT_IDS = {
  "econ-calls": "monthlyServiceCalls",
  "econ-manual-min": "manualDocMinutesPerCall",
  "econ-review-min": "aiReviewMinutesPerCall",
  "econ-hourly-rate": "hourlyLaborValue",
  "econ-setup-hours": "setupHours",
  "econ-maint-hours": "monthlyMaintenanceHours",
  "econ-cost-per-call": "operatingCostPerCall",
  "econ-platform-fee": "monthlyPlatformFee",
};

const REPORT_LIST_MAP = {
  contradictions: { key: "contradictions", empty: "No contradictions detected." },
  "completed-work": { key: "completedWork", empty: "No completed work recorded." },
  "materials-used": { key: "materialsUsed", empty: "No confirmed materials recorded." },
  observations: { key: "observations", empty: "No observations recorded." },
  uncertainties: { key: "uncertainties", empty: "No uncertainties recorded." },
  "follow-up-actions": {
    key: "followUpActions",
    empty: "No follow-up actions recorded.",
  },
  "missing-fields": { key: "missingFields", empty: "None — required fields present." },
};

const REPORT_DRAFT_MAP = {
  "customer-name": "customerName",
  "service-address": "serviceAddress",
  "equipment-area": "equipmentOrArea",
  "reported-issue": "reportedIssue",
  "pricing-note": "pricingNote",
  "customer-followup": "customerFollowUpDraft",
};


function initDemo(demoRoot) {
  const doc =
    demoRoot.ownerDocument ??
    (typeof document !== "undefined" ? document : null);
  const noteInput = demoRoot.querySelector("#technician-note");
  if (!doc || !noteInput) {
    return null;
  }

  const noteError = demoRoot.querySelector("#note-error");
  const contradictionBox = demoRoot.querySelector("[data-contradiction-box]");
  const facts = demoRoot.querySelector("#confirm-facts");
  const unknowns = demoRoot.querySelector("#confirm-unknowns");
  const manualSend = demoRoot.querySelector("#confirm-manual-send");
  const contradictionWrap = demoRoot.querySelector("#wrap-confirm-contradictions");
  const contradictionConfirm = demoRoot.querySelector("#confirm-contradictions");
  const approveButton = demoRoot.querySelector("#approve-draft-btn");
  const copyReportButton = demoRoot.querySelector("#copy-report-btn");
  const copyFollowUpButton = demoRoot.querySelector("#copy-followup-btn");
  const statusBadge = demoRoot.querySelector("[data-approval='status-badge']");
  const statusText = demoRoot.querySelector("[data-approval='status-text']");
  const copyStatus = demoRoot.querySelector("[data-approval='copy-status']");
  const checkboxes = [facts, unknowns, manualSend, contradictionConfirm].filter(Boolean);

  const listElements = new Map();
  for (const name of Object.keys(REPORT_LIST_MAP)) {
    const list = demoRoot.querySelector(`ul[data-list='${name}']`);
    if (list) {
      listElements.set(name, list);
    }
  }

  let report = extractServiceReport(noteInput.value);
  let approved = false;

  function setTextAll(selector, value, missing) {
    const nodes =
      typeof demoRoot.querySelectorAll === "function"
        ? demoRoot.querySelectorAll(selector)
        : [];
    for (const node of nodes) {
      node.textContent = value;
      if (typeof missing === "boolean") {
        node.setAttribute("data-missing", missing ? "true" : "false");
      }
    }
  }

  function renderList(name) {
    const list = listElements.get(name);
    if (!list) {
      return;
    }
    const config = REPORT_LIST_MAP[name];
    const items = report[config.key] ?? [];
    while (list.firstChild) {
      list.removeChild(list.firstChild);
    }
    for (const item of items) {
      const entry = doc.createElement("li");
      entry.textContent = item;
      list.appendChild(entry);
    }
  }

  function renderReport() {
    for (const [name, key] of Object.entries(REPORT_DRAFT_MAP)) {
      const value = report[key];
      let display = value ?? "Not stated in note";
      if (name === "customer-followup" && !value) {
        display = "No technician note loaded.";
      }
      const missing =
        name === "pricing-note"
          ? report.missingFields.includes("Pricing / rate authorization")
          : value === null || value === undefined || value === "";
      setTextAll(`[data-draft='${name}']`, display, missing);
    }

    for (const name of Object.keys(REPORT_LIST_MAP)) {
      renderList(name);
    }

    if (contradictionBox) {
      contradictionBox.hidden = report.contradictions.length === 0;
    }
    if (noteError) {
      noteError.textContent = report.isEmpty
        ? "Enter or load a technician note to build a draft."
        : "";
      noteError.hidden = !report.isEmpty;
    }
  }

  function readChecks() {
    return {
      facts: Boolean(facts && facts.checked),
      unknowns: Boolean(unknowns && unknowns.checked),
      manualSend: Boolean(manualSend && manualSend.checked),
      contradictionsResolved: Boolean(
        contradictionConfirm && contradictionConfirm.checked,
      ),
    };
  }

  function currentGate() {
    return evaluateApprovalGate({
      isEmpty: report.isEmpty,
      contradictions: report.contradictions,
      checks: readChecks(),
    });
  }

  function setCopyStatus(message) {
    if (copyStatus) {
      copyStatus.textContent = message;
    }
  }

  function syncContradictionControls() {
    const hasConflicts = report.contradictions.length > 0;
    if (contradictionWrap) {
      contradictionWrap.hidden = !hasConflicts;
    }
    if (!hasConflicts && contradictionConfirm) {
      contradictionConfirm.checked = false;
    }
  }

  function renderApproval() {
    const gate = currentGate();
    let state = approved ? "approved" : gate.state;
    if (!approved && gate.canApprove) {
      state = "in-review";
    }

    if (statusBadge) {
      const labels = {
        blocked: "Blocked · Needs review",
        draft: "Draft · Unreviewed",
        "in-review": gate.canApprove ? "Ready to approve" : "In review",
        approved: "Approved · Local copy only",
      };
      statusBadge.textContent = labels[state] ?? "Draft · Unreviewed";
      statusBadge.setAttribute("data-approval-state", state);
    }

    if (statusText) {
      if (report.isEmpty) {
        statusText.textContent = "Load or type a technician note to begin.";
      } else if (approved) {
        statusText.textContent =
          "Approved for local copy. Nothing is sent automatically.";
      } else if (gate.canApprove) {
        statusText.textContent =
          "All review checks confirmed. Select Approve draft to unlock local copy.";
      } else {
        statusText.textContent = `Before approval: ${gate.missingRequirements.join("; ")}.`;
      }
    }

    if (approveButton) {
      approveButton.disabled = !gate.canApprove;
      approveButton.textContent = approved
        ? "Draft approved locally"
        : "Approve draft";
    }
    if (copyReportButton) {
      copyReportButton.disabled = !approved;
    }
    if (copyFollowUpButton) {
      copyFollowUpButton.disabled = !approved;
    }
  }

  function resetReview() {
    for (const checkbox of checkboxes) {
      checkbox.checked = false;
    }
    approved = false;
    setCopyStatus("");
    syncContradictionControls();
    renderApproval();
  }

  function applyNote() {
    report = extractServiceReport(noteInput.value);
    renderReport();
    resetReview();
  }

  async function copyLocal(text, label) {
    if (!approved) {
      setCopyStatus("Approve the draft before copying.");
      return false;
    }
    if (!text) {
      setCopyStatus(`${label} is empty.`);
      return false;
    }
    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard?.writeText
      ) {
        await navigator.clipboard.writeText(text);
        setCopyStatus(`${label} copied locally. Nothing was sent.`);
        return true;
      }
      setCopyStatus(
        `${label} is ready — clipboard access is unavailable in this browser.`,
      );
    } catch {
      setCopyStatus(`${label} could not be copied — select the text manually.`);
    }
    return false;
  }

  for (const button of Array.from(demoRoot.querySelectorAll("[data-fixture]"))) {
    button.addEventListener("click", () => {
      const fixture = SYNTHETIC_FIXTURES[button.getAttribute("data-fixture")];
      if (!fixture) {
        return;
      }
      noteInput.value = fixture.note;
      applyNote();
    });
  }

  const clearButton = demoRoot.querySelector("[data-action='clear-note']");
  if (clearButton) {
    clearButton.addEventListener("click", () => {
      noteInput.value = "";
      applyNote();
    });
  }

  noteInput.addEventListener("input", applyNote);
  noteInput.addEventListener("change", applyNote);

  for (const checkbox of checkboxes) {
    checkbox.addEventListener("change", () => {
      approved = false;
      setCopyStatus("");
      renderApproval();
    });
  }

  if (approveButton) {
    approveButton.addEventListener("click", () => {
      const gate = currentGate();
      approved = gate.canApprove;
      if (approved) {
        setCopyStatus("Local copy unlocked. Nothing is sent automatically.");
      } else {
        setCopyStatus("");
      }
      renderApproval();
    });
  }

  if (copyReportButton) {
    copyReportButton.addEventListener("click", () => {
      void copyLocal(report.structuredTextSummary, "Structured report");
    });
  }

  if (copyFollowUpButton) {
    copyFollowUpButton.addEventListener("click", () => {
      void copyLocal(report.customerFollowUpDraft, "Customer follow-up draft");
    });
  }

  applyNote();

  return {
    applyNote,
    renderReport,
    renderApproval,
    resetReview,
    currentGate,
    getReport: () => report,
    isApproved: () => approved,
  };
}


function initEconomics(form) {
  const doc =
    form.ownerDocument ?? (typeof document !== "undefined" ? document : null);
  if (!doc) {
    return null;
  }

  const inputs = {};
  for (const [id, key] of Object.entries(ECON_INPUT_IDS)) {
    const input = form.querySelector(`#${id}`);
    if (input) {
      inputs[key] = input;
    }
  }
  if (Object.keys(inputs).length === 0) {
    return null;
  }

  const controlsRoot =
    form.ownerDocument && typeof form.ownerDocument.querySelectorAll === "function"
      ? form.ownerDocument
      : form;
  const queryAll = (selector) => Array.from(controlsRoot.querySelectorAll(selector));
  const scenarioButtons = Array.from(
    controlsRoot.querySelectorAll("[data-econ-scenario]"),
  );
  const resetButton = controlsRoot.querySelector("[data-econ-action='reset']");

  function setOutput(name, value) {
    for (const node of queryAll(`[data-econ-output='${name}']`)) {
      node.textContent = value;
    }
  }

  function setVerdictState(state) {
    for (const node of queryAll("[data-econ-output='verdict-badge']")) {
      node.setAttribute("data-verdict-state", state);
    }
  }

  function clearNumericOutputs() {
    for (const name of [
      "net-hours-month",
      "gross-hours-month",
      "monthly-cash-cost",
      "first-year-total-cost",
      "first-year-net",
      "payback-months",
      "net-monthly-contribution",
      "formula-trace",
    ]) {
      setOutput(name, "—");
    }
  }

  function readInputs() {
    const raw = {};
    for (const [key, input] of Object.entries(inputs)) {
      raw[key] = input.value;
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
  }

  function clearErrors() {
    for (const id of Object.keys(ECON_INPUT_IDS)) {
      const error = form.querySelector(`#error-${id}`);
      if (error) {
        error.textContent = "";
        error.hidden = true;
      }
      const input = form.querySelector(`#${id}`);
      if (input) {
        input.removeAttribute("aria-invalid");
      }
    }
  }

  function showErrors(errors) {
    for (const id of Object.keys(ECON_INPUT_IDS)) {
      const key = ECON_INPUT_IDS[id];
      const message = errors[key];
      const error = form.querySelector(`#error-${id}`);
      if (error) {
        error.textContent = message ?? "";
        error.hidden = !message;
      }
      const input = form.querySelector(`#${id}`);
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
    const result = calculateWorkflowEconomics(values);

    setOutput("verdict-badge", result.verdict.label);
    setVerdictState(result.verdict.state);
    setOutput("verdict-summary", result.verdict.summary);
    const netHoursPrefix = result.netMonthlyHoursReclaimed > 0 ? "+" : "";
    setOutput(
      "net-hours-month",
      `${netHoursPrefix}${formatEconHours(result.netMonthlyHoursReclaimed)}/mo`,
    );
    setOutput(
      "gross-hours-month",
      `${formatEconHours(result.grossMonthlyHoursSaved)}/mo`,
    );
    setOutput(
      "monthly-cash-cost",
      `${formatEconPreciseCurrency(result.monthlyOperatingCashCost)}/mo`,
    );
    setOutput(
      "first-year-total-cost",
      formatEconCurrency(result.firstYearTotalCost),
    );
    setOutput("first-year-net", formatEconSignedCurrency(result.firstYearNetValue));
    setOutput("payback-months", formatEconPayback(result.paybackMonths));
    setOutput(
      "net-monthly-contribution",
      `${formatEconSignedCurrency(result.netMonthlyContribution)}/mo`,
    );
    setOutput("formula-trace", buildEconTrace(values, result));
    setOutput(
      "results-status",
      `${result.verdict.label}. ${netHoursPrefix}${formatEconHours(
        result.netMonthlyHoursReclaimed,
      )} reclaimed per month; ${formatEconSignedCurrency(
        result.netMonthlyContribution,
      )}/mo net after upkeep.`,
    );

    return result;
  }

  function updateAriaPressed(activeScenario) {
    for (const button of scenarioButtons) {
      button.setAttribute(
        "aria-pressed",
        button.getAttribute("data-econ-scenario") === activeScenario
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
    const { valid, values, errors } = validateEconomicsInputs(readInputs());
    showErrors(errors);
    if (!valid) {
      setOutput("verdict-badge", "Check inputs");
      setVerdictState("invalid");
      setOutput(
        "verdict-summary",
        "One or more fields need attention. Fix the highlighted inputs to recalculate.",
      );
      setOutput("results-status", "Fix the highlighted inputs to see results.");
      clearNumericOutputs();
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
      const scenario = ECON_SCENARIOS[button.getAttribute("data-econ-scenario")];
      if (!scenario) {
        return;
      }
      clearErrors();
      setInputValues(scenario.inputs);
      updateAriaPressed(button.getAttribute("data-econ-scenario"));
      render(scenario.inputs);
    });
  }

  if (resetButton) {
    resetButton.addEventListener("click", () => {
      clearErrors();
      setInputValues(ECON_DEFAULTS);
      updateAriaPressed(null);
      render(ECON_DEFAULTS);
    });
  }

  clearErrors();
  updateAriaPressed(null);

  const initial = validateEconomicsInputs(readInputs());
  if (initial.valid) {
    render(initial.values);
  } else {
    setInputValues(ECON_DEFAULTS);
    render(ECON_DEFAULTS);
  }

  return { render, handleSubmit, readInputs };
}


function matchesSelector(node, selector) {
  return typeof node.matches === "function" && node.matches(selector);
}

/**
 * Wire the demo and the economics form inside `root`.
 * Both sections are optional; a missing section leaves the other working.
 */
export function initPlumberArtifact(root = undefined) {
  const scope = root ?? (typeof document !== "undefined" ? document : null);
  if (!scope || typeof scope.querySelector !== "function") {
    return null;
  }

  const demoRoot =
    scope.querySelector("#plumber-demo-root") ??
    (matchesSelector(scope, "#plumber-demo-root") ? scope : null);
  const econForm =
    scope.querySelector("#shop-economics-form") ??
    (matchesSelector(scope, "#shop-economics-form") ? scope : null);

  const demo = demoRoot ? initDemo(demoRoot) : null;
  const economics = econForm ? initEconomics(econForm) : null;

  if (!demo && !economics) {
    return null;
  }

  return { demo, economics };
}

if (typeof document !== "undefined") {
  const boot = () => initPlumberArtifact(document);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
}

