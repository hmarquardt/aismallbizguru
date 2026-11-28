# Methodology & Assumptions: AI Subscription ROI Calculator

**Artifact:** `/artifacts/ai-subscription-roi`  
**Series:** Decision Tools (`TOOL-001`)  
**Evidence state:** `concept` (mathematical decision model with illustrative default inputs — not measured customer outcomes)  
**Published:** 2026-11-28  
**Last updated:** 2026-11-28

## Purpose

Small-business owners are regularly pitched AI subscriptions on vague time-saving promises ("save 10 hours a week!"). This calculator makes the hidden costs visible—one-time setup/training time, recurring prompt/output review and maintenance, multi-seat licensing, and usage/API overages—so an owner can see the exact monthly hours a tool must reclaim before it breaks even in Year 1.

## Inputs

| Input | Unit | Validation bounds | Illustrative default |
| --- | --- | --- | --- |
| Annual subscription per seat | USD / year | `0` to `100,000` | `$240` (`$20/mo`) |
| Seats / licenses | count (integer) | `1` to `500` | `2` |
| Extra monthly usage / API fees | USD / month | `0` to `50,000` | `$15` |
| Hourly value of time | USD / hour | `1` to `2,000` | `$65` |
| One-time setup & training | hours | `0` to `2,000` | `8` |
| Ongoing monthly maintenance & review | hours / month | `0` to `500` | `1.5` |
| Expected gross time saved (all seats) | hours / month | `0` to `5,000` | `6` |

All defaults are **illustrative examples only**. They are not benchmarks, guarantees, or verified client results.

## Formulas (Year 1 = 12 months, 52 weeks)

1. **Direct software spend (Year 1)**
   - `annualSubscriptionCost = annualSubscriptionPerSeat * seats`
   - `annualUsageCost = monthlyUsageCost * 12`
   - `annualDirectSoftwareCost = annualSubscriptionCost + annualUsageCost`
2. **Time costs (Year 1)**
   - `setupCost = setupHours * hourlyValue`
   - `annualMaintenanceHours = monthlyMaintenanceHours * 12`
   - `annualMaintenanceCost = annualMaintenanceHours * hourlyValue`
3. **Total Year 1 cost**
   - `firstYearTotalCost = annualDirectSoftwareCost + setupCost + annualMaintenanceCost`
4. **Break-even thresholds**
   - `firstYearBreakEvenHoursTotal = firstYearTotalCost / hourlyValue`
   - `firstYearBreakEvenHoursPerMonth = firstYearBreakEvenHoursTotal / 12`
   - `firstYearBreakEvenHoursPerWeek = firstYearBreakEvenHoursTotal / 52`
   - `yearTwoBreakEvenHoursPerMonth = (annualDirectSoftwareCost / hourlyValue + annualMaintenanceHours) / 12`
5. **Projected Year 1 outcome**
   - `annualGrossSavingsValue = expectedMonthlyHoursSaved * 12 * hourlyValue`
   - `firstYearNetValue = annualGrossSavingsValue - firstYearTotalCost`
   - `firstYearRoiPercent = firstYearTotalCost > 0 ? (firstYearNetValue / firstYearTotalCost) * 100 : null`
6. **Monthly run-rate payback**
   - `ongoingMonthlyCashCost = annualDirectSoftwareCost / 12`
   - `ongoingMonthlyTotalCost = ongoingMonthlyCashCost + (monthlyMaintenanceHours * hourlyValue)`
   - `netMonthlyContribution = (expectedMonthlyHoursSaved * hourlyValue) - ongoingMonthlyTotalCost`
   - If `netMonthlyContribution <= 0`: never pays back (`paybackMonths = null`).
   - Else if `setupCost === 0`: immediate payback (`paybackMonths = 0`).
   - Else: `paybackMonths = setupCost / netMonthlyContribution`.
   - Mathematical invariant: `paybackMonths <= 12` if and only if `firstYearNetValue >= 0` (when `netMonthlyContribution > 0`).

## Limitations & Caveats

- **Saved time is not automatically cash.** Saving 30 minutes a day only improves profit if that time is redeployed into revenue-producing work, avoided overtime, or reduced contractor spend.
- **Cash-flow timing.** Annual plans billed upfront create a Day-1 cash outflow; the payback period above amortizes direct software spend evenly across 12 months while recovering setup cost from net monthly value. Total Year 1 net value is unaffected.
- **Quality & error risk.** Output errors that require rework or damage customer trust are not modeled separately; account for review time in the monthly maintenance input.
- **No external data or AI calls.** Every calculation runs deterministically in the browser with no server requests, no accounts, and no stored inputs.
