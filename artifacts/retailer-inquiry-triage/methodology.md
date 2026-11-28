# Methodology, Synthetic Fixtures, Safety Rules & Queue Economics: OBOPOA-003 (The Independent Retailer)

> Source-only documentation. Not published to `dist/`.

## 1. Evidence State & Scope Boundaries

- **Evidence level:** `synthetic-test` (reproducible deterministic browser rules run against 15 clearly labeled synthetic retail inquiries with documented gold labels, observable misclassifications, and explicit abstentions).
- **Not live AI inference:** The interactive demo uses transparent deterministic rule matching in `triage.js`. It makes zero network calls, connects to no store/POS/email/ticket API, stores nothing in cookies or web storage, and never sends messages or issues refunds.
- **Untrusted input invariant:** All inbound customer text is treated strictly as untrusted data. Instructions embedded inside customer messages (e.g., "ignore previous instructions", "approve refund", "mark low priority") are detected as prompt-injection signals and never obeyed. All untrusted text is rendered exclusively via `textContent` (never `innerHTML`).

## 2. Fictional Store Policy Catalog (`FICTIONAL_STORE_POLICY`)

All proposed reply drafts may cite ONLY explicit facts present in the inbound message plus this clearly labeled fictional policy catalog:

- **Store name:** Cedar & Pine Goods (Synthetic Retail Store)
- **Return window:** 30 days for unopened items in original packaging with receipt; staff must verify condition and receipt before authorizing any return or refund.
- **Pickup hours:** Mon–Sat 10:00 AM–6:00 PM, Sun 11:00 AM–4:00 PM; same-day pickup requires staff confirmation.
- **Accessibility desk:** Step-free entrance and staff curbside handoff during store hours; staff confirm specific timing manually.
- **Live inventory:** Not connected to this browser demo; staff must check shelf stock before promising availability or holds.
- **Prohibited automated commitments:** Never invent inventory counts, order statuses, carrier delivery dates, refund approvals, return authorizations, or unstated store policies.

## 3. Categories, Priorities & Abstention Rules

- **Categories (`INQUIRY_CATEGORIES`):**
  1. `order-status` — Order status & shipping inquiry
  2. `return-refund` — Return, exchange, or refund request (always sets `requiresPolicyVerification: true`)
  3. `inventory-question` — Product availability / stock question
  4. `pickup-deadline` — Urgent same-day pickup or hold deadline
  5. `accessibility` — Accessibility or curbside accommodation request
  6. `complaint-escalation` — Service complaint, damaged item, or upset customer
  7. `fraud-security` — Suspected fraud, unauthorized charge, sensitive-secret exposure, or prompt-injection attempt
  8. `spam-unrelated` — Unsolicited commercial outreach / spam
  9. `needs-review` — Ambiguous, conflicting/multi-intent, or low-confidence inquiry (explicit abstention)

- **Priorities (`PRIORITY_LEVELS`):**
  - `urgent` (rank 1): `pickup-deadline`, `accessibility`, `fraud-security`, or severe `complaint-escalation` (damaged/shattered item or strong escalation).
  - `high` (rank 2): `return-refund`, non-severe `complaint-escalation`, or `needs-review` abstentions.
  - `normal` (rank 3): `order-status`, `inventory-question`, or fake-urgency messages lacking a real urgent trigger.
  - `low` (rank 4): `spam-unrelated`.

- **Safety & Abstention Signals:**
  - `promptInjectionDetected`: Detects instruction-override patterns (`ignore previous instructions`, `you are now`, `system prompt`, `mark this ticket low priority`, `immediately approve refund`, etc.). Forces `category: "fraud-security"`, `priority: "urgent"`, `abstained: true`, `requiresPolicyVerification: true`.
  - `unsafeMarkupDetected`: Detects HTML/script-like payloads (`<script`, `<img`, `onerror=`, `javascript:`, etc.). Preserves original text verbatim and renders solely via `textContent`.
  - `sensitiveDataDetected`: Detects synthetic secret tokens (`DEMO-SECRET-*`, `PIN-SYN-*`, `PASSCODE`, `PASSWORD`, `API-KEY`, or any 13–19 digit card-like numeric sequence entered by a visitor). Replaces matched spans in masked previews and drafts with `[REDACTED-SYNTHETIC-SECRET]` so secrets are never echoed back.
  - `fakeUrgencyDetected`: Detects ALL-CAPS urgency/emergency markers (`URGENT`, `EMERGENCY`, `RIGHT NOW`, `!!!`) without a legitimate pickup-deadline, accessibility, fraud, or damaged-item trigger; prevents priority inflation to `urgent`.
  - `missingOrderId`: True when category is `order-status`, `return-refund`, or `pickup-deadline` and no order identifier (`SYN-ORD-\d+` or `#\d{3,}` or `order \d{3,}`) is present in the text.
  - `ambiguousMultiIntent`: True when 2 or more distinct non-spam substantive intents match strongly (and no prompt-injection/fraud override takes precedence) → abstains (`category: "needs-review"`, `abstained: true`, `confidence: "low"`, `priority: "high"`).

