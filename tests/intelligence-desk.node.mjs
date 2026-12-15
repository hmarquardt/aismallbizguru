import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EXAMPLE_INPUTS,
  FREQUENCY_OPTIONS,
  FORMAT_OPTIONS,
  PRIORITY_OPTIONS,
  INPUT_LIMITS,
  normalizeList,
  normalizeInputs,
  validateInputs,
  buildIntelligencePrompt,
} from "../artifacts/ai-industry-intelligence-desk/builder.js";

const PAGE_PATH = new URL(
  "../artifacts/ai-industry-intelligence-desk/index.html",
  import.meta.url,
);

function validInputs(overrides = {}) {
  return { ...EXAMPLE_INPUTS, ...overrides };
}

test("EXAMPLE_INPUTS is valid and covers a realistic small-business profile", () => {
  const result = validateInputs(EXAMPLE_INPUTS);
  assert.equal(result.valid, true, JSON.stringify(result.errors));
  assert.deepEqual(result.errors, {});
  assert.match(EXAMPLE_INPUTS.businessDescription, /Copper Kettle Bakery/);
  assert.ok(EXAMPLE_INPUTS.priorities.length >= 3);
  assert.equal(FREQUENCY_OPTIONS[EXAMPLE_INPUTS.frequency].label, "Weekly");
  assert.match(FORMAT_OPTIONS[EXAMPLE_INPUTS.format].label, /Executive brief/);
});

test("normalizeList splits, trims, deduplicates, and caps list inputs", () => {
  assert.deepEqual(
    normalizeList("  Café A, café a\nSupplier B; Supplier B ;  "),
    ["Café A", "Supplier B"],
  );
  assert.deepEqual(normalizeList(arrayOfLength(20)), arrayOfLength(12));
  const longItem = "x".repeat(200);
  assert.equal(normalizeList(longItem)[0].length, 160);
});

function arrayOfLength(count) {
  return Array.from({ length: count }, (_, index) => `Item ${index + 1}`);
}

test("validateInputs rejects missing required fields, short text, and bad select values", () => {
  const empty = validateInputs({});
  assert.equal(empty.valid, false);
  for (const key of [
    "businessDescription",
    "industry",
    "market",
    "frequency",
    "format",
  ]) {
    assert.ok(empty.errors[key], `expected an error for ${key}`);
  }

  const shortDescription = validateInputs(
    validInputs({ businessDescription: "Too short" }),
  );
  assert.equal(shortDescription.valid, false);
  assert.match(shortDescription.errors.businessDescription, /at least 20/);

  const badFrequency = validateInputs(validInputs({ frequency: "hourly" }));
  assert.equal(badFrequency.valid, false);
  assert.match(badFrequency.errors.frequency, /reporting frequency/);

  const badFormat = validateInputs(validInputs({ format: "pdf" }));
  assert.equal(badFormat.valid, false);
  assert.match(badFormat.errors.format, /output format/);

  const tooLong = validateInputs(
    validInputs({
      businessDescription: "a".repeat(INPUT_LIMITS.businessDescription.max + 1),
    }),
  );
  assert.equal(tooLong.valid, false);
  assert.match(tooLong.errors.businessDescription, /under 600 characters/);
});

test("normalizeInputs keeps only recognized research priorities and trims text", () => {
  const normalized = normalizeInputs({
    ...EXAMPLE_INPUTS,
    businessDescription: "  A bakery  ",
    priorities: ["regulation", "unknown", "costs", "regulation"],
    priorityNotes: "  Watch weekend traffic.  ",
  });
  assert.equal(normalized.businessDescription, "A bakery");
  assert.deepEqual(normalized.priorities, ["regulation", "costs"]);
  assert.equal(normalized.priorityNotes, "Watch weekend traffic.");
  assert.deepEqual(
    PRIORITY_OPTIONS.map((option) => option.value).sort(),
    ["competitors", "costs", "demand", "regulation", "technology"].sort(),
  );
});

test("buildIntelligencePrompt requires source verification, fact labels, business implications, and triage", () => {
  const prompt = buildIntelligencePrompt(EXAMPLE_INPUTS);
  for (const expected of [
    "Copper Kettle Bakery",
    "Independent bakery and café",
    "South Bend, Indiana",
    "Two downtown cafés",
    "the last 7 days",
    "the next 30 days",
    "publication or update date",
    "date not stated",
    "second independent source",
    "VERIFIED FACT",
    "ATTRIBUTED CLAIM",
    "SPECULATION / ANALYSIS",
    "UNKNOWN / NOT VERIFIED",
    "practical business implication",
    "ACT NOW",
    "MONITOR",
    "IGNORE",
    "Sources and dates",
    "Not verified / open questions",
    "Do not invent sources",
    "I make the decisions",
  ]) {
    assert.ok(prompt.includes(expected), `prompt missing: ${expected}`);
  }
});

test("cadence and format options visibly change the generated prompt", () => {
  const daily = buildIntelligencePrompt(
    validInputs({ frequency: "daily", format: "triage-table" }),
  );
  assert.match(daily, /last 24 hours/);
  assert.match(daily, /next 7 days/);
  assert.match(daily, /Triage table first/);
  assert.match(daily, /sorted ACT NOW, then MONITOR, then IGNORE/);

  const monthly = buildIntelligencePrompt(
    validInputs({ frequency: "monthly", format: "email-digest" }),
  );
  assert.match(monthly, /last 30 days/);
  assert.match(monthly, /next 60 days/);
  assert.match(monthly, /Email-ready digest/);
  assert.match(monthly, /under 500 words/);
});

test("empty optional watchlist fields produce explicit fallback instructions", () => {
  const prompt = buildIntelligencePrompt(
    validInputs({ competitors: "", topics: "", priorities: [], priorityNotes: "" }),
  );
  assert.match(prompt, /not listed — include direct and indirect competitors/);
  assert.match(prompt, /general industry developments and regulatory changes/);
  assert.match(prompt, /balanced across the topics above/);
  assert.ok(!prompt.includes("Extra priority notes:"));
});

test("buildIntelligencePrompt refuses invalid inputs instead of emitting a broken prompt", () => {
  assert.throws(
    () => buildIntelligencePrompt({ ...EXAMPLE_INPUTS, industry: "" }),
    /invalid inputs/,
  );
});

test("no-JavaScript example prompt in the page matches the built example prompt", () => {
  const html = readFileSync(PAGE_PATH, "utf8");
  const match = html.match(
    /<textarea\s+id="prompt-output"[\s\S]*?>([\s\S]*?)<\/textarea>/,
  );
  assert.ok(match, "prompt output textarea not found");
  const decoded = match[1]
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
  assert.equal(decoded, buildIntelligencePrompt(EXAMPLE_INPUTS));
});

