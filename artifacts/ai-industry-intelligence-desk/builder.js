/**
 * Build Your Own AI Industry Intelligence Desk — prompt builder.
 *
 * Deterministic, browser-local prompt assembly for a small-business industry
 * research brief. Inputs are normalized and validated in memory; the generated
 * prompt is plain text so it works with any AI assistant. This module performs
 * no network requests, stores nothing, and never publishes or sends anything.
 * Design notes and limitations live in ./methodology.md.
 */

export const EXAMPLE_INPUTS = {
  businessDescription:
    "Copper Kettle Bakery is a neighborhood bakery and café with two locations. We sell breads, pastries, breakfast sandwiches, and coffee to local residents, downtown office workers, and weekend visitors.",
  industry: "Independent bakery and café",
  market: "South Bend, Indiana, with a 40-mile radius",
  competitors:
    "Two downtown cafés, grocery in-store bakeries, and regional pastry wholesalers",
  topics:
    "Local food and restaurant regulations, flour and dairy wholesale prices, Indiana minimum wage changes, downtown event calendars, and small-business AI tools",
  priorities: ["regulation", "competitors", "costs", "demand"],
  priorityNotes:
    "Flag anything that changes weekend foot traffic or wholesale ingredient costs.",
  frequency: "weekly",
  format: "executive-brief",
};

export const FREQUENCY_OPTIONS = {
  "one-time": {
    label: "One-time scan",
    summary: "One-time scan — look back 30 days and flag deadlines in the next 30 days.",
    window: "the last 30 days",
    deadlines: "the next 30 days",
  },
  daily: {
    label: "Daily",
    summary:
      "Daily — look back 24 hours (allow 48 hours for late coverage) and flag deadlines in the next 7 days.",
    window: "the last 24 hours (allow the previous 48 hours if needed for late coverage)",
    deadlines: "the next 7 days",
  },
  weekly: {
    label: "Weekly",
    summary: "Weekly — look back 7 days and flag deadlines in the next 30 days.",
    window: "the last 7 days",
    deadlines: "the next 30 days",
  },
  monthly: {
    label: "Monthly",
    summary: "Monthly — look back 30 days and flag deadlines in the next 60 days.",
    window: "the last 30 days",
    deadlines: "the next 60 days",
  },
};

export const FORMAT_OPTIONS = {
  "executive-brief": {
    label: "Executive brief (bullets + triage table)",
    instructions:
      "Use this structure: 1) Bottom line (3 bullets max). 2) Triage table with columns Finding | Classification | Why it matters | Source + date. 3) ACT NOW details with recommended actions. 4) MONITOR items with the trigger to watch. 5) IGNORE list with brief reasons. 6) Sources and dates. 7) Not verified / open questions. Keep the body under 900 words.",
  },
  memo: {
    label: "Short narrative memo",
    instructions:
      "Write a short narrative memo (about 600–800 words) with these headings: Bottom line, What changed, What it means for us, Recommended actions, Sources and dates, Not verified. Label every finding ACT NOW, MONITOR, or IGNORE and end with a compact triage table.",
  },
  "triage-table": {
    label: "Triage table first (60-second scan)",
    instructions:
      "Lead with one triage table sorted ACT NOW, then MONITOR, then IGNORE. Columns: Finding | Classification | Business implication | Recommended action | Source + date. Follow it with short notes only for ACT NOW items and a source check. Aim for a one-screen scan.",
  },
  "email-digest": {
    label: "Email-ready digest",
    instructions:
      "Write an email-ready digest with a subject line, a 3-bullet bottom line, ACT NOW items, MONITOR items, IGNORE one-liners, and a Sources and dates list. Keep it under 500 words and avoid jargon.",
  },
};

export const PRIORITY_OPTIONS = [
  { value: "regulation", label: "Regulation & policy" },
  { value: "competitors", label: "Competitor moves" },
  { value: "costs", label: "Costs, suppliers & pricing" },
  { value: "demand", label: "Customer demand & local market" },
  { value: "technology", label: "AI & technology changes" },
];

const PRIORITY_LABELS = new Map(
  PRIORITY_OPTIONS.map((option) => [option.value, option.label]),
);

export const INPUT_LIMITS = {
  businessDescription: { min: 20, max: 600 },
  industry: { min: 2, max: 120 },
  market: { min: 2, max: 160 },
  competitors: { max: 600 },
  topics: { max: 600 },
  priorityNotes: { max: 240 },
};

