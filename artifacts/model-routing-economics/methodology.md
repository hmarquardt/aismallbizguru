# Methodology & Assumptions: Model Routing Economics Calculator

**Artifact:** `/artifacts/model-routing-economics`  
**Series:** Decision Tools (`TOOL-002`)  
**Evidence state:** `concept` (provider-agnostic mathematical decision model with illustrative default inputs — not measured vendor benchmarks)  
**Published:** 2026-11-28  
**Last updated:** 2026-11-28

## Purpose

A common small-business AI optimization pitch is *"route easy tasks to a cheap model and escalate hard ones to a premium model to cut API bills by 80%."* In practice, raw API spend is rarely the dominant cost:

1. **You still pay for the cheap call on escalated tasks** (cheap runs on 100% of tasks; premium runs again on escalated tasks).
2. **Retries and verification cost money** (formatting retries, schema checks, or classifier calls).
3. **Quality is not automatically equal.** If an inexpensive model silently produces bad outputs that reach staff or customers, human correction cost can easily erase API savings—creating a *token-savings trap*.
4. **How you decide to escalate matters.** A reliable external check (schema validator, deterministic rule, unit test, or separate verifier) catches real failures, whereas asking the inexpensive model to self-grade its own confidence adds silent blind-spot errors.

## Inputs & Validation Bounds

| Input | Unit | Bounds | Illustrative default |
| --- | --- | --- | --- |
| `monthlyTasks` | tasks / month (integer) | `1` to `10,000,000` | `10,000` |
| `cheapCostPerAttempt` | USD / attempt | `0` to `10` | `0.002` |
| `premiumCostPerAttempt` | USD / attempt | `0` to `50` | `0.03` |
| `evaluationMode` | `"external-verifier"` \| `"self-escalation"` | enum | `"external-verifier"` |
| `verifierCostPerTask` | USD / task (external mode only) | `0` to `10` | `0.0005` |
| `escalationRatePercent` | % of tasks escalated to premium | `0` to `100` | `20` |
| `cheapRetryRatePercent` | % extra cheap attempts (retries/reprocessing) | `0` to `200` | `10` |
| `premiumRetryRatePercent` | % extra premium attempts (retries/reprocessing) | `0` to `200` | `2` |
| `premiumErrorRatePercent` | % tasks wrong on premium model | `0` to `100` | `2` |
| `cheapAcceptedErrorRatePercent` | % non-escalated cheap tasks wrong (base) | `0` to `100` | `2.5` |
| `selfEvalExtraErrorPercent` | Additional % silent errors when self-grading | `0` to `100` | `6` |
| `humanCorrectionCostPerError` | USD / failed task (review + rework) | `0` to `1,000` | `4` |

All defaults are **provider-agnostic illustrative examples only**. Replace them with measured pricing, retry logs, and error audits from your own workflow.

## Formulas (Monthly Operating Basis)

Let `N = monthlyTasks`, `e = escalationRatePercent / 100`, `r_c = cheapRetryRatePercent / 100`, `r_p = premiumRetryRatePercent / 100`, `err_p = premiumErrorRatePercent / 100`, `err_c_base = cheapAcceptedErrorRatePercent / 100`, `H = humanCorrectionCostPerError`.

### Evaluation Mode Effect
- **`external-verifier`:**
  - `effectiveVerifierCostPerTask = verifierCostPerTask`
  - `effectiveCheapErrorRate = err_c_base`
- **`self-escalation`:**
  - `effectiveVerifierCostPerTask = 0` (no external verifier runs)
  - `effectiveCheapErrorRate = min(1, err_c_base + selfEvalExtraErrorPercent / 100)` (explicit blind-spot error penalty from relying on the cheap model to spot its own mistakes)

### Strategy A — Premium-Model-Only
- `premiumOnlyAttempts = N * (1 + r_p)`
- `premiumOnlyModelCost = premiumOnlyAttempts * premiumCostPerAttempt`
- `premiumOnlyFailedTasks = N * err_p`
- `premiumOnlyCorrectTasks = N - premiumOnlyFailedTasks`
- `premiumOnlyHumanCost = premiumOnlyFailedTasks * H`
- `premiumOnlyTotalCost = premiumOnlyModelCost + premiumOnlyHumanCost`
- `premiumOnlyCostPerTask = premiumOnlyTotalCost / N`
- `premiumOnlyCostPerCorrectTask = premiumOnlyCorrectTasks > 0 ? premiumOnlyTotalCost / premiumOnlyCorrectTasks : null`
- `premiumOnlyAccuracyPercent = (1 - err_p) * 100`