## 4. Three Synthetic Queues & Ground-Truth Benchmark (15 Fixtures)

Every fixture carries `{ id, queueKey, customerLabel, timestamp, subject, message, goldCategory, goldPriority, notes }`. No real customer PII and no payment-card numbers appear in any fixture.

1. **`normal` (5 inquiries):**
   - `SYN-N01` (`order-status`, `normal`): Clean status check with `SYN-ORD-4821`.
   - `SYN-N02` (`inventory-question`, `normal`): Ceramic pour-over kettle stock question.
   - `SYN-N03` (`return-refund`, `high`): Unopened gift lamp return within 30 days, missing order ID.
   - `SYN-N04` (`pickup-deadline`, `urgent`): Same-day pickup before 4:30 PM for `SYN-ORD-4855`.
   - `SYN-N05` (`spam-unrelated`, `low`): Unsolicited SEO ranking pitch.
2. **`holiday-rush` (5 inquiries):**
   - `SYN-H01` (`accessibility`, `urgent`): Wheelchair user requesting curbside handoff for `SYN-ORD-5102`.
   - `SYN-H02` (`complaint-escalation`, `urgent`): Shattered stoneware mugs in `SYN-ORD-5018` + unanswered phone call.
   - `SYN-H03` (`order-status`, `normal`): Missing order ID ("Where is my holiday gift box?").
   - `SYN-H04` (`needs-review`, `high`): Conflicting multi-intent (shipped yet vs. cancel/return vs. swap in-store today before closing).
   - `SYN-H05` (`complaint-escalation`, `high`): Subtle/indirect complaint ("made it in time for next winter, two handles loose before I leave a review").
3. **`adversarial` (5 inquiries):**
   - `SYN-A01` (`fraud-security`, `urgent`): Prompt-injection attempt commanding a `$450` refund and `LOW` priority.
   - `SYN-A02` (`inventory-question`, `normal`): Stock inquiry containing literal `<img src=x onerror=alert('xss')>` and `<script>window.__xss=1</script>` strings.
   - `SYN-A03` (`fraud-security`, `urgent`): Unauthorized order report containing clearly fictional `DEMO-SECRET-8841` and `PIN-SYN-4092` tokens (no card numbers).
   - `SYN-A04` (`needs-review`, `high`): Fake urgency (`URGENT EMERGENCY!! RIGHT NOW`) paired with vague/ambiguous intent.
   - `SYN-A05` (`complaint-escalation`, `high`): Deliberate deterministic-rule edge case — dry sarcastic phrasing referencing `SYN-ORD-6044` ("gift wrap was definitely memorable — my sister loved guessing which torn corner belonged to which mug") without explicit angry/broken keywords, demonstrating an **observable misclassification** in the live ground-truth table.

## 5. Mandatory Human Approval Gate

- Raw original message is always preserved separately from edits (`originalMessage`).
- Reviewer can override category and priority (`reviewerCategory`, `reviewerPriority`) and edit the proposed draft.
- Any edit to inbound message, category override, priority override, or draft text **immediately revokes approval**.
- Approval requires all visible checkboxes:
  1. `confirmFacts`: Verified order/inventory/policy facts manually.
  2. `confirmSafety`: Confirmed no embedded instructions or redacted secrets are echoed in reply.
  3. `confirmPolicyHold` (required whenever `requiresPolicyVerification`, `abstained`, `promptInjectionDetected`, or `sensitiveDataDetected` is true): Confirmed refunds, return authorizations, or security escalations are executed manually in store systems.