const LIST_ITEM_LIMIT = 12;
const LIST_ITEM_CHAR_LIMIT = 160;

function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function normalizeList(value) {
  const rawItems = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[\n,;]+/)
      : [];
  const seen = new Set();
  const items = [];
  for (const rawItem of rawItems) {
    const item = cleanText(String(rawItem)).replace(/\s+/g, " ");
    if (!item) continue;
    const clipped = item.slice(0, LIST_ITEM_CHAR_LIMIT).trim();
    const key = clipped.toLowerCase();
    if (!clipped || seen.has(key)) continue;
    seen.add(key);
    items.push(clipped);
    if (items.length >= LIST_ITEM_LIMIT) break;
  }
  return items;
}

export function normalizeInputs(raw = {}) {
  const priorities = Array.isArray(raw.priorities)
    ? raw.priorities.filter((value) => PRIORITY_LABELS.has(value))
    : [];
  return {
    businessDescription: cleanText(raw.businessDescription),
    industry: cleanText(raw.industry),
    market: cleanText(raw.market),
    competitors: cleanText(raw.competitors),
    topics: cleanText(raw.topics),
    priorities: [...new Set(priorities)],
    priorityNotes: cleanText(raw.priorityNotes),
    frequency: cleanText(raw.frequency),
    format: cleanText(raw.format),
  };
}

export function validateInputs(raw = {}) {
  const values = normalizeInputs(raw);
  const errors = {};

  const requiredText = (key, label, min) => {
    const value = values[key];
    if (value.length < min) {
      errors[key] =
        min > 1
          ? `${label} needs at least ${min} characters.`
          : `Add your ${label.toLowerCase()}.`;
      return;
    }
    const max = INPUT_LIMITS[key]?.max;
    if (max && value.length > max) {
      errors[key] = `Keep ${label.toLowerCase()} under ${max} characters.`;
    }
  };

  requiredText("businessDescription", "Business description", 20);
  requiredText("industry", "Industry", 2);
  requiredText("market", "Geographic market", 2);

  for (const key of ["competitors", "topics", "priorityNotes"]) {
    const max = INPUT_LIMITS[key].max;
    if (values[key].length > max) {
      errors[key] = `Keep this field under ${max} characters.`;
    }
  }

  if (!FREQUENCY_OPTIONS[values.frequency]) {
    errors.frequency = "Choose a reporting frequency.";
  }
  if (!FORMAT_OPTIONS[values.format]) {
    errors.format = "Choose a preferred output format.";
  }

  return { valid: Object.keys(errors).length === 0, values, errors };
}

function bulletList(items, emptyText) {
  if (items.length === 0) return `- ${emptyText}`;
  return items.map((item) => `- ${item}`).join("\n");
}

function indentedBulletList(items, emptyText) {
  return bulletList(items, emptyText)
    .split("\n")
    .map((line) => `  ${line}`)
    .join("\n");
}

function priorityText(priorities) {
  if (priorities.length === 0) {
    return "balanced across the topics above (no specific priority selected)";
  }
  return priorities.map((value) => PRIORITY_LABELS.get(value)).join("; ");
}


