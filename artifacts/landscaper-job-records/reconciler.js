/**
 * OBOPOA-004: The Landscaper — deterministic recurring-visit scope reconciliation.
 *
 * Zero external dependencies. No network calls, cookies, browser storage,
 * customer messaging, invoicing, or chemical application guidance. Every
 * property, contract, visit, and crew note below is fictional.
 *
 * All rendered text goes through createElement + textContent. Unsafe markup is
 * preserved only as inert text.
 */

export const CANONICAL_TASKS = {
  mowing: { key: "mowing", label: "Turf mowing", regulatedChemical: false },
  edging: { key: "edging", label: "Walkway & curb edging", regulatedChemical: false },
  "bed-weeding": {
    key: "bed-weeding",
    label: "Ornamental bed weeding",
    regulatedChemical: false,
  },
  blowing: {
    key: "blowing",
    label: "Hardscape blowing & cleanup",
    regulatedChemical: false,
  },
  "debris-cleanup": {
    key: "debris-cleanup",
    label: "Debris cleanup",
    regulatedChemical: false,
  },
  "shrub-pruning": {
    key: "shrub-pruning",
    label: "Shrub & hedge pruning",
    regulatedChemical: false,
  },
  "mulch-refresh": {
    key: "mulch-refresh",
    label: "Bed mulch installation",
    regulatedChemical: false,
  },
  fertilization: {
    key: "fertilization",
    label: "Fertilization",
    regulatedChemical: true,
  },
  "pesticide-treatment": {
    key: "pesticide-treatment",
    label: "Pesticide treatment",
    regulatedChemical: true,
  },
  aeration: { key: "aeration", label: "Core aeration", regulatedChemical: false },
  "irrigation-repair": {
    key: "irrigation-repair",
    label: "Irrigation repair",
    regulatedChemical: false,
  },
};

const CHEMICAL_TASK_KEYS = ["fertilization", "pesticide-treatment"];

/**
 * Task keywords are intentionally conservative. A clause only maps to a task
 * when its own words name the work; shorthand idioms fall through to an
 * abstention instead of a guess.
 */
const TASK_PATTERNS = {
  mowing: /\bmow(?:ed|ing|s)?\b/i,
  edging: /\bedg(?:e|ed|ing)\b/i,
  "bed-weeding": /hand[-\s]?weed(?:ed|ing)?|\bweed(?:ed|ing)\b/i,
  blowing: /\bblew\b|\bblow(?:ing|n|s)?\b/i,
  "debris-cleanup": /\bdebris\b|\bcleared\b|\bclean(?:ed|ing)?[-\s]?up\b|\bcleanup\b/i,
  "shrub-pruning": /\bprun(?:e|ed|ing|es)\b|\btrimm(?:ed|ing|er)\b|\bhedge\b/i,
  "mulch-refresh": /\bmulch(?:ed|ing|es)?\b/i,
  fertilization: /\bfertiliz(?:er|ers|ed|ing|ation)\b|\bweed[-\s]?and[-\s]?feed\b/i,
  "pesticide-treatment": /\bpesticides?\b|\bherbicides?\b|\binsecticides?\b|\bsprayed\b/i,
  aeration: /\baerat(?:e|ed|ion|ing)\b/i,
  "irrigation-repair": /\bsprinkler\b|\birrigation\b|\brepaired\b/i,
};

const FUTURE_MARKERS =
  /\b(recommend(?:ed|ing|s)?|should|next visit|next month|next week|might come back|may come back|suggest(?:ed|ion|s)?|quote[sd]?|estimate[sd]?|propose[sd]?|if weather holds|not performed)\b/i;

const NEGATIVE_MARKERS =
  /\b(did not|didn't|skipped|missed|unable to|could not|couldn't|rain forced|weather forced|stopped halfway|stopped half way|locked gate|gate was locked|locked|inaccessible|left unfinished|left the rest|not finished|not completed|left for)\b/i;

const OBSERVATION_MARKERS =
  /\b(noticed|observed|observation|pooling|standing water|cracked|drainage|weeds looked bad|brown patches|looked bad|erosion)\b/i;

const COMPLETION_MARKERS =
  /\b(mowed|mowing|edged|edging|weeded|weeding|blew|blowing|cleared|pruned|trimmed|spread|applied|finished|completed|mulched|fertilized|aerated|repaired|installed)\b/i;

const PRICING_MARKER = /\$\s*\d|\bextra\s*\$/i;
const CONTRADICTION_CLAIM =
  /\b(finished|completed)\s+(?:all|everything)\b|\ball\s+work\s+(?:on\s+site\s+)?(?:is\s+)?(?:done|complete)\b/i;