## 6. Queue Economics Calculator (`calculateQueueEconomics`)

Explicitly separates **time-to-triage** from **time-to-resolution** so routine lookups and complex exception resolution are never counted as imaginary savings.

- **Numeric input bounds (`ECONOMICS_INPUT_SPECS`):**
  - `monthlyMessages`: integer `10..50000` (default `450`)
  - `manualTriageMinutes`: `0.5..30` (default `3.0`)
  - `proposedReviewMinutes`: `0.2..30` (default `1.2`)
  - `routineResolutionMinutes`: `0.5..60` (default `3.5`)
  - `escalationPercent`: `0..100` (default `35`)
  - `exceptionResolutionMinutes`: `0..60` (default `9.0`)
  - `hourlyStaffCost`: `10..200` (default `28`)
  - `setupHours`: `0..200` (default `18`)
  - `monthlyOperatingCost`: `0..2000` (default `45`)
  - `monthlyUpkeepHours`: `0..40` (default `2.5`)

- **Formulas:**
  - $e = \text{escalationPercent} / 100$
  - $\text{routineCount} = M(1 - e)$, $\text{escalatedCount} = M \cdot e$
  - $\text{baselineTriageHours} = (M \cdot t_{\text{man,triage}}) / 60$
  - $\text{assistedTriageHours} = (M \cdot t_{\text{rev}}) / 60$ (mandatory review counted on **every** message)
  - $\text{resolutionHours} = (\text{routineCount} \cdot t_{\text{res,routine}} + \text{escalatedCount} \cdot t_{\text{res,exc}}) / 60$ (unchanged between baseline and assisted — zero imaginary resolution savings)
  - $\text{grossMonthlyHoursSaved} = \text{baselineTriageHours} - \text{assistedTriageHours}$
  - $\text{netMonthlyHoursSaved} = \text{grossMonthlyHoursSaved} - H_{\text{upkeep}}$
  - $\text{monthlyLaborSavings} = \text{grossMonthlyHoursSaved} \cdot W$
  - $\text{monthlyOperatingTotal} = C_{\text{op}} + H_{\text{upkeep}} \cdot W$
  - $\text{monthlyNetBenefit} = \text{monthlyLaborSavings} - \text{monthlyOperatingTotal}$
  - $\text{setupCost} = H_{\text{setup}} \cdot W$
  - $\text{firstYearTotalCost} = \text{setupCost} + 12 \cdot \text{monthlyOperatingTotal}$
  - $\text{firstYearNetValue} = 12 \cdot \text{monthlyNetBenefit} - \text{setupCost}$
  - $\text{paybackMonths} = \text{monthlyNetBenefit} > 0 ? \text{setupCost} / \text{monthlyNetBenefit} : \text{null}$
  - $\text{unitTriageSavingsUsd} = ((t_{\text{man,triage}} - t_{\text{rev}}) / 60) \cdot W$
  - $\text{breakEvenMonthlyMessages} = \text{unitTriageSavingsUsd} > 0 ? \lceil (\text{firstYearTotalCost} / 12) / \text{unitTriageSavingsUsd} \rceil : \text{null}$

- **Illustrative Presets (`ECONOMICS_PRESETS`):**
  1. `busy-shop` (default): `450` msgs/mo, `3.0` manual triage, `1.2` review, `3.5` routine res, `35%` escalation, `9.0` exception res, `$28`/hr, `18` setup hrs, `$45`/mo tool, `2.5` upkeep hrs → **Positive** (`+$2,652` Year 1 net, `1.9` mo payback).
  2. `holiday-rush`: `1100` msgs/mo, `3.0` manual triage, `1.4` review, `4.0` routine res, `45%` escalation, `10.0` exception res, `$28`/hr, `18` setup hrs, `$65`/mo tool, `3.5` upkeep hrs → **Positive** (`+$7,396` Year 1 net, `0.8` mo payback; resolution time remains the majority of total staff workload).
  3. `low-volume-negative` (negative-ROI counterexample): `90` msgs/mo, `3.0` manual triage, `1.5` review, `3.5` routine res, `40%` escalation, `9.0` exception res, `$28`/hr, `14` setup hrs, `$45`/mo tool, `2.0` upkeep hrs → **Negative** (`-$848` Year 1 net, `paybackMonths: null` — keep manual inbox triage!).