export function buildIntelligencePrompt(raw = {}) {
  const { valid, values } = validateInputs(raw);
  if (!valid) {
    throw new Error("Cannot build a prompt from invalid inputs.");
  }

  const frequency = FREQUENCY_OPTIONS[values.frequency];
  const format = FORMAT_OPTIONS[values.format];
  const competitorLines = indentedBulletList(
    normalizeList(values.competitors),
    "not listed — include direct and indirect competitors you find in this market",
  );
  const topicLines = indentedBulletList(
    normalizeList(values.topics),
    "general industry developments and regulatory changes relevant to this business",
  );
  const extraPriority = values.priorityNotes
    ? `\n- Extra priority notes: ${values.priorityNotes}`
    : "";

  const profile = `You are my practical industry intelligence analyst. Research recent developments for the business below and return a decision-ready briefing. Use current web sources when your tools allow it. If you cannot access current sources, say so plainly and do not guess.

BUSINESS PROFILE
- Business: ${values.businessDescription}
- Industry: ${values.industry}
- Geographic market: ${values.market}
- Competitors and alternatives:
${competitorLines}
- Topics of interest:
${topicLines}
- Research priorities (highest first): ${priorityText(values.priorities)}${extraPriority}
- Reporting cadence: ${frequency.summary}
- Preferred output format: ${format.label}

WHAT TO RESEARCH
1. Find developments from ${frequency.window} that could affect this business in this geographic market. Also flag any deadlines in ${frequency.deadlines}.
2. Prefer primary and official sources: government or regulator notices, official announcements, trade associations, supplier or utility notices, and reputable local or industry reporting. Treat social posts and vendor marketing as leads, not proof.
3. For every finding, record: what happened, the source URL, and the publication or update date (YYYY-MM-DD). If no date is shown, write "date not stated."
4. Verify before you assert. Confirm a claim with a second independent source when possible. If only one source exists or sources conflict, say so and set confidence to High, Medium, or Low. Never invent a source, statistic, date, or quote.
5. Separate facts from interpretation:
   - VERIFIED FACT: directly stated by a named primary source.
   - ATTRIBUTED CLAIM: a statement by a person or organization; name them.
   - SPECULATION / ANALYSIS: your inference or judgment; label it clearly.
   - UNKNOWN / NOT VERIFIED: something you could not confirm.
6. Explain the practical business implication for this business: revenue, costs, staffing, compliance, supply, customer demand, or competitive position. Skip generic industry commentary.
7. Recommend practical actions only when the evidence supports them. For each action, note rough effort (minutes or hours), any likely cost, and the role that would own it.
`;

  const guidance = `
CLASSIFY EVERY FINDING (use exactly one)
- ACT NOW: time-sensitive or high-impact and this business can act now. Include the recommended action, a suggested owner role, and a deadline.
- MONITOR: relevant but not actionable yet. Include the signal or date that would move it to ACT NOW.
- IGNORE: not applicable or noise. Give a one-line reason.

OUTPUT FORMAT
${format.instructions}
Always include a "Sources and dates" list with every source used, even if short. End with a "Not verified / open questions" list and this exact reminder: "This is a research draft, not a decision. Verify each source and date before acting."

GUARDRAILS
- Do not invent sources, statistics, dates, or quotes.
- Do not present speculation as fact.
- If nothing meaningful happened, say so plainly and list what you checked.
- Do not take any action, send messages, change accounts, or publish anything. I make the decisions.
- Do not ask for customer names, credentials, or confidential data; work only from the business profile above.
- Ask one clarifying question only if a missing detail would materially change the findings.`;

  return `${profile}${guidance}`;
}