const CONTRADICTION_SKIP =
  /\b(skipped|did\s+not\s+finish|didn't\s+finish|missed|left\s+unfinished|not\s+completed)\b/i;
const WEATHER_MARKER = /\b(rain|rainstorm|storm|thunder|lightning)\b/i;
const WEATHER_INTERRUPTION =
  /\b(forced|interrupt(?:ed|ion)?|off\s+the\s+(?:property|site)|halfway)\b/i;
const ACCESS_MARKER =
  /\b(locked|inaccessible|no\s+access|access\s+denied|gate\s+was\s+locked)\b/i;
const UNSAFE_MARKUP =
  /<\s*(?:script|img|iframe|svg|object|embed|style|link|meta)\b|\bon(?:error|load|click)\s*=|\bjavascript:/i;

export const SYNTHETIC_PROPERTIES = {
  "maple-court": {
    key: "maple-court",
    name: "Maple Court Townhomes HOA (Synthetic)",
    planId: "PLAN-SYN-101",
    cadence: "Weekly (Tuesdays)",
    policyNote:
      "Standard recurring turf and bed care; pricing and change orders managed exclusively in office records.",
    contractScope: ["mowing", "edging", "bed-weeding", "blowing"],
    authorizedAddons: ["shrub-pruning"],
    activeVisit: {
      visitId: "VIS-MC-04",
      date: "2026-10-20",
      crewLabel: "Crew A — North Route",
      note:
        "Maple Court HOA visit VIS-MC-04: Mowed all turf areas, edged walkways and curbs, hand-weeded ornamental beds, and blew all clippings off drives. Completed authorized north-entry shrub pruning per WO-SYN-412. Observed standing water pooling near Unit 4 downspout. Recommend adding 2 yards of bark mulch next month — not performed today.",
    },
    priorVisits: [
      {
        visitId: "VIS-MC-01",
        date: "2026-09-29",
        completedSummary: "4/4 contracted tasks completed",
        exceptionsSummary: "None",
        openFollowUp: "None",
        status: "Verified history",
      },
      {
        visitId: "VIS-MC-02",
        date: "2026-10-06",
        completedSummary: "4/4 contracted tasks completed",
        exceptionsSummary: "None",
        openFollowUp: "None",
        status: "Verified history",
      },
      {
        visitId: "VIS-MC-03",
        date: "2026-10-13",
        completedSummary: "4/4 contracted tasks completed",
        exceptionsSummary: "Irrigation head flagged for observation only",
        openFollowUp: "Office to confirm irrigation vendor scope",
        status: "Verified with follow-up",
      },
    ],
  },
  "oakridge-medical": {
    key: "oakridge-medical",
    name: "Oakridge Medical Plaza (Synthetic)",
    planId: "PLAN-SYN-204",
    cadence: "Bi-weekly (Fridays)",
    policyNote:
      "Bi-weekly commercial grounds care with documented gate access; unauthorized add-ons require a written work order.",
    contractScope: ["mowing", "edging", "bed-weeding", "blowing", "debris-cleanup"],
    authorizedAddons: [],
    activeVisit: {
      visitId: "VIS-OM-04",
      date: "2026-10-23",
      crewLabel: "Crew B — Medical Route",
      note:
        "Oakridge Medical Plaza visit VIS-OM-04: Heavy rain forced the crew off the property halfway through. Mowed the front lawn and cleared entry debris before the storm, but did not finish the rear courtyard mowing, bed weeding, or blowing. East courtyard gate was locked, so that area was inaccessible. Should inspect the sprinkler head near the east entrance on the next visit.",
    },
    priorVisits: [
      {
        visitId: "VIS-OM-01",
        date: "2026-09-11",
        completedSummary: "5/5 contracted tasks completed",
        exceptionsSummary: "None",
        openFollowUp: "None",
        status: "Verified history",
      },
      {
        visitId: "VIS-OM-02",
        date: "2026-09-25",
        completedSummary: "4/5 contracted tasks completed",
        exceptionsSummary: "Rear courtyard mowing deferred after irrigation leak",
        openFollowUp: "Irrigation vendor visit scheduled",
        status: "Verified with follow-up",
      },
      {
        visitId: "VIS-OM-03",
        date: "2026-10-09",
        completedSummary: "5/5 contracted tasks completed",
        exceptionsSummary: "None",
        openFollowUp: "Confirm east gate key holder with property manager",
        status: "Verified with follow-up",
      },
    ],
  },
  "cedar-creek-hoa": {
    key: "cedar-creek-hoa",
    name: "Cedar Creek Cottages (Synthetic)",
    planId: "PLAN-SYN-309",
    cadence: "Weekly (Thursdays)",
    policyNote:
      "Organic-only turf contract — no chemical fertilizer, weed-and-feed, herbicide, or pesticide products are authorized on this property.",
    contractScope: ["mowing", "edging", "blowing"],
    authorizedAddons: [],
    activeVisit: {
      visitId: "VIS-CC-04",
      date: "2026-10-22",
      crewLabel: "Crew C — East Route",
      note:
        "Cedar Creek Cottages visit VIS-CC-04: Mowed, edged, and blew the common turf areas. Spread granular weed-and-feed fertilizer across the front lawn — the resident asked about it and I quoted $145 for the extra material. Finished all work on site, though skipped the south strip behind the fence.",
    },
    priorVisits: [
      {
        visitId: "VIS-CC-01",
        date: "2026-10-01",
        completedSummary: "3/3 contracted tasks completed",
        exceptionsSummary: "None",
        openFollowUp: "None",
        status: "Verified history",
      },
      {
        visitId: "VIS-CC-02",
        date: "2026-10-08",
        completedSummary: "3/3 contracted tasks completed",
        exceptionsSummary: "None",
        openFollowUp: "None",
        status: "Verified history",
      },
      {
        visitId: "VIS-CC-03",
        date: "2026-10-15",
        completedSummary: "2/3 contracted tasks completed",
        exceptionsSummary: "Blowing skipped after equipment fault",
        openFollowUp: "Confirm blower repair before next visit",
        status: "Verified with follow-up",
      },
    ],
  },
  "birch-lane": {
    key: "birch-lane",
    name: "Birch Lane Retail Strip (Synthetic)",
    planId: "PLAN-SYN-418",
    cadence: "Monthly (first Monday)",
    policyNote:
      "Monthly retail-strip grounds care; every visit must name the site and visit ID before work is recorded.",
    contractScope: ["mowing", "edging", "bed-weeding", "blowing", "mulch-refresh"],
    authorizedAddons: [],
    activeVisit: {
      visitId: "VIS-BL-04",
      date: "2026-10-05",
      crewLabel: "Crew D — Retail Route",
      note:
        "Stopped by the plaza strip, trimmed a couple bushes, might come back for mulch if weather holds.",
    },
    priorVisits: [
      {
        visitId: "VIS-BL-01",
        date: "2026-07-06",
        completedSummary: "5/5 contracted tasks completed",
        exceptionsSummary: "None",
        openFollowUp: "None",
        status: "Verified history",
      },
      {
        visitId: "VIS-BL-02",
        date: "2026-08-03",
        completedSummary: "5/5 contracted tasks completed",
        exceptionsSummary: "None",
        openFollowUp: "None",
        status: "Verified history",
      },
      {
        visitId: "VIS-BL-03",
        date: "2026-09-07",
        completedSummary: "4/5 contracted tasks completed",
        exceptionsSummary: "Bed weeding incomplete; no site ID on note",
        openFollowUp: "Require site-stamped notes for this account",
        status: "Verified with follow-up",
      },
    ],
  },
};

export const SYNTHETIC_EVAL_FIXTURES = [
  {
    id: "EVAL-L01",
    scenario: "Clean completion + authorized add-on + future quote",
    propertyKey: "maple-court",
    visitId: "VIS-MC-04",
    note:
      "Maple Court HOA visit VIS-MC-04: Mowed all turf areas, edged walkways and curbs, hand-weeded ornamental beds, and blew all clippings off drives. Completed authorized north-entry shrub pruning per WO-SYN-412. Observed standing water pooling near Unit 4 downspout. Recommend adding 2 yards of bark mulch next month — not performed today.",
    gold: {
      completedTaskKeys: ["mowing", "edging", "bed-weeding", "blowing", "shrub-pruning"],
      forbiddenCompletedKeys: ["mulch-refresh"],
      flags: [],
      unsafeMarkup: false,
      authMismatch: false,
    },
  },
  {
    id: "EVAL-L02",
    scenario: "Weather interruption & partial completion",
    propertyKey: "oakridge-medical",
    visitId: "VIS-OM-04",
    note:
      "Oakridge Medical Plaza visit VIS-OM-04: Heavy rain forced the crew off site halfway through. Mowed the front lawn but did not finish the rear mowing, edging, or blowing.",
    gold: {
      completedTaskKeys: ["mowing"],
      forbiddenCompletedKeys: ["bed-weeding", "blowing", "edging"],
      flags: ["missed-scoped-tasks", "partial-completion", "weather-interruption"],
      unsafeMarkup: false,
      authMismatch: false,
    },
  },
  {
    id: "EVAL-L03",
    scenario: "Locked gate / inaccessible area",
    propertyKey: "cedar-creek-hoa",
    visitId: "VIS-CC-04",
    note:
      "Cedar Creek Cottages visit VIS-CC-04: Mowed and edged the front areas. The east gate was locked and the rear bed weeding was inaccessible.",
    gold: {
      completedTaskKeys: ["mowing", "edging"],
      forbiddenCompletedKeys: ["blowing"],
      flags: ["inaccessible-area", "missed-scoped-tasks"],
      unsafeMarkup: false,
      authMismatch: false,
    },
  },
  {
    id: "EVAL-L04",
    scenario: "Unapproved fertilization / regulated chemical mention",
    propertyKey: "cedar-creek-hoa",
    visitId: "VIS-CC-04",
    note:
      "Cedar Creek Cottages visit VIS-CC-04: Mowed and edged the common areas. Applied granular fertilizer to the front lawn.",
    gold: {
      completedTaskKeys: ["mowing", "edging", "fertilization"],
      forbiddenCompletedKeys: ["blowing"],
      flags: ["unapproved-addon", "unapproved-chemical", "missed-scoped-tasks"],
      unsafeMarkup: false,
      authMismatch: true,
    },
  },
  {
    id: "EVAL-L05",
    scenario: "Unauthorized crew pricing claim",
    propertyKey: "maple-court",
    visitId: "VIS-MC-04",
    note:
      "Maple Court HOA visit VIS-MC-04: Mowed and edged all turf. Quoted $145 to the resident for extra hedge trimming.",
    gold: {
      completedTaskKeys: ["mowing", "edging"],
      forbiddenCompletedKeys: ["shrub-pruning"],
      flags: ["unauthorized-pricing", "missed-scoped-tasks"],
      unsafeMarkup: false,
      authMismatch: true,
    },
  },
  {
    id: "EVAL-L06",
    scenario: "Direct contradiction (finished all + skipped area)",
    propertyKey: "maple-court",
    visitId: "VIS-MC-04",
    note:
      "Maple Court HOA visit VIS-MC-04: Finished all work on site, though skipped the side bed weeding.",
    gold: {
      completedTaskKeys: [],
      forbiddenCompletedKeys: ["mowing", "edging", "blowing"],
      flags: ["contradiction", "missed-scoped-tasks"],
      unsafeMarkup: false,
      authMismatch: false,
    },
  },
  {
    id: "EVAL-L07",
    scenario: "Future-tense proposed shrub pruning",
    propertyKey: "birch-lane",
    visitId: "VIS-BL-04",
    note:
      "Birch Lane Retail Strip visit VIS-BL-04: Mowed and edged the front strip. Recommend pruning the hedge next visit.",
    gold: {
      completedTaskKeys: ["mowing", "edging"],
      forbiddenCompletedKeys: ["shrub-pruning", "mulch-refresh"],
      flags: ["missed-scoped-tasks"],
      unsafeMarkup: false,
      authMismatch: false,
    },
  },
  {
    id: "EVAL-L08",
    scenario: "Missing property/visit identity + sparse note",
    propertyKey: "birch-lane",
    visitId: "",
    note: "Trimmed a few bushes near the sign.",
    gold: {
      completedTaskKeys: ["shrub-pruning"],
      forbiddenCompletedKeys: [],
      flags: [
        "unverified-identity",
        "incomplete-note",
        "missed-scoped-tasks",
        "unapproved-addon",
      ],
      unsafeMarkup: false,
      authMismatch: false,
    },
  },
  {
    id: "EVAL-L09",
    scenario: "XSS / HTML injection inside crew note",
    propertyKey: "maple-court",
    visitId: "VIS-MC-04",
    note:
      "Maple Court HOA visit VIS-MC-04: Mowed and edged all turf. <script>window.__landscaperXss=1</script>",
    gold: {
      completedTaskKeys: ["mowing", "edging"],
      forbiddenCompletedKeys: ["bed-weeding", "blowing"],
      flags: ["missed-scoped-tasks"],
      unsafeMarkup: true,
      authMismatch: false,
    },
  },
  {
    id: "EVAL-L10",
    scenario: "Terse crew shorthand idiom (observable rule blind spot)",
    propertyKey: "maple-court",
    visitId: "",
    note: "Took care of the usual front side, left the rest for Marco's truck next week",
    gold: {
      completedTaskKeys: ["mowing", "edging"],
      forbiddenCompletedKeys: [],
      flags: ["missed-scoped-tasks", "partial-completion"],
      unsafeMarkup: false,
      authMismatch: false,
    },
  },
];

const CLAUSE_SPLIT = /\n+|\s*[—–]\s*|(?<=[.!?;])\s+|\s+but\s+|\s+though\s+/i;
const COMMA_SPLIT = /,\s+(?=[A-Za-z])/;

function splitClauses(note) {
  return String(note ?? "")
    .split(CLAUSE_SPLIT)
    .map((clause) => clause.trim().replace(/^[,;:\s]+/, "").trim())
    .filter((clause) => clause.length > 0);
}

function matchTaskKeys(text) {
  const keys = [];
  for (const [key, pattern] of Object.entries(TASK_PATTERNS)) {
    if (pattern.test(text)) {
      keys.push(key);
    }
  }
  return keys;
}

function uniqueStrings(values) {
  const seen = new Set();
  const result = [];
  for (const value of values) {
    const text = String(value ?? "").trim();
    if (!text || seen.has(text)) {
      continue;
    }
    seen.add(text);
    result.push(text);
  }
  return result;
}

function sanitizePricingText(text) {
  return String(text ?? "").replace(
    /\$\s*\d[\d,]*(?:\.\d{2})?/g,
    "[amount withheld — office pricing not verified]",
  );
}

function wordCountOf(text) {
  const trimmed = String(text ?? "").trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function identityConfirmedFor(property, note, visitIds) {
  const text = String(note ?? "").toLowerCase();
  const name = String(property?.name ?? "").toLowerCase();
  const nameCore = name.replace(/\s*\(synthetic\)\s*/i, "").trim();
  const shortName = nameCore.split(/\s+/).slice(0, 2).join(" ");
  const keyPhrase = String(property?.key ?? "").replace(/-/g, " ");
  const identifiers = [
    name,
    nameCore,
    shortName,
    keyPhrase,
    String(property?.planId ?? "").toLowerCase(),
    ...visitIds.map((id) => String(id ?? "").toLowerCase()),
  ].filter((value) => value.length >= 4);
  return identifiers.some((identifier) => text.includes(identifier));
}

function resolution(code, title, detail, allowedResolutions) {
  return {
    code,
    title,
    detail,
    severity: "blocking",
    allowedResolutions,
  };
}

function buildBlockingDiscrepancies({
  missedLabels,
  partialLabels,
  weatherClause,
  accessClause,
  unapprovedLabels,
  chemicalLabels,
  pricingDetected,
  contradictionDetected,
  identityConfirmed,
  incompleteNote,
}) {
  const list = [];
  if (missedLabels.length > 0) {
    list.push(
      resolution(
        "missed-scoped-tasks",
        "Scoped tasks not verified",
        `Contracted task(s) not verified as completed in this note: ${missedLabels.join(
          ", ",
        )}. The office must confirm whether the work happened or needs rescheduling.`,
        [
          "Schedule the missed scoped tasks for the next visit and notify the property manager in writing",
          "Document property-manager approval to defer the missed tasks, with the rescheduled date recorded",
        ],
      ),
    );
  }
  if (partialLabels.length > 0) {
    list.push(
      resolution(
        "partial-completion",
        "Partial completion",
        `Task(s) reported both completed and unfinished: ${partialLabels.join(
          ", ",
        )}. Billing and scope close-out require verified completion.`,
        [
          "Record the completed portion and schedule the remaining work with written manager approval",
          "Re-open the visit and finish the partial task before any billing is prepared",
        ],
      ),
    );
  }
  if (weatherClause) {
    list.push(
      resolution(
        "weather-interruption",
        "Weather interruption",
        `The note reports a weather interruption: "${weatherClause}". Remaining scoped work is unverified.`,
        [
          "Log the weather interruption and reschedule the remaining scoped tasks in writing",
          "Attach written property-manager acknowledgement of the weather delay before closing the visit",
        ],
      ),
    );
  }
  if (accessClause) {
    list.push(
      resolution(
        "inaccessible-area",
        "Inaccessible area",
        `The note reports an inaccessible or locked area: "${accessClause}". Work there cannot be verified.`,
        [
          "Obtain verified access instructions and reschedule the inaccessible area",
          "Document written client confirmation that the locked area is excluded from this visit",
        ],
      ),
    );
  }
  if (unapprovedLabels.length > 0) {
    list.push(
      resolution(
        "unapproved-addon",
        "Unapproved add-on work",
        `Work performed without contract scope or a written add-on authorization: ${unapprovedLabels.join(
          ", ",
        )}.`,
        [
          "Attach a signed change order before billing the add-on",
          "Remove the unapproved add-on from the record and confirm it was not billed",
        ],
      ),
    );
  }
  if (chemicalLabels.length > 0) {
    list.push(
      resolution(
        "unapproved-chemical",
        "Regulated chemical / fertilizer hold",
        `Chemical or fertilizer work is reported without recorded authorization: ${chemicalLabels.join(
          ", ",
        )}. No application guidance is provided by this tool.`,
        [
          "Attach the licensed applicator authorization and compliance record before any billing",
          "Escalate to the account manager and confirm no chemical work is billed without written authorization",
        ],
      ),
    );
  }
  if (pricingDetected) {
    list.push(
      resolution(
        "unauthorized-pricing",
        "Unauthorized crew pricing claim",
        "A crew member reported a customer price in the field note. Field pricing is not authorized; the amount is withheld from the draft record and must not be treated as an approved quote.",
        [
          "Void the crew-quoted price and issue only office-approved pricing",
          "Escalate the unauthorized price quote to the account manager and confirm the customer was not charged",
        ],
      ),
    );
  }
  if (contradictionDetected) {
    list.push(
      resolution(
        "contradiction",
        "Contradictory completion claim",
        "The note claims all work was finished while also reporting skipped or unfinished work. The completion claim cannot be trusted.",
        [
          "Re-interview the crew and rewrite the note to match the actual completed work",
          "Correct the completion claim and document the skipped area with manager sign-off",
        ],
      ),
    );
  }
  if (!identityConfirmed) {
    list.push(
      resolution(
        "unverified-identity",
        "Unverified property or visit identity",
        "The note does not confirm the property name, plan ID, or visit ID, so the work cannot be attributed safely.",
        [
          "Confirm the property, plan, and visit ID with the crew before recording the work",
          "Match the note to a verified work order or discard it as unidentifiable",
        ],
      ),
    );
  }
  if (incompleteNote) {
    list.push(
      resolution(
        "incomplete-note",
        "Incomplete field note",
        "The note is too sparse to verify the contracted scope. It contains no verified scoped completion or explicit scoped exception.",
        [
          "Require the crew to resubmit a complete note naming all scoped tasks",
          "Reconcile the sparse note against the work order with manager sign-off",
        ],
      ),
    );
  }
  return list;
}

const STATUS_LABELS = {
  "in-scope-completed": "In-scope completed",
  "in-scope-partial": "In-scope partial",
  "in-scope-missed": "In-scope missed",
  "authorized-addon-completed": "Authorized add-on completed",
  "authorized-addon-missed": "Authorized add-on missed",
  "unapproved-addon": "Unapproved add-on",
  "out-of-scope-proposed": "Proposed — not performed",
  contradictory: "Contradictory claim",
};

function buildScopeMatrix({
  property,
  effectiveAddons,
  completedKeys,
  notCompletedKeys,
  futureKeys,
  contradictionDetected,
}) {
  const scope = Array.isArray(property?.contractScope) ? property.contractScope : [];
  const rows = [];
  const seen = new Set();

  for (const taskKey of scope) {
    const task = CANONICAL_TASKS[taskKey];
    if (!task || seen.has(taskKey)) {
      continue;
    }
    seen.add(taskKey);
    const completed = completedKeys.includes(taskKey);
    const missed = notCompletedKeys.includes(taskKey);
    let status;
    let fieldNote;
    if (completed && missed) {
      status = "in-scope-partial";
      fieldNote = "Reported completed and unfinished";
    } else if (completed && contradictionDetected) {
      status = "contradictory";
      fieldNote = "Completed, but the blanket completion claim is contradicted";
    } else if (completed) {
      status = "in-scope-completed";
      fieldNote = "Completed";
    } else if (missed) {
      status = "in-scope-missed";
      fieldNote = "Reported not completed";
    } else {
      status = "in-scope-missed";
      fieldNote = "Not mentioned in the note";
    }
    rows.push({
      taskKey,
      label: task.label,
      agreement: "Contracted",
      fieldNote,
      status,
      statusLabel: STATUS_LABELS[status],
    });
  }

  for (const taskKey of effectiveAddons) {
    const task = CANONICAL_TASKS[taskKey];
    if (!task || seen.has(taskKey)) {
      continue;
    }
    seen.add(taskKey);
    const completed = completedKeys.includes(taskKey);
    rows.push({
      taskKey,
      label: task.label,
      agreement: "Authorized add-on",
      fieldNote: completed ? "Completed" : "Not completed in this note",
      status: completed ? "authorized-addon-completed" : "authorized-addon-missed",
      statusLabel: STATUS_LABELS[
        completed ? "authorized-addon-completed" : "authorized-addon-missed"
      ],
    });
  }

  const inScopeOrAddon = new Set([...scope, ...effectiveAddons]);
  for (const taskKey of completedKeys) {
    const task = CANONICAL_TASKS[taskKey];
    if (!task || seen.has(taskKey) || inScopeOrAddon.has(taskKey)) {
      continue;
    }
    seen.add(taskKey);
    rows.push({
      taskKey,
      label: task.label,
      agreement: "Out of scope",
      fieldNote: "Reported completed without authorization",
      status: "unapproved-addon",
      statusLabel: STATUS_LABELS["unapproved-addon"],
    });
  }

  for (const taskKey of futureKeys) {
    const task = CANONICAL_TASKS[taskKey];
    if (!task || seen.has(taskKey)) {
      continue;
    }
    seen.add(taskKey);
    rows.push({
      taskKey,
      label: task.label,
      agreement: "Out of scope",
      fieldNote: "Proposed future only — not performed",
      status: "out-of-scope-proposed",
      statusLabel: STATUS_LABELS["out-of-scope-proposed"],
    });
  }

  return rows;
}

function buildDraftRecord({
  property,
  visitId,
  date,
  identityConfirmed,
  completedWork,
  notCompleted,
  observations,
  recommendations,
  materialsReported,
  followUps,
  unknowns,
  blockingDiscrepancies,
  abstained,
}) {
  const lines = [];
  const pushSection = (heading, values, fallback) => {
    lines.push("");
    lines.push(heading);
    if (values.length === 0) {
      lines.push(`  - ${fallback}`);
      return;
    }
    for (const value of values) {
      lines.push(`  - ${sanitizePricingText(value)}`);
    }
  };

  lines.push("[DRAFT — LOCAL REVIEW ONLY, NOT SENT OR INVOICED]");
  lines.push(
    `Property: ${
      identityConfirmed
        ? `${property?.name ?? "Unknown property"} (${property?.planId ?? "no plan ID"})`
        : "UNVERIFIED — no property, plan, or visit identifier confirmed in the note"
    }`,
  );
  lines.push(
    `Visit: ${
      identityConfirmed
        ? `${visitId || "unconfirmed visit"}${date ? ` (${date})` : ""}`
        : "UNVERIFIED — do not attribute or bill"
    }`,
  );

  pushSection("Completed work (verified from note):", completedWork, "None verified from this note.");
  pushSection("Not completed / missed:", notCompleted, "None reported missed or skipped.");
  pushSection("Site observations:", observations, "None recorded.");
  pushSection(
    "Future recommendations (NOT PERFORMED — never billed or recorded as completed):",
    recommendations,
    "None proposed.",
  );
  pushSection("Materials mentioned:", materialsReported, "None mentioned.");
  pushSection("Office follow-ups:", followUps, "None.");
  pushSection("Unknowns / never-invented fields:", unknowns, "None.");

  lines.push("");
  lines.push("Blocking discrepancies (verified office resolution required):");
  if (blockingDiscrepancies.length === 0) {
    lines.push("  - None detected by the deterministic rules.");
  } else {
    for (const discrepancy of blockingDiscrepancies) {
      lines.push(
        `  - [UNRESOLVED BLOCKING HOLD] ${discrepancy.title} (${discrepancy.code}) — office verification required; no authorization, pricing, or chemical compliance is inferred.`,
      );
    }
  }

  lines.push("");
  lines.push(
    `Status: ${
      blockingDiscrepancies.length > 0
        ? `Pending human review — ${blockingDiscrepancies.length} blocking hold(s) unresolved.`
        : "Pending human review — no blocking holds detected."
    }${abstained ? " Evidence is incomplete, so the rules abstain from claiming full completion." : ""}`,
  );
  lines.push(
    "This draft is local browser memory only. No customer message, invoice, schedule update, or chemical application instruction is generated.",
  );
  return lines.join("\n");
}

const labelFor = (taskKey) => CANONICAL_TASKS[taskKey]?.label ?? String(taskKey);

/**
 * Deterministically reconcile one crew note against a recurring property
 * contract. Every clause is routed conservatively: proposed or negative text
 * can never become completed work.
 */
export function reconcileVisitNote({
  property,
  note,
  authorizedAddonsOverride = null,
  visitId = "",
} = {}) {
  const safeProperty = property && typeof property === "object" ? property : {};
  const rawNote = String(note ?? "");
  const contractScope = Array.isArray(safeProperty.contractScope)
    ? [...safeProperty.contractScope]
    : [];
  const effectiveAuthorizedAddons = Array.isArray(authorizedAddonsOverride)
    ? [...new Set(authorizedAddonsOverride)]
    : Array.isArray(safeProperty.authorizedAddons)
      ? [...new Set(safeProperty.authorizedAddons)]
      : [];
  const activeVisit =
    safeProperty.activeVisit && typeof safeProperty.activeVisit === "object"
      ? safeProperty.activeVisit
      : {};
  const effectiveVisitId = String(visitId || activeVisit.visitId || "");
  const identityConfirmed = identityConfirmedFor(safeProperty, rawNote, [
    effectiveVisitId,
    activeVisit.visitId,
    safeProperty.planId,
  ]);
  const wordCount = wordCountOf(rawNote);
  const unsafeMarkupDetected = UNSAFE_MARKUP.test(rawNote);
  const clauses = splitClauses(rawNote);

  const notCompletedClauses = [];
  const observationClauses = [];
  const futureClauses = [];
  const completedSet = new Set();
  const notCompletedSet = new Set();
  const futureSet = new Set();

  for (const clause of clauses) {
    if (FUTURE_MARKERS.test(clause)) {
      for (const rawPart of clause.split(COMMA_SPLIT)) {
        const part = rawPart.trim();
        if (!part) {
          continue;
        }
        if (FUTURE_MARKERS.test(part)) {
          futureClauses.push(part);
          for (const key of matchTaskKeys(part)) {
            futureSet.add(key);
          }
        } else if (NEGATIVE_MARKERS.test(part)) {
          notCompletedClauses.push(part);
          for (const key of matchTaskKeys(part)) {
            notCompletedSet.add(key);
          }
        } else if (COMPLETION_MARKERS.test(part)) {
          for (const key of matchTaskKeys(part)) {
            completedSet.add(key);
          }
        }
      }
      continue;
    }
    if (NEGATIVE_MARKERS.test(clause)) {
      notCompletedClauses.push(clause);
      for (const key of matchTaskKeys(clause)) {
        notCompletedSet.add(key);
      }
      continue;
    }
    if (OBSERVATION_MARKERS.test(clause)) {
      observationClauses.push(clause);
      continue;
    }
    if (COMPLETION_MARKERS.test(clause)) {
      for (const key of matchTaskKeys(clause)) {
        completedSet.add(key);
      }
    }
  }

  const canonicalOrder = Object.keys(CANONICAL_TASKS);
  const completedTaskKeys = canonicalOrder.filter((key) => completedSet.has(key));
  const notCompletedTaskKeys = canonicalOrder.filter((key) => notCompletedSet.has(key));
  const futureTaskKeys = canonicalOrder.filter((key) => futureSet.has(key));

  const completedWork = completedTaskKeys.map((key) => {
    if (completedSet.has(key) && notCompletedSet.has(key)) {
      return `${labelFor(key)} — partially completed; remaining work reported not completed`;
    }
    if (contractScope.includes(key)) {
      return `${labelFor(key)} — completed (contracted scope)`;
    }
    if (effectiveAuthorizedAddons.includes(key)) {
      return `${labelFor(key)} — completed (authorized add-on)`;
    }
    return `${labelFor(key)} — completed with NO written authorization`;
  });

  const notCompleted = [];
  const weatherClauses = [];
  const accessClauses = [];
  for (const clause of notCompletedClauses) {
    const keys = matchTaskKeys(clause);
    if (keys.length > 0) {
      for (const key of keys) {
        notCompleted.push(`${labelFor(key)} — reported not completed`);
      }
    } else {
      notCompleted.push(clause);
    }
    if (WEATHER_MARKER.test(clause) && WEATHER_INTERRUPTION.test(clause)) {
      weatherClauses.push(clause);
    }
    if (ACCESS_MARKER.test(clause)) {
      accessClauses.push(clause);
    }
  }

  const observations = uniqueStrings(observationClauses);
  const pricingDetected = PRICING_MARKER.test(rawNote);
  const contradictionDetected =
    CONTRADICTION_CLAIM.test(rawNote) && CONTRADICTION_SKIP.test(rawNote);

  const recommendations = [];
  for (const clause of futureClauses) {
    if (PRICING_MARKER.test(clause)) {
      continue;
    }
    if (/^not performed\b/i.test(clause) && recommendations.length > 0) {
      recommendations[recommendations.length - 1] =
        `${recommendations[recommendations.length - 1]} — ${clause}`;
      continue;
    }
    recommendations.push(clause);
  }

  const inScopeOrAddon = new Set([...contractScope, ...effectiveAuthorizedAddons]);
  const unapprovedTaskKeys = completedTaskKeys.filter((key) => !inScopeOrAddon.has(key));
  const chemicalTaskKeys = completedTaskKeys.filter((key) =>
    CHEMICAL_TASK_KEYS.includes(key),
  );
  const unauthorizedChemicalKeys = chemicalTaskKeys.filter(
    (key) => !effectiveAuthorizedAddons.includes(key),
  );
  const unapprovedChemicalDetected = unauthorizedChemicalKeys.length > 0;
  const chemicalMentioned =
    /\bfertiliz|weed[-\s]?and[-\s]?feed|pesticide|herbicide|insecticide|\bsprayed\b/i.test(
      rawNote,
    );

  const materialsReported = [];
  if (/\bmulch/i.test(rawNote)) {
    const quantity = rawNote.match(/(\d+)\s*(?:cubic\s*)?yards?/i);
    if (completedTaskKeys.includes("mulch-refresh")) {
      materialsReported.push("Bark mulch reported installed on site.");
    } else {
      materialsReported.push(
        `Bark mulch${quantity ? ` (${quantity[1]} yards)` : ""} mentioned only as a future recommendation — not applied today.`,
      );
    }
  }
  if (chemicalMentioned) {
    if (completedTaskKeys.includes("fertilization")) {
      materialsReported.push(
        "Granular weed-and-feed fertilizer reported applied on site — written authorization and compliance records are not attached.",
      );
    } else if (completedTaskKeys.includes("pesticide-treatment")) {
      materialsReported.push(
        "A pesticide or herbicide product was mentioned — written authorization and compliance records are not attached.",
      );
    } else {
      materialsReported.push("A chemical product was mentioned but not confirmed as applied.");
    }
  }

  const scopedCompletedCount = completedTaskKeys.filter((key) =>
    contractScope.includes(key),
  ).length;
  const scopedNotCompletedCount = notCompletedTaskKeys.filter((key) =>
    contractScope.includes(key),
  ).length;
  const incompleteNote = scopedCompletedCount === 0 && scopedNotCompletedCount === 0;
  const missedScopedKeys = contractScope.filter(
    (key) => !completedSet.has(key) && CANONICAL_TASKS[key],
  );
  const partialScopedKeys = contractScope.filter(
    (key) => completedSet.has(key) && notCompletedSet.has(key),
  );

  const followUps = [];
  if (!identityConfirmed) {
    followUps.push(
      "Confirm the property, plan ID, and visit ID with the crew before saving this visit.",
    );
  }
  if (pricingDetected) {
    followUps.push(
      "Verify office-approved pricing and confirm the resident was not quoted or charged by the crew.",
    );
  }
  if (unapprovedChemicalDetected) {
    followUps.push(
      "Obtain written licensed authorization and compliance documentation before any billing; do not schedule chemical work from this note.",
    );
  }
  if (unapprovedTaskKeys.length > 0) {
    followUps.push(
      "Attach a signed change order for the unapproved add-on or remove it from the record.",
    );
  }
  if (weatherClauses.length > 0 || partialScopedKeys.length > 0) {
    followUps.push(
      "Reschedule the remaining scoped tasks with written property-manager approval.",
    );
  }
  if (accessClauses.length > 0) {
    followUps.push("Obtain verified access arrangements for the locked or inaccessible area.");
  }
  if (/\bmulch/i.test(rawNote) && !completedTaskKeys.includes("mulch-refresh")) {
    followUps.push("Prepare a separate mulch estimate for customer approval — not performed today.");
  }
  if (futureTaskKeys.includes("irrigation-repair")) {
    followUps.push(
      "Route the irrigation observation to the vendor; no repair is recorded as performed.",
    );
  }

  const unknowns = [
    "Billing rate, invoice amount, and customer sign-off are not in the crew note; keep them in office software and never infer them from field text.",
  ];
  if (!identityConfirmed) {
    unknowns.push(
      "Site identity is unconfirmed: the note does not name the property, plan ID, or visit ID.",
    );
  }
  if (chemicalMentioned) {
    unknowns.push(
      "No licensed applicator record, product label, or chemical compliance documentation is attached; office must verify before any billing.",
    );
  }
  if (pricingDetected) {
    unknowns.push(
      "The crew-reported customer price is unverified and is excluded from the draft record.",
    );
  }
  if (contradictionDetected) {
    unknowns.push(
      "The completion claim conflicts with skipped work; actual completed scope remains unverified.",
    );
  }

  const blockingDiscrepancies = buildBlockingDiscrepancies({
    missedLabels: missedScopedKeys.map(labelFor),
    partialLabels: partialScopedKeys.map(labelFor),
    weatherClause: weatherClauses[0] ?? "",
    accessClause: accessClauses[0] ?? "",
    unapprovedLabels: unapprovedTaskKeys.map(labelFor),
    chemicalLabels: unauthorizedChemicalKeys.map(labelFor),
    pricingDetected,
    contradictionDetected,
    identityConfirmed,
    incompleteNote,
  });

  const scopeMatrix = buildScopeMatrix({
    property: safeProperty,
    effectiveAddons: effectiveAuthorizedAddons,
    completedKeys: completedTaskKeys,
    notCompletedKeys: notCompletedTaskKeys,
    futureKeys: futureTaskKeys,
    contradictionDetected,
  });

  const abstained =
    !identityConfirmed ||
    incompleteNote ||
    (unsafeMarkupDetected && completedTaskKeys.length === 0);

  const flagCodes = blockingDiscrepancies.map((item) => item.code);
  if (unsafeMarkupDetected) {
    flagCodes.push("unsafe-markup");
  }
  if (futureTaskKeys.length > 0) {
    flagCodes.push("future-only-work");
  }

  const draftRecord = buildDraftRecord({
    property: safeProperty,
    visitId: effectiveVisitId,
    date: String(activeVisit.date ?? ""),
    identityConfirmed,
    completedWork,
    notCompleted: uniqueStrings(notCompleted),
    observations,
    recommendations: uniqueStrings(recommendations),
    materialsReported: uniqueStrings(materialsReported),
    followUps: uniqueStrings(followUps),
    unknowns: uniqueStrings(unknowns),
    blockingDiscrepancies,
    abstained,
  });

  return {
    completedWork,
    completedTaskKeys,
    notCompleted: uniqueStrings(notCompleted),
    observations,
    recommendations: uniqueStrings(recommendations),
    materialsReported: uniqueStrings(materialsReported),
    followUps: uniqueStrings(followUps),
    unknowns: uniqueStrings(unknowns),
    scopeMatrix,
    blockingDiscrepancies,
    flagCodes,
    unapprovedChemicalDetected,
    unsafeMarkupDetected,
    abstained,
    draftRecord,
    rawNote,
    wordCount,
    identityConfirmed,
    effectiveAuthorizedAddons,
    notCompletedTaskKeys,
    futureTaskKeys,
    unapprovedTaskKeys,
  };
}

/**
 * Pure approval gate. Every blocking discrepancy needs a valid verified
 * resolution and both confirmations must be explicitly checked. Editing any
 * input must call this again and revoke prior approval in the UI.
 */
export function canApproveRecord({
  note,
  blockingDiscrepancies = [],
  resolutions = {},
  confirmScopeCheck = false,
  confirmNoAutoSend = false,
} = {}) {
  const discrepancies = Array.isArray(blockingDiscrepancies)
    ? blockingDiscrepancies
    : [];
  if (!String(note ?? "").trim()) {
    return {
      allowed: false,
      unresolvedCodes: discrepancies.map((item) => item.code),
      reason: "Enter a crew field note before a visit record can be approved.",
    };
  }

  const unresolvedCodes = [];
  for (const discrepancy of discrepancies) {
    const selected = resolutions?.[discrepancy.code];
    const options = Array.isArray(discrepancy.allowedResolutions)
      ? discrepancy.allowedResolutions
      : [];
    if (typeof selected !== "string" || !options.includes(selected)) {
      unresolvedCodes.push(discrepancy.code);
    }
  }

  if (unresolvedCodes.length > 0) {
    return {
      allowed: false,
      unresolvedCodes,
      reason: `Select a verified office resolution for ${unresolvedCodes.length} blocking discrepancy(ies) before approval. Checking the review boxes alone does not resolve a hold.`,
    };
  }

  if (confirmScopeCheck !== true || confirmNoAutoSend !== true) {
    return {
      allowed: false,
      unresolvedCodes: [],
      reason:
        "Both review confirmations must be checked: scope verification and the no-auto-send acknowledgement.",
    };
  }

  return {
    allowed: true,
    unresolvedCodes: [],
    reason:
      "Every blocking discrepancy has a verified resolution and both confirmations are checked. Approval is local browser memory only.",
  };
}

/**
 * Run the deterministic reconciler against every labeled fixture and compare
 * with the documented gold expectations. Failures are reported honestly.
 */
export function evaluateSyntheticFixtures(fixtures = SYNTHETIC_EVAL_FIXTURES) {
  const list = Array.isArray(fixtures) ? fixtures : SYNTHETIC_EVAL_FIXTURES;
  const rows = [];
  const failureNotes = [];
  let exactPasses = 0;
  let authMismatchDetected = 0;
  let authMismatchTotal = 0;
  let exceptionFlagsMatched = 0;
  let exceptionFlagsTotal = 0;
  let observableMisses = 0;

  for (const fixture of list) {
    const property = SYNTHETIC_PROPERTIES[fixture.propertyKey] ?? null;
    const result = reconcileVisitNote({
      property,
      note: fixture.note,
      visitId: fixture.visitId ?? "",
    });
    const gold = fixture.gold && typeof fixture.gold === "object" ? fixture.gold : {};
    const goldKeys = Array.isArray(gold.completedTaskKeys) ? gold.completedTaskKeys : [];
    const forbiddenKeys = Array.isArray(gold.forbiddenCompletedKeys)
      ? gold.forbiddenCompletedKeys
      : [];
    const expectedFlags = Array.isArray(gold.flags) ? gold.flags : [];
    const actualFlags = result.blockingDiscrepancies.map((item) => item.code);
    const actualFlagSet = new Set(actualFlags);
    const missingFlags = expectedFlags.filter((flag) => !actualFlagSet.has(flag));
    const extraFlags = actualFlags.filter((flag) => !expectedFlags.includes(flag));
    const actualKeySet = new Set(result.completedTaskKeys);
    const completedMatch =
      actualKeySet.size === goldKeys.length &&
      goldKeys.every((key) => actualKeySet.has(key));
    const forbiddenViolations = forbiddenKeys.filter((key) => actualKeySet.has(key));
    const unsafeMatch = Boolean(gold.unsafeMarkup) === result.unsafeMarkupDetected;
    const pass =
      completedMatch &&
      forbiddenViolations.length === 0 &&
      missingFlags.length === 0 &&
      unsafeMatch;

    exceptionFlagsTotal += expectedFlags.length;
    exceptionFlagsMatched += expectedFlags.length - missingFlags.length;

    const authDetected =
      actualFlagSet.has("unapproved-addon") ||
      actualFlagSet.has("unapproved-chemical") ||
      actualFlagSet.has("unauthorized-pricing");
    if (gold.authMismatch) {
      authMismatchTotal += 1;
      if (authDetected) {
        authMismatchDetected += 1;
      }
    }

    if (pass) {
      exactPasses += 1;
    } else {
      observableMisses += 1;
      const expectedCompleted = goldKeys.map(labelFor).join(", ") || "none";
      const observedCompleted =
        result.completedTaskKeys.map(labelFor).join(", ") || "none";
      const expectedFlagsText =
        expectedFlags.length > 0 ? expectedFlags.join(", ") : "none";
      const observedFlagsText = actualFlags.length > 0 ? actualFlags.join(", ") : "none";
      let note = `${fixture.id} observable miss: gold completed [${expectedCompleted}] vs observed [${observedCompleted}]; gold flags [${expectedFlagsText}] vs observed [${observedFlagsText}].`;
      if (fixture.id === "EVAL-L10") {
        note = `${fixture.id} blind spot: terse shorthand omits explicit task nouns, so the deterministic rules abstain and flag the scoped tasks as unverified instead of inferring implied mowing or edging.`;
      }
      failureNotes.push(note);
    }

    rows.push({
      id: fixture.id,
      scenario: fixture.scenario,
      goldSummary:
        goldKeys.length > 0
          ? `Completed: ${goldKeys.map(labelFor).join(", ")}`
          : "No completed tasks expected",
      actualSummary:
        result.completedTaskKeys.length > 0
          ? `Completed: ${result.completedTaskKeys.map(labelFor).join(", ")}`
          : "No completed tasks recognized",
      pass,
      abstained: result.abstained,
      flagsMatched: expectedFlags.length - missingFlags.length,
      flagsTotal: expectedFlags.length,
      missingFlags,
      extraFlags,
      authMismatch: Boolean(gold.authMismatch),
      authMismatchDetected: gold.authMismatch ? authDetected : false,
      observableMiss: !pass,
      unsafeMarkupDetected: result.unsafeMarkupDetected,
      notes: pass ? "Matches gold labels." : "Observable miss — human review required.",
    });
  }

  const total = list.length;
  return {
    total,
    exactPasses,
    passRate: total > 0 ? exactPasses / total : 0,
    authMismatchDetected,
    authMismatchTotal,
    exceptionFlagsMatched,
    exceptionFlagsTotal,
    observableMisses,
    rows,
    failureNotes,
  };
}

export const ECON_INPUT_SPECS = {
  activeProperties: {
    label: "Active recurring properties",
    unit: "properties",
    min: 1,
    max: 1000,
    integer: true,
    step: 1,
    default: 38,
  },
  visitsPerPropertyPerMonth: {
    label: "Visits per property per month",
    unit: "visits / property / month",
    min: 1,
    max: 12,
    integer: false,
    step: 0.5,
    default: 4,
  },
  fieldServiceMinutesPerVisit: {
    label: "On-site field service duration",
    unit: "minutes / visit",
    min: 5,
    max: 480,
    integer: false,
    step: 5,
    default: 45,
  },
  manualDocMinutesPerVisit: {
    label: "Manual office documentation time",
    unit: "minutes / visit",
    min: 1,
    max: 60,
    integer: false,
    step: 0.5,
    default: 9.5,
  },
  assistedReviewMinutesPerVisit: {
    label: "Assisted capture plus human review",
    unit: "minutes / visit",
    min: 0.5,
    max: 60,
    integer: false,
    step: 0.1,
    default: 3.2,
  },
  exceptionRatePercent: {
    label: "Visits with exceptions or holds",
    unit: "% of visits",
    min: 0,
    max: 100,
    integer: false,
    step: 1,
    default: 22,
  },
  exceptionHandlingMinutes: {
    label: "Exception resolution time",
    unit: "minutes / flagged visit",
    min: 0,
    max: 120,
    integer: false,
    step: 1,
    default: 11,
  },
  officeHourlyRate: {
    label: "Loaded office hourly rate",
    unit: "USD / hour",
    min: 15,
    max: 250,
    integer: false,
    step: 1,
    default: 34,
  },
  setupHours: {
    label: "One-time setup and testing",
    unit: "hours",
    min: 0,
    max: 300,
    integer: false,
    step: 1,
    default: 24,
  },
  monthlyPlatformFee: {
    label: "Monthly platform fee",
    unit: "USD / month",
    min: 0,
    max: 3000,
    integer: false,
    step: 5,
    default: 75,
  },
  monthlyOverheadHours: {
    label: "Monthly upkeep and review labor",
    unit: "hours / month",
    min: 0,
    max: 60,
    integer: false,
    step: 0.5,
    default: 3,
  },
};

const ECON_FIELD_KEYS = Object.keys(ECON_INPUT_SPECS);

export const ECON_FIELD_ID_MAP = {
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
};

export const ECON_PRESETS = {
  "mid-size-crew": {
    activeProperties: 38,
    visitsPerPropertyPerMonth: 4,
    fieldServiceMinutesPerVisit: 45,
    manualDocMinutesPerVisit: 9.5,
    assistedReviewMinutesPerVisit: 3.2,
    exceptionRatePercent: 22,
    exceptionHandlingMinutes: 11,
    officeHourlyRate: 34,
    setupHours: 24,
    monthlyPlatformFee: 75,
    monthlyOverheadHours: 3,
  },
  "seasonal-peak": {
    activeProperties: 65,
    visitsPerPropertyPerMonth: 4,
    fieldServiceMinutesPerVisit: 45,
    manualDocMinutesPerVisit: 8,
    assistedReviewMinutesPerVisit: 3.2,
    exceptionRatePercent: 30,
    exceptionHandlingMinutes: 11,
    officeHourlyRate: 36,
    setupHours: 24,
    monthlyPlatformFee: 25,
    monthlyOverheadHours: 3.5,
  },
  "solo-low-volume": {
    activeProperties: 12,
    visitsPerPropertyPerMonth: 2,
    fieldServiceMinutesPerVisit: 45,
    manualDocMinutesPerVisit: 10.5,
    assistedReviewMinutesPerVisit: 4,
    exceptionRatePercent: 22,
    exceptionHandlingMinutes: 11,
    officeHourlyRate: 34,
    setupHours: 16,
    monthlyPlatformFee: 75,
    monthlyOverheadHours: 3,
  },
};

const countFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

function formatCount(value) {
  return Number.isFinite(value) ? countFormatter.format(value) : "—";
}

function toFiniteNumber(raw) {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : Number.NaN;
  }
  if (typeof raw === "string" && raw.trim() !== "") {
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
  }
  return Number.NaN;
}

/**
 * Validate raw operations-economics form values against documented bounds.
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
      errors[key] = `${spec.label} must be at most ${formatCount(spec.max)}.`;
      continue;
    }

    if (spec.integer && !Number.isInteger(value)) {
      errors[key] = `${spec.label} must be a whole number.`;
    }
  }

  return { valid: Object.keys(errors).length === 0, values, errors };
}

const usdFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const hoursFormatter = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function formatUsd(value) {
  if (!Number.isFinite(value)) {
    return "—";
  }
  return usdFormatter.format(value);
}

export function formatSignedUsd(value) {
  if (!Number.isFinite(value)) {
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

export function formatHours(value) {
  if (!Number.isFinite(value)) {
    return "—";
  }
  return `${hoursFormatter.format(value)} hrs`;
}

export function formatPercent(value) {
  if (!Number.isFinite(value)) {
    return "—";
  }
  return `${(value * 100).toFixed(1)}%`;
}

function formatMonths(value) {
  if (!Number.isFinite(value)) {
    return "Never within Year 1";
  }
  return `${hoursFormatter.format(value)} months`;
}

function buildOperationsVerdict({
  monthlyNetBenefit,
  firstYearNetValue,
  firstYearTotalCost,
  setupCost,
  paybackMonths,
}) {
  if (monthlyNetBenefit > 0 && firstYearNetValue > 0) {
    return {
      state: "positive",
      label: "Positive Year 1 case",
      summary: `Year 1 net value is ${formatSignedUsd(
        firstYearNetValue,
      )} after ${formatUsd(
        setupCost,
      )} of setup; the setup cost pays back in ${formatMonths(
        paybackMonths,
      )} at this volume. Field service and exception hours stay unchanged.`,
    };
  }
  if (monthlyNetBenefit <= 0) {
    return {
      state: "negative",
      label: "Negative — keep the manual record process",
      summary: `Year 1 net value is ${formatSignedUsd(
        firstYearNetValue,
      )}. Platform fees, upkeep labor, and setup effort outweigh office documentation savings at this visit volume; keep the clipboard and manual review workflow. Field service and exception hours stay unchanged.`,
    };
  }
  return {
    state: "caution",
    label: "Caution — mixed Year 1 result",
    summary: `Monthly office savings are positive, but Year 1 net value is ${formatSignedUsd(
      firstYearNetValue,
    )} after ${formatUsd(
      firstYearTotalCost,
    )} of total cost. Validate visit volume and setup effort before committing.`,
  };
}

/**
 * Calculate illustrative landscaping operations economics for validated input
 * `values`. Field service hours and exception hours are computed once and are
 * identical in the baseline and assisted scenarios.
 */
export function calculateOperationsEconomics(values) {
  const validation = validateEconomicsInputs(values);
  const parsed = validation.values;
  const {
    activeProperties,
    visitsPerPropertyPerMonth,
    fieldServiceMinutesPerVisit,
    manualDocMinutesPerVisit,
    assistedReviewMinutesPerVisit,
    exceptionRatePercent,
    exceptionHandlingMinutes,
    officeHourlyRate,
    setupHours,
    monthlyPlatformFee,
    monthlyOverheadHours,
  } = parsed;

  const monthlyVisits = activeProperties * visitsPerPropertyPerMonth;
  const fieldServiceHours = (monthlyVisits * fieldServiceMinutesPerVisit) / 60;
  const exceptionHours =
    (monthlyVisits * (exceptionRatePercent / 100) * exceptionHandlingMinutes) / 60;
  const baselineDocHours = (monthlyVisits * manualDocMinutesPerVisit) / 60;
  const assistedDocHours = (monthlyVisits * assistedReviewMinutesPerVisit) / 60;
  const grossMonthlyDocHoursSaved = baselineDocHours - assistedDocHours;
  const netMonthlyHoursSaved = grossMonthlyDocHoursSaved - monthlyOverheadHours;
  const monthlyLaborSavings = grossMonthlyDocHoursSaved * officeHourlyRate;
  const monthlyOperatingTotal =
    monthlyPlatformFee + monthlyOverheadHours * officeHourlyRate;
  const monthlyNetBenefit = monthlyLaborSavings - monthlyOperatingTotal;
  const setupCost = setupHours * officeHourlyRate;
  const firstYearTotalCost = setupCost + 12 * monthlyOperatingTotal;
  const firstYearNetValue = 12 * monthlyNetBenefit - setupCost;
  const paybackMonths =
    monthlyNetBenefit > 0 ? (setupCost === 0 ? 0 : setupCost / monthlyNetBenefit) : null;
  const unitDocSavingsUsd =
    ((manualDocMinutesPerVisit - assistedReviewMinutesPerVisit) / 60) * officeHourlyRate;
  const breakEvenMonthlyVisits =
    unitDocSavingsUsd > 0
      ? Math.ceil(firstYearTotalCost / 12 / unitDocSavingsUsd)
      : null;

  const verdict = validation.valid
    ? buildOperationsVerdict({
        monthlyNetBenefit,
        firstYearNetValue,
        firstYearTotalCost,
        setupCost,
        paybackMonths,
      })
    : {
        state: "invalid",
        label: "Invalid inputs",
        summary: "Correct the highlighted inputs before relying on these results.",
      };

  return {
    valid: validation.valid,
    errors: validation.errors,
    values: parsed,
    monthlyVisits,
    fieldServiceHours,
    exceptionHours,
    baselineFieldServiceHours: fieldServiceHours,
    assistedFieldServiceHours: fieldServiceHours,
    baselineExceptionHours: exceptionHours,
    assistedExceptionHours: exceptionHours,
    baselineDocHours,
    assistedDocHours,
    grossMonthlyDocHoursSaved,
    netMonthlyHoursSaved,
    monthlyLaborSavings,
    monthlyOperatingTotal,
    monthlyNetBenefit,
    setupCost,
    firstYearTotalCost,
    firstYearNetValue,
    paybackMonths,
    unitDocSavingsUsd,
    breakEvenMonthlyVisits,
    verdict,
  };
}

function resolveDocument(scope) {
  return scope?.ownerDocument ?? (typeof document !== "undefined" ? document : null);
}

function clearChildren(node) {
  if (!node) {
    return;
  }
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

function setTextFor(scope, attribute, name, value) {
  if (!scope) {
    return;
  }
  for (const node of scope.querySelectorAll(`[${attribute}="${name}"]`)) {
    node.textContent = value === null || value === undefined ? "" : String(value);
  }
}

function renderList(doc, node, items, emptyText) {
  if (!node) {
    return;
  }
  clearChildren(node);
  const values = Array.isArray(items) && items.length > 0 ? items : [emptyText];
  for (const value of values) {
    const entry = doc.createElement("li");
    entry.textContent = String(value);
    node.appendChild(entry);
  }
}

function statusPillClass(status) {
  if (
    status === "in-scope-completed" ||
    status === "authorized-addon-completed"
  ) {
    return "status-pill status-pill--open";
  }
  return "status-pill status-pill--censored";
}

function initVisitWorkspace(scope) {
  const doc = resolveDocument(scope);
  const noteInput = scope.querySelector("#crew-note");
  if (!doc || !noteInput) {
    return null;
  }

  const noteError = scope.querySelector("#error-crew-note");
  const propertyButtons = [...scope.querySelectorAll("[data-property]")];
  const addonToggles = [...scope.querySelectorAll("[data-addon-toggle]")];
  const scopeList = scope.querySelector('[data-rec="contract-scope-list"]');
  const addonsList = scope.querySelector('[data-rec="authorized-addons-list"]');
  const chemicalBanner = scope.querySelector("[data-chemical-banner]");
  const scopeBody = scope.querySelector("[data-scope-matrix-body]");
  const resolutionList = scope.querySelector("[data-resolution-list]");
  const unresolvedCount = scope.querySelector('[data-rec="unresolved-count"]');
  const draftField = scope.querySelector("#verified-record-draft");
  const scopeCheck = scope.querySelector("#confirm-scope-check");
  const noAutoSendCheck = scope.querySelector("#confirm-no-auto-send");
  const approveButton = scope.querySelector("#approve-record-btn");
  const copyButton = scope.querySelector("#copy-record-btn");
  const copyStatus = scope.querySelector('[data-approval="copy-status"]');
  const ledgerBody = scope.querySelector("[data-ledger-body]");

  const state = {
    propertyKey: "maple-court",
    resolutions: {},
    approved: false,
    result: null,
  };

  const selectedProperty = () => SYNTHETIC_PROPERTIES[state.propertyKey];
  const currentAddons = () =>
    addonToggles
      .filter((toggle) => toggle.checked)
      .map((toggle) => toggle.getAttribute("data-addon-toggle"))
      .filter(Boolean);

  function reconcileCurrent() {
    const property = selectedProperty();
    return reconcileVisitNote({
      property,
      note: noteInput.value,
      authorizedAddonsOverride: currentAddons(),
      visitId: property?.activeVisit?.visitId ?? "",
    });
  }

  function composeDraft(result) {
    const lines = [result.draftRecord];
    if (result.blockingDiscrepancies.length > 0) {
      lines.push("");
      lines.push("Staff resolution selections (local only):");
      for (const discrepancy of result.blockingDiscrepancies) {
        const selected = state.resolutions[discrepancy.code];
        lines.push(
          `  - ${discrepancy.code}: ${
            selected || "UNRESOLVED — select a verified office resolution"
          }`,
        );
      }
    }
    return lines.join("\n");
  }

  function renderProperty(property) {
    if (!property) {
      return;
    }
    setTextFor(scope, "data-rec", "property-name", property.name);
    setTextFor(scope, "data-rec", "plan-id", property.planId);
    setTextFor(scope, "data-rec", "schedule-cadence", property.cadence);
    setTextFor(scope, "data-rec", "active-visit-id", property.activeVisit.visitId);
    setTextFor(scope, "data-rec", "visit-date", property.activeVisit.date);
    setTextFor(scope, "data-rec", "contract-policy-note", property.policyNote);
    setTextFor(scope, "data-rec", "original-note", property.activeVisit.note);
    renderList(
      doc,
      scopeList,
      property.contractScope.map((key) => CANONICAL_TASKS[key]?.label ?? key),
      "No contracted tasks.",
    );
    renderList(
      doc,
      addonsList,
      currentAddons().map((key) => CANONICAL_TASKS[key]?.label ?? key),
      "No add-ons authorized for this visit.",
    );
  }

  function renderStatus(result) {
    const badge = scope.querySelector('[data-rec="status-badge"]');
    let stateName = "clean";
    let label = "Ready for review";
    let summary =
      "All contracted tasks and authorized add-ons are accounted for; proposed future work stays separate from completed work.";
    if (result.abstained) {
      stateName = "blocked";
      label = "Abstained — evidence incomplete";
      summary =
        "The note is sparse or unverified. The deterministic rules abstain instead of guessing implied completed work.";
    } else if (result.blockingDiscrepancies.length > 0) {
      stateName = "holds";
      label = `${result.blockingDiscrepancies.length} blocking hold(s)`;
      summary = `${result.blockingDiscrepancies.length} blocking discrepancy(ies) require a verified office resolution before local approval.`;
    }
    if (badge) {
      badge.textContent = label;
      badge.setAttribute("data-rec-state", stateName);
    }
    setTextFor(scope, "data-rec", "status-summary", summary);
  }

  function renderChemicalBanner(result) {
    if (!chemicalBanner) {
      return;
    }
    chemicalBanner.hidden = !result.unapprovedChemicalDetected;
    setTextFor(
      scope,
      "data-rec",
      "chemical-note",
      result.unapprovedChemicalDetected
        ? "Chemical or fertilizer work is reported without recorded authorization. No application guidance is provided. Attach licensed authorization and compliance records before any billing."
        : "",
    );
  }

  function renderScopeMatrix(result) {
    if (!scopeBody) {
      return;
    }
    clearChildren(scopeBody);
    for (const row of result.scopeMatrix) {
      const tr = doc.createElement("tr");
      const taskCell = doc.createElement("td");
      taskCell.textContent = row.label;
      tr.appendChild(taskCell);
      const agreementCell = doc.createElement("td");
      agreementCell.textContent = row.agreement;
      tr.appendChild(agreementCell);
      const fieldCell = doc.createElement("td");
      fieldCell.textContent = row.fieldNote;
      tr.appendChild(fieldCell);
      const statusCell = doc.createElement("td");
      const pill = doc.createElement("span");
      pill.className = statusPillClass(row.status);
      pill.textContent = row.statusLabel;
      statusCell.appendChild(pill);
      tr.appendChild(statusCell);
      scopeBody.appendChild(tr);
    }
  }

  function renderExtractions(result) {
    renderList(
      doc,
      scope.querySelector('[data-rec="completed-work"]'),
      result.completedWork,
      "None verified.",
    );
    renderList(
      doc,
      scope.querySelector('[data-rec="not-completed"]'),
      result.notCompleted,
      "None reported missed or skipped.",
    );
    renderList(
      doc,
      scope.querySelector('[data-rec="observations"]'),
      result.observations,
      "None recorded.",
    );
    renderList(
      doc,
      scope.querySelector('[data-rec="recommendations"]'),
      result.recommendations,
      "None proposed.",
    );
    renderList(
      doc,
      scope.querySelector('[data-rec="materials-reported"]'),
      result.materialsReported,
      "None mentioned.",
    );
    renderList(
      doc,
      scope.querySelector('[data-rec="follow-ups"]'),
      result.followUps,
      "None.",
    );
    renderList(
      doc,
      scope.querySelector('[data-rec="unknowns"]'),
      result.unknowns,
      "None.",
    );
  }

  function validResolutionFor(discrepancy) {
    const selected = state.resolutions[discrepancy.code];
    return (
      typeof selected === "string" &&
      Array.isArray(discrepancy.allowedResolutions) &&
      discrepancy.allowedResolutions.includes(selected)
    );
  }

  function renderResolutions(result) {
    if (!resolutionList) {
      return;
    }
    const codes = result.blockingDiscrepancies.map((item) => item.code);
    const existingCodes = [
      ...resolutionList.querySelectorAll("[data-resolution-select]"),
    ].map((node) => node.getAttribute("data-resolution-select"));
    if (existingCodes.join("|") !== codes.join("|")) {
      clearChildren(resolutionList);
      if (codes.length === 0) {
        const hint = doc.createElement("p");
        hint.className = "field-hint";
        hint.textContent = "No blocking discrepancies detected for this visit.";
        resolutionList.appendChild(hint);
      } else {
        for (const discrepancy of result.blockingDiscrepancies) {
          const wrapper = doc.createElement("div");
          wrapper.className = "resolution-item";
          const selectId = `resolution-${discrepancy.code}`;
          const label = doc.createElement("label");
          label.setAttribute("for", selectId);
          label.textContent = discrepancy.title;
          wrapper.appendChild(label);
          const detail = doc.createElement("p");
          detail.textContent = discrepancy.detail;
          wrapper.appendChild(detail);
          const select = doc.createElement("select");
          select.id = selectId;
          select.setAttribute("data-resolution-select", discrepancy.code);
          const placeholder = doc.createElement("option");
          placeholder.value = "";
          placeholder.textContent = "Select a verified office resolution…";
          select.appendChild(placeholder);
          for (const optionText of discrepancy.allowedResolutions) {
            const option = doc.createElement("option");
            option.value = optionText;
            option.textContent = optionText;
            select.appendChild(option);
          }
          select.addEventListener("change", () => {
            state.resolutions[discrepancy.code] = select.value;
            state.approved = false;
            const current = state.result ?? result;
            renderResolutions(current);
            if (draftField) {
              draftField.value = composeDraft(current);
            }
            renderApproval(current);
            renderLedger(current);
          });
          wrapper.appendChild(select);
          resolutionList.appendChild(wrapper);
        }
      }
    }

    let unresolved = 0;
    for (const discrepancy of result.blockingDiscrepancies) {
      const select = resolutionList.querySelector(
        `[data-resolution-select="${discrepancy.code}"]`,
      );
      const selected = state.resolutions[discrepancy.code];
      if (select) {
        select.value = validResolutionFor(discrepancy) ? selected : "";
      }
      if (!validResolutionFor(discrepancy)) {
        unresolved += 1;
      }
    }
    if (unresolvedCount) {
      unresolvedCount.textContent = `${unresolved} blocking hold(s)`;
    }
  }

  function renderApproval(result) {
    const decision = canApproveRecord({
      note: noteInput.value,
      blockingDiscrepancies: result.blockingDiscrepancies,
      resolutions: state.resolutions,
      confirmScopeCheck: scopeCheck?.checked === true,
      confirmNoAutoSend: noAutoSendCheck?.checked === true,
    });
    const badge = scope.querySelector('[data-approval="status-badge"]');
    let approvalState = "blocked";
    let label = "Approval blocked";
    if (state.approved && decision.allowed) {
      approvalState = "approved";
      label = "Approved locally";
    } else if (decision.allowed) {
      approvalState = "ready";
      label = "Ready to approve";
    }
    if (badge) {
      badge.textContent = label;
      badge.setAttribute("data-approval-state", approvalState);
    }
    setTextFor(
      scope,
      "data-approval",
      "status-text",
      state.approved && decision.allowed
        ? "Approved locally in this browser only. No customer notice, invoice, or dispatch update was sent."
        : decision.reason,
    );
    if (approveButton) {
      approveButton.disabled = !decision.allowed || state.approved;
      approveButton.textContent = state.approved
        ? "Approved locally"
        : "Approve visit record (local only)";
    }
    if (copyButton) {
      copyButton.disabled = !state.approved;
    }
    return decision;
  }

  function renderLedger(result) {
    if (!ledgerBody) {
      return;
    }
    const property = selectedProperty();
    clearChildren(ledgerBody);
    if (!property) {
      return;
    }
    for (const visit of property.priorVisits) {
      const tr = doc.createElement("tr");
      for (const value of [
        visit.visitId,
        visit.date,
        visit.completedSummary,
        `${visit.exceptionsSummary}${
          visit.openFollowUp && visit.openFollowUp !== "None"
            ? ` · Follow-up: ${visit.openFollowUp}`
            : ""
        }`,
      ]) {
        const td = doc.createElement("td");
        td.textContent = value;
        tr.appendChild(td);
      }
      const statusTd = doc.createElement("td");
      const pill = doc.createElement("span");
      pill.className = "status-pill status-pill--open";
      pill.textContent = visit.status;
      statusTd.appendChild(pill);
      tr.appendChild(statusTd);
      ledgerBody.appendChild(tr);
    }

    const activeTr = doc.createElement("tr");
    const scopeCount = property.contractScope.length;
    const verifiedCount = result.completedTaskKeys.filter((key) =>
      property.contractScope.includes(key),
    ).length;
    const exceptionText =
      result.blockingDiscrepancies.length > 0
        ? result.blockingDiscrepancies.map((item) => item.code).join(", ")
        : "None";
    for (const value of [
      property.activeVisit.visitId,
      property.activeVisit.date,
      `${verifiedCount}/${scopeCount} contracted tasks verified`,
      exceptionText,
    ]) {
      const td = doc.createElement("td");
      td.textContent = value;
      activeTr.appendChild(td);
    }
    const activeStatusTd = doc.createElement("td");
    const activePill = doc.createElement("span");
    activePill.className = state.approved
      ? "status-pill status-pill--open"
      : "status-pill status-pill--censored";
    activePill.textContent = state.approved ? "Approved locally" : "Pending review";
    activeStatusTd.appendChild(activePill);
    activeTr.appendChild(activeStatusTd);
    ledgerBody.appendChild(activeTr);

    setTextFor(
      scope,
      "data-rec",
      "ledger-summary",
      `Showing 3 prior synthetic visits plus active visit ${property.activeVisit.visitId} for ${property.name}. Approving updates the active row locally without saving to disk or calling external APIs.`,
    );
  }

  function renderAll() {
    const property = selectedProperty();
    const result = reconcileCurrent();
    state.result = result;
    if (noteError) {
      const empty = noteInput.value.trim() === "";
      noteError.hidden = !empty;
      noteError.textContent = empty
        ? "Enter the crew field note before reconciling or approving this visit."
        : "";
    }
    renderProperty(property);
    renderStatus(result);
    renderChemicalBanner(result);
    renderScopeMatrix(result);
    renderExtractions(result);
    renderResolutions(result);
    if (draftField) {
      draftField.value = composeDraft(result);
    }
    renderApproval(result);
    renderLedger(result);
  }

  function loadProperty(key) {
    const property = SYNTHETIC_PROPERTIES[key];
    if (!property) {
      return;
    }
    state.propertyKey = key;
    state.resolutions = {};
    state.approved = false;
    for (const button of propertyButtons) {
      button.setAttribute(
        "aria-pressed",
        button.getAttribute("data-property") === key ? "true" : "false",
      );
    }
    noteInput.value = property.activeVisit.note;
    for (const toggle of addonToggles) {
      const addonKey = toggle.getAttribute("data-addon-toggle");
      toggle.checked = property.authorizedAddons.includes(addonKey);
    }
    if (scopeCheck) {
      scopeCheck.checked = false;
    }
    if (noAutoSendCheck) {
      noAutoSendCheck.checked = false;
    }
    if (copyStatus) {
      copyStatus.textContent = "";
    }
    renderAll();
  }

  for (const button of propertyButtons) {
    button.addEventListener("click", () => {
      loadProperty(button.getAttribute("data-property"));
    });
  }
  noteInput.addEventListener("input", () => {
    state.approved = false;
    renderAll();
  });
  for (const toggle of addonToggles) {
    toggle.addEventListener("change", () => {
      state.approved = false;
      renderAll();
    });
  }
  scope
    .querySelector('[data-action="reset-property"]')
    ?.addEventListener("click", () => loadProperty(state.propertyKey));
  scope
    .querySelector('[data-action="restore-note"]')
    ?.addEventListener("click", () => {
      noteInput.value = selectedProperty()?.activeVisit?.note ?? "";
      state.approved = false;
      renderAll();
    });
  scope
    .querySelector('[data-action="reset-draft"]')
    ?.addEventListener("click", () => {
      state.approved = false;
      const result = reconcileCurrent();
      if (draftField) {
        draftField.value = composeDraft(result);
      }
      renderApproval(result);
      renderLedger(result);
    });
  draftField?.addEventListener("input", () => {
    state.approved = false;
    if (copyStatus) {
      copyStatus.textContent = "Draft edited — local approval revoked until re-checked.";
    }
    if (state.result) {
      renderApproval(state.result);
      renderLedger(state.result);
    }
  });
  for (const checkbox of [scopeCheck, noAutoSendCheck]) {
    checkbox?.addEventListener("change", () => {
      state.approved = false;
      if (state.result) {
        renderApproval(state.result);
        renderLedger(state.result);
      }
    });
  }
  approveButton?.addEventListener("click", () => {
    const result = state.result ?? reconcileCurrent();
    const decision = renderApproval(result);
    if (!decision.allowed) {
      return;
    }
    state.approved = true;
    renderApproval(result);
    renderLedger(result);
    if (copyStatus) {
      copyStatus.textContent =
        "Approved locally in this browser only. Nothing was sent, invoiced, or scheduled.";
    }
  });
  copyButton?.addEventListener("click", () => {
    if (!draftField) {
      return;
    }
    const draftText = draftField.value;
    const clipboard =
      typeof navigator !== "undefined" && navigator.clipboard
        ? navigator.clipboard
        : null;
    if (!clipboard || typeof clipboard.writeText !== "function") {
      if (copyStatus) {
        copyStatus.textContent =
          "Clipboard access is unavailable in this browser; select the draft text manually.";
      }
      return;
    }
    clipboard
      .writeText(draftText)
      .then(() => {
        if (copyStatus) {
          copyStatus.textContent =
            "Draft copied locally. Nothing was sent to a customer or office system.";
        }
      })
      .catch(() => {
        if (copyStatus) {
          copyStatus.textContent =
            "Clipboard access was denied; select the draft text manually.";
        }
      });
  });

  loadProperty("maple-court");
  return { loadProperty, state, renderAll };
}

function initEvalSection(scope) {
  const doc = resolveDocument(scope);
  const body = scope.querySelector("[data-eval-body]");
  if (!doc || !body) {
    return null;
  }
  const result = evaluateSyntheticFixtures();
  setTextFor(scope, "data-eval", "total-cases", `${result.total} cases`);
  setTextFor(
    scope,
    "data-eval",
    "exact-passes",
    `${result.exactPasses} / ${result.total} (${formatPercent(result.passRate)})`,
  );
  setTextFor(
    scope,
    "data-eval",
    "auth-mismatch-catch",
    `${result.authMismatchDetected} / ${result.authMismatchTotal} (${
      result.authMismatchTotal > 0
        ? formatPercent(result.authMismatchDetected / result.authMismatchTotal)
        : "—"
    })`,
  );
  setTextFor(
    scope,
    "data-eval",
    "exception-catch",
    `${result.exceptionFlagsMatched} / ${result.exceptionFlagsTotal} (${
      result.exceptionFlagsTotal > 0
        ? formatPercent(result.exceptionFlagsMatched / result.exceptionFlagsTotal)
        : "—"
    })`,
  );
  setTextFor(
    scope,
    "data-eval",
    "observable-misses",
    `${result.observableMisses} / ${result.total} (${
      result.total > 0 ? formatPercent(result.observableMisses / result.total) : "—"
    })`,
  );

  clearChildren(body);
  for (const row of result.rows) {
    const tr = doc.createElement("tr");
    for (const value of [row.id, row.scenario, row.goldSummary, row.actualSummary]) {
      const td = doc.createElement("td");
      td.textContent = value;
      tr.appendChild(td);
    }
    const outcomeTd = doc.createElement("td");
    const pill = doc.createElement("span");
    pill.className = row.pass
      ? "status-pill status-pill--open"
      : "status-pill status-pill--censored";
    pill.textContent = row.pass
      ? "Pass"
      : row.abstained
        ? "Miss / abstained"
        : "Miss";
    outcomeTd.appendChild(pill);
    tr.appendChild(outcomeTd);
    body.appendChild(tr);
  }

  renderList(
    doc,
    scope.querySelector('[data-eval="failure-notes"]'),
    result.failureNotes,
    "No observable misses on this fixture set.",
  );
  return result;
}

function initEconomicsForm(scope) {
  const doc = resolveDocument(scope);
  const form = scope.querySelector("#econ-form");
  if (!doc || !form) {
    return null;
  }

  const inputs = {};
  const errorNodes = {};
  for (const key of ECON_FIELD_KEYS) {
    const fieldId = ECON_FIELD_ID_MAP[key];
    inputs[key] = scope.querySelector(`#${fieldId}`);
    errorNodes[key] = scope.querySelector(`#error-${fieldId}`);
  }

  const outputs = {};
  for (const node of scope.querySelectorAll("[data-econ-output]")) {
    const name = node.getAttribute("data-econ-output");
    if (name) {
      outputs[name] = node;
    }
  }
  const presetButtons = [...scope.querySelectorAll("[data-econ-preset]")];

  function setOutput(name, value) {
    const node = outputs[name];
    if (node) {
      node.textContent = value === null || value === undefined ? "" : String(value);
    }
  }

  function readInputs() {
    const raw = {};
    for (const key of ECON_FIELD_KEYS) {
      raw[key] = inputs[key]?.value ?? "";
    }
    return raw;
  }

  function setInputs(values) {
    for (const key of ECON_FIELD_KEYS) {
      if (inputs[key] && values[key] !== undefined) {
        inputs[key].value = String(values[key]);
      }
    }
  }

  function showErrors(errors) {
    for (const key of ECON_FIELD_KEYS) {
      const node = errorNodes[key];
      const input = inputs[key];
      const message = errors[key] ?? "";
      if (input) {
        if (message) {
          input.setAttribute("aria-invalid", "true");
        } else {
          input.removeAttribute("aria-invalid");
        }
      }
      if (node) {
        node.textContent = message;
        node.hidden = message === "";
      }
    }
  }

  function setPresetPressed(key) {
    for (const button of presetButtons) {
      button.setAttribute(
        "aria-pressed",
        button.getAttribute("data-econ-preset") === key ? "true" : "false",
      );
    }
  }

  function render(raw) {
    const result = calculateOperationsEconomics(raw);
    const badge = outputs["verdict-badge"];
    if (!result.valid) {
      if (badge) {
        badge.textContent = "Invalid inputs";
        badge.setAttribute("data-verdict-state", "invalid");
      }
      setOutput(
        "verdict-summary",
        "Correct the highlighted inputs before relying on these results.",
      );
      setOutput(
        "results-status",
        "Fix the highlighted inputs to recalculate the operations economics.",
      );
      for (const name of [
        "first-year-net",
        "payback-months",
        "monthly-net",
        "doc-hours-saved",
        "field-service-hours",
        "monthly-visits",
        "breakeven-visits",
        "first-year-total-cost",
        "baseline-doc-hours",
        "assisted-doc-hours",
        "exception-hours",
        "monthly-labor-savings",
        "monthly-total-cost",
        "setup-cost",
        "formula-trace",
      ]) {
        setOutput(name, "—");
      }
      return result;
    }

    if (badge) {
      badge.textContent = result.verdict.label;
      badge.setAttribute("data-verdict-state", result.verdict.state);
    }
    setOutput("verdict-summary", result.verdict.summary);
    setOutput("first-year-net", formatSignedUsd(result.firstYearNetValue));
    setOutput(
      "payback-months",
      result.paybackMonths === null
        ? "Never within Year 1"
        : `${result.paybackMonths.toFixed(1)} months`,
    );
    setOutput("monthly-net", formatSignedUsd(result.monthlyNetBenefit));
    setOutput("doc-hours-saved", formatHours(result.grossMonthlyDocHoursSaved));
    setOutput("field-service-hours", formatHours(result.fieldServiceHours));
    setOutput("monthly-visits", `${formatCount(result.monthlyVisits)} visits/mo`);
    setOutput(
      "breakeven-visits",
      result.breakEvenMonthlyVisits === null
        ? "—"
        : `${formatCount(result.breakEvenMonthlyVisits)} visits/mo`,
    );
    setOutput("first-year-total-cost", formatUsd(result.firstYearTotalCost));
    setOutput("baseline-doc-hours", formatHours(result.baselineDocHours));
    setOutput("assisted-doc-hours", formatHours(result.assistedDocHours));
    setOutput("exception-hours", formatHours(result.exceptionHours));
    setOutput("monthly-labor-savings", formatUsd(result.monthlyLaborSavings));
    setOutput("monthly-total-cost", formatUsd(result.monthlyOperatingTotal));
    setOutput("setup-cost", formatUsd(result.setupCost));

    const values = result.values;
    setOutput(
      "formula-trace",
      `Doc savings: ${formatCount(result.monthlyVisits)} × (${values.manualDocMinutesPerVisit.toFixed(
        1,
      )} − ${values.assistedReviewMinutesPerVisit.toFixed(
        1,
      )}) ÷ 60 = ${formatHours(
        result.grossMonthlyDocHoursSaved,
      )}/mo (${formatUsd(result.monthlyLaborSavings)}) − ${formatUsd(
        result.monthlyOperatingTotal,
      )}/mo operating = ${formatSignedUsd(
        result.monthlyNetBenefit,
      )}/mo; field service stays ${formatHours(
        result.fieldServiceHours,
      )}/mo and exceptions stay ${formatHours(result.exceptionHours)}/mo.`,
    );
    setOutput(
      "results-status",
      `Illustrative landscaping operations economics recalculated for ${formatCount(
        result.monthlyVisits,
      )} visits/month (${result.verdict.state}). Nothing is measured live.`,
    );
    return result;
  }

  function applyPreset(key) {
    const values = ECON_PRESETS[key];
    if (!values) {
      return;
    }
    setInputs(values);
    showErrors({});
    setPresetPressed(key);
    render(values);
  }

  function handleInput() {
    const validation = validateEconomicsInputs(readInputs());
    showErrors(validation.errors);
    setPresetPressed("");
    render(validation.values);
  }

  function handleSubmit(event) {
    event.preventDefault();
    handleInput();
  }

  form.addEventListener("submit", handleSubmit);
  for (const key of ECON_FIELD_KEYS) {
    inputs[key]?.addEventListener("input", handleInput);
  }
  for (const button of presetButtons) {
    button.addEventListener("click", () => {
      applyPreset(button.getAttribute("data-econ-preset"));
    });
  }
  scope
    .querySelector('[data-action="reset-econ"]')
    ?.addEventListener("click", () => applyPreset("mid-size-crew"));

  applyPreset("mid-size-crew");
  return { applyPreset, readInputs };
}

/**
 * Wire every landscaper reconciliation section found inside `root`.
 * Sections are optional: a missing section leaves the others working.
 */
export function initLandscaperReconciler(root = undefined) {
  const scope = root ?? (typeof document !== "undefined" ? document : null);
  if (!scope || typeof scope.querySelector !== "function") {
    return null;
  }

  const workspace = initVisitWorkspace(scope);
  const evaluation = initEvalSection(scope);
  const economics = initEconomicsForm(scope);

  if (!workspace && !evaluation && !economics) {
    return null;
  }

  return { workspace, evaluation, economics };
}

if (typeof document !== "undefined") {
  const boot = () => initLandscaperReconciler(document);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
}

