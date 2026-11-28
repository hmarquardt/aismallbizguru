# Methodology, Synthetic Fixtures & Evaluation Rubric: OBOPOA-001 (The Plumber)

**Artifact:** `/artifacts/plumber-service-reports`  
**Series:** One Business. One Problem. One Automation. (`OBOPOA-001`)  
**Evidence state:** `synthetic-test` (deterministic browser demonstration on clearly labeled synthetic service-call data — not live AI inference and not measured field accuracy)  
**Published:** 2026-11-28  
**Last updated:** 2026-11-28

## 1. Honest Scope Distinction

The interactive demonstration in `demo.js` runs **deterministic, rule-based JavaScript extraction** locally in the browser on fictional technician notes. It does **not** call an LLM, speech-to-text API, or external service.

Why: visitors can inspect the exact input-to-output structure, test incomplete or contradictory notes, and experience the mandatory human-approval gate with zero login, zero API keys, and zero risk of fabricated data. The separate Implementation Guide on the page documents how to build the real production version using speech-to-text, structured LLM output, deterministic validation, and human approval.

## 2. Extraction Guardrails (Zero-Hallucination Rules)

1. **Never invent missing details:** If customer name, service address, equipment/location, materials, or pricing are absent from the technician's note, return `null` / empty lists and surface them explicitly in `missingFields` and `uncertainties`.
2. **Never invent prices or labor rates:** Unless the technician's note explicitly mentions a dollar figure, `pricingNote` must state `"Not stated in note — office pricing required before quoting"`. Even when a dollar figure appears in the note, flag it for office rate verification.
3. **Separate installed materials from recommended/observed parts:** Only items tied to completed work (`replaced`, `installed`, `used`, `Materials:`, `Parts:`) enter `materialsUsed`. Parts mentioned only as worn or future work belong in `observations` or `followUpActions`.
4. **Surface contradictions explicitly:** Detect conflicting status statements (e.g., `"no leaks"` / `"dry"` alongside `"still dripping"` / `"slow drip"` / `"still leaking"`, or `"fixed"` / `"restored"` alongside `"still broken"` / `"could not finish"`) and require explicit reviewer acknowledgement before local approval.
5. **Mandatory human approval gate:** Any edit to the note resets approval to `"draft"`. Approval requires non-empty input, all three standard review checkboxes confirmed, AND (if contradictions exist) explicit contradiction-resolution confirmation. Approval only unlocks local copy/preview—never sends emails, texts, or calendar bookings.

## 3. Built-In Synthetic Test Fixtures

All customer names, addresses, and service scenarios are 100% fictional:

1. **`water-heater-thermocouple` (Complete synthetic note):**
   - Fictional customer `Jordan Ellis (Synthetic)` at `412 Cedar Lane, Unit B (Synthetic)`.
   - Covers completed work (millivolt test, replaced 24-inch universal thermocouple and burner chamber gasket, relit pilot, verified 120°F outlet temp), materials, observations (clean flue draft, slight sediment sound), uncertainty (faded serial label — manufacture year unconfirmed), and follow-up (recommend tank flush at next annual service if approved; no price quoted).
2. **`kitchen-drain-incomplete` (Incomplete synthetic note):**
   - Omits customer name, billing/service address, confirmed materials used, and pricing.
   - Tests that the extractor explicitly lists missing fields (`Customer name`, `Service address`, `Confirmed materials used`) and produces a follow-up draft with `[VERIFY: ...]` placeholders instead of fabricating data.
3. **`shutoff-valve-contradictory` (Contradictory synthetic note):**
   - Fictional customer `Samira Patel (Synthetic)` at `88 Maple Court (Synthetic)`.
   - Reports `"no leaks after replacement"` AND `"slow drip still coming from the compression nut when leaving"`, plus an unpriced customer question about a toilet fill valve next week.
   - Tests that the contradiction detector triggers a blocking review flag and refuses to invent a quote.

## 4. Workflow Economics Calculator Formulas (Illustrative Defaults)

| Input | Unit | Bounds | Illustrative default |
| --- | --- | --- | --- |
| `monthlyServiceCalls` | calls / month (int) | `1` to `10,000` | `160` |
| `manualDocMinutesPerCall` | minutes / call | `0` to `120` | `12` |
| `aiReviewMinutesPerCall` | minutes / call | `0` to `120` | `3` |
| `hourlyLaborValue` | USD / hour | `1` to `500` | `65` |
| `setupHours` | hours (one-time) | `0` to `500` | `12` |
| `monthlyMaintenanceHours` | hours / month | `0` to `200` | `1.5` |
| `operatingCostPerCall` | USD / call (STT + LLM) | `0` to `20` | `0.08` |
| `monthlyPlatformFee` | USD / month | `0` to `5,000` | `35` |

Formulas (Year 1 = 12 months):
- `netMinutesSavedPerCall = manualDocMinutesPerCall - aiReviewMinutesPerCall`
- `grossMonthlyHoursSaved = (monthlyServiceCalls * netMinutesSavedPerCall) / 60`
- `netMonthlyHoursReclaimed = grossMonthlyHoursSaved - monthlyMaintenanceHours`
- `monthlyOperatingCashCost = (monthlyServiceCalls * operatingCostPerCall) + monthlyPlatformFee`
- `annualOperatingCashCost = monthlyOperatingCashCost * 12`
- `setupCost = setupHours * hourlyLaborValue`
- `annualMaintenanceCost = monthlyMaintenanceHours * 12 * hourlyLaborValue`
- `firstYearTotalCost = annualOperatingCashCost + setupCost + annualMaintenanceCost`
- `annualGrossTimeValue = grossMonthlyHoursSaved * 12 * hourlyLaborValue`
- `firstYearNetValue = annualGrossTimeValue - firstYearTotalCost`
- `netMonthlyContribution = (netMonthlyHoursReclaimed * hourlyLaborValue) - monthlyOperatingCashCost`
- `paybackMonths`:
  - `null` if `netMonthlyContribution <= 0`
  - `0` if `setupCost === 0`
  - `setupCost / netMonthlyContribution` otherwise
- Mathematical invariant: when `netMonthlyContribution > 0`, `paybackMonths <= 12` iff `firstYearNetValue >= 0`.

## 5. Production Evaluation Criteria (Before Real-Shop Rollout)

Evaluate at least 50 real, anonymized technician notes before enabling in daily operations:
1. **Extraction precision & recall:** % of actual completed work items, materials, and follow-ups captured accurately.
2. **Unsupported-assertion (hallucination) rate:** % of drafts containing any detail (customer info, price, labor rate, part, or claim) not grounded in the raw note — **target: 0% (release blocker)**.
3. **Omission surfacing rate:** % of incomplete notes where missing required billing/contact fields are flagged explicitly.
4. **Contradiction catch rate:** % of seeded/real conflicting notes flagged prior to human approval.
5. **Measured net time delta:** Actual dictation + human review time vs. baseline manual paperwork time (replaces illustrative defaults).