### Strategy B — Cheap-First + Escalation
- `routedCheapAttempts = N * (1 + r_c)`
- `routedCheapModelCost = routedCheapAttempts * cheapCostPerAttempt`
- `routedVerifierCost = N * effectiveVerifierCostPerTask`
- `escalatedTasks = N * e`
- `acceptedOnCheapTasks = N * (1 - e)`
- `routedPremiumAttempts = escalatedTasks * (1 + r_p)`
- `routedPremiumModelCost = routedPremiumAttempts * premiumCostPerAttempt`
- `routedModelAndVerifierCost = routedCheapModelCost + routedVerifierCost + routedPremiumModelCost`
- `routedCheapFailedTasks = acceptedOnCheapTasks * effectiveCheapErrorRate`
- `routedEscalatedFailedTasks = escalatedTasks * err_p`
- `routedFailedTasks = routedCheapFailedTasks + routedEscalatedFailedTasks`
- `routedCorrectTasks = N - routedFailedTasks`
- `routedEffectiveErrorRate = routedFailedTasks / N`
- `routedAccuracyPercent = (1 - routedEffectiveErrorRate) * 100`
- `routedHumanCost = routedFailedTasks * H`
- `routedTotalCost = routedModelAndVerifierCost + routedHumanCost`
- `routedCostPerTask = routedTotalCost / N`
- `routedCostPerCorrectTask = routedCorrectTasks > 0 ? routedTotalCost / routedCorrectTasks : null`

### Comparison & Token-Savings Trap
- `monthlyModelSpendSavings = premiumOnlyModelCost - routedModelAndVerifierCost`
- `monthlyTotalCostSavings = premiumOnlyTotalCost - routedTotalCost`
- `annualTotalCostSavings = monthlyTotalCostSavings * 12`
- `qualityGapPercentPoints = routedAccuracyPercent - premiumOnlyAccuracyPercent`
- `costPerCorrectTaskDelta = (premiumOnlyCostPerCorrectTask !== null && routedCostPerCorrectTask !== null) ? premiumOnlyCostPerCorrectTask - routedCostPerCorrectTask : null`
- `isTokenSavingsTrap = monthlyModelSpendSavings > 0 && monthlyTotalCostSavings < 0`

### Break-Even Conditions
1. **API-only break-even escalation rate (`apiBreakEvenEscalationPercent`):**
   - If `(1 + r_p) * premiumCostPerAttempt <= 0`: `null`
   - Else: `100 * (1 - ((1 + r_c) * cheapCostPerAttempt + effectiveVerifierCostPerTask) / ((1 + r_p) * premiumCostPerAttempt))`
   - Note: values `<= 0` mean even 0% escalation costs more in API/verifier spend than premium-only.
2. **Total-cost break-even escalation rate (`totalCostBreakEvenEscalationPercent`):**
   - Per-task cost delta at `e = 0`:
     `deltaAt0 = (1 + r_c) * cheapCostPerAttempt + effectiveVerifierCostPerTask + (effectiveCheapErrorRate - err_p) * H - (1 + r_p) * premiumCostPerAttempt`
   - Per-task cost delta at `e = 1`:
     `deltaAt1 = (1 + r_c) * cheapCostPerAttempt + effectiveVerifierCostPerTask`
   - Slope: `slope = deltaAt1 - deltaAt0`
   - If `deltaAt0 >= 0`: routing never beats premium-only on total cost (`null`).
   - Else if `slope <= 0`: `100` (routing costs less across all escalation rates `< 100%`).
   - Else: `Math.min(100, Math.max(0, (-deltaAt0 / slope) * 100))`.
   - Mathematical invariant: when `0 < totalCostBreakEvenEscalationPercent < 100`, `monthlyTotalCostSavings >= 0` if and only if `escalationRatePercent <= totalCostBreakEvenEscalationPercent`.
3. **Max tolerable silent cheap error rate (`maxCheapErrorRatePercent`):**
   - Holding `e < 1` and `H > 0`:
     `maxRate = err_p + ((1 - e) * (1 + r_p) * premiumCostPerAttempt - (1 + r_c) * cheapCostPerAttempt - effectiveVerifierCostPerTask) / ((1 - e) * H)`
   - Expressed as percentage (`maxRate * 100`), or `null` when `e >= 1` or `H === 0`.

### Sensitivity Analysis
Evaluates `escalationRatePercent` at `[0, 15, 30, 50, 75]` with all other current inputs held constant, reporting model+verifier cost, human cleanup cost, total monthly cost, accuracy %, cost per correct task, monthly savings, and winner (`"routing"` | `"premium"` | `"tie"`).

## Limitations
- **Latency & engineering upkeep not priced:** Running two models plus a verifier adds latency on escalated requests and engineering maintenance for prompts and schemas.
- **Error severity is averaged:** One bad customer quote or compliance mistake can cost far more than an internal formatting error; use a conservative `humanCorrectionCostPerError`.
- **No external calls or storage:** Every calculation runs locally in browser memory.