export function initPromptBuilder(root = undefined) {
  const doc = root || (typeof document !== "undefined" ? document : null);
  if (!doc) return null;

  const form = doc.getElementById("prompt-builder-form");
  const output = doc.getElementById("prompt-output");
  if (!form || !output) return null;

  const copyButton = doc.getElementById("copy-prompt-btn");
  const status = doc.querySelector('[data-desk="copy-status"]');
  const meta = doc.querySelector('[data-desk="prompt-meta"]');
  const exampleButton = doc.getElementById("load-example-btn");
  const clearButton = doc.getElementById("clear-builder-btn");
  const fields = {
    businessDescription: doc.getElementById("business-description"),
    industry: doc.getElementById("industry"),
    market: doc.getElementById("market"),
    competitors: doc.getElementById("competitors"),
    topics: doc.getElementById("topics"),
    priorityNotes: doc.getElementById("priority-notes"),
    frequency: doc.getElementById("frequency"),
    format: doc.getElementById("format"),
  };
  const priorityBoxes = Array.from(
    form.querySelectorAll('input[type="checkbox"][name^="priority-"]'),
  );
  const errorFields = {
    businessDescription: "business-description",
    industry: "industry",
    market: "market",
    competitors: "competitors",
    topics: "topics",
    priorityNotes: "priority-notes",
    frequency: "frequency",
    format: "format",
  };

  function setStatus(message) {
    if (status) status.textContent = message;
  }

  function setMeta(message) {
    if (meta) meta.textContent = message;
  }

  function readInputs() {
    return {
      businessDescription: fields.businessDescription?.value ?? "",
      industry: fields.industry?.value ?? "",
      market: fields.market?.value ?? "",
      competitors: fields.competitors?.value ?? "",
      topics: fields.topics?.value ?? "",
      priorities: priorityBoxes
        .filter((box) => box.checked)
        .map((box) => box.value),
      priorityNotes: fields.priorityNotes?.value ?? "",
      frequency: fields.frequency?.value ?? "",
      format: fields.format?.value ?? "",
    };
  }

  function writeInputs(inputs) {
    for (const key of [
      "businessDescription",
      "industry",
      "market",
      "competitors",
      "topics",
      "priorityNotes",
    ]) {
      if (fields[key]) fields[key].value = inputs[key] ?? "";
    }
    if (fields.frequency) {
      fields.frequency.value = FREQUENCY_OPTIONS[inputs.frequency]
        ? inputs.frequency
        : "weekly";
    }
    if (fields.format) {
      fields.format.value = FORMAT_OPTIONS[inputs.format]
        ? inputs.format
        : "executive-brief";
    }
    const selected = new Set(inputs.priorities || []);
    for (const box of priorityBoxes) {
      box.checked = selected.has(box.value);
    }
  }

  function clearErrors() {
    for (const id of Object.values(errorFields)) {
      const node = doc.getElementById(`error-${id}`);
      if (node) {
        node.textContent = "";
        node.hidden = true;
      }
      const field = doc.getElementById(id);
      if (field && field.hasAttribute("aria-invalid")) {
        field.removeAttribute("aria-invalid");
      }
    }
  }

  function showErrors(errors) {
    clearErrors();
    for (const [key, message] of Object.entries(errors)) {
      const id = errorFields[key];
      if (!id) continue;
      const node = doc.getElementById(`error-${id}`);
      if (node) {
        node.textContent = message;
        node.hidden = false;
      }
      const field = doc.getElementById(id);
      if (field) field.setAttribute("aria-invalid", "true");
    }
  }

  function render({ statusMessage = "" } = {}) {
    const raw = readInputs();
    const { valid, values, errors } = validateInputs(raw);
    showErrors(errors);
    if (!valid) {
      output.value = "";
      if (copyButton) copyButton.disabled = true;
      setMeta("Complete the required fields to generate a prompt.");
      setStatus(
        statusMessage || "Fix the highlighted fields, then copy your prompt.",
      );
      return null;
    }

    const prompt = buildIntelligencePrompt(values);
    output.value = prompt;
    if (copyButton) copyButton.disabled = false;
    const words = prompt.split(/\s+/).filter(Boolean).length;
    setMeta(
      `About ${words} words · plain text · works with any AI assistant that can browse the web`,
    );
    setStatus(
      statusMessage ||
        "Prompt updated from your inputs. Copy it into the AI assistant you already use.",
    );
    return prompt;
  }


  async function copyPrompt() {
    const prompt = output.value;
    if (!prompt) {
      setStatus("Complete the required fields before copying.");
      return;
    }
    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        await navigator.clipboard.writeText(prompt);
        setStatus(
          "Prompt copied to your clipboard. Paste it into your AI assistant and review every source it cites.",
        );
        return;
      }
    } catch (error) {
      // Fall through to the manual-copy guidance below.
    }
    if (typeof output.select === "function") output.select();
    setStatus(
      "Clipboard access is unavailable in this browser — the prompt is selected; copy it manually.",
    );
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    render();
  });
  form.addEventListener("input", () => render());
  form.addEventListener("change", () => render());

  if (copyButton) {
    copyButton.hidden = false;
    copyButton.addEventListener("click", () => {
      void copyPrompt();
    });
  }
  if (exampleButton) {
    exampleButton.hidden = false;
    exampleButton.addEventListener("click", () => {
      writeInputs(EXAMPLE_INPUTS);
      render({
        statusMessage:
          "Preconfigured example loaded. Copy the prompt into the AI assistant you already use.",
      });
    });
  }
  if (clearButton) {
    clearButton.hidden = false;
    clearButton.addEventListener("click", () => {
      writeInputs({
        businessDescription: "",
        industry: "",
        market: "",
        competitors: "",
        topics: "",
        priorities: [],
        priorityNotes: "",
        frequency: "weekly",
        format: "executive-brief",
      });
      render({
        statusMessage:
          "Fields cleared. Fill in your own business details to generate a prompt.",
      });
    });
  }

  render();
  return { render, readInputs, writeInputs };
}

if (typeof document !== "undefined") {
  const boot = () => initPromptBuilder(document);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
}

