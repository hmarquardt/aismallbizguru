# Methodology, Synthetic Dataset & Inventory Economics: OBOPOA-002 (The Bakery)

**Artifact:** `/artifacts/bakery-demand-forecast`  
**Series:** One Business. One Problem. One Automation. (`OBOPOA-002`)  
**Evidence state:** `synthetic-test` (reproducible 28-day fictional bakery sales dataset + deterministic statistical baselines and exact discrete expected-value optimization — NOT machine learning inference and NOT measured bakery results)  
**Published:** 2026-11-28  
**Last updated:** 2026-11-28

## 1. Why Naive POS Averages Mislead Bakeries

Two silent traps distort daily bake sheets:

1. **Stockout censoring:** If a bakery bakes 72 butter croissants on Saturday and sells all 72 by 11:15 AM, the POS logs `72 sold`. True unconstrained demand was `>= 72`. Averaging `72` as if demand stopped at `72` biases future Saturday forecasts downward.
2. **Symmetric forecasts vs. asymmetric costs:** Baking one extra croissant that goes unsold loses its variable cost (`$1.15`), while running out loses `$3.60` in contribution margin. Conversely, for an expensive perishable fruit tart (`$3.90` ingredient cost, `$2.60` margin, `$0` salvage), one unsold tart hurts **more** than one missed sale—so conservative production beats aggressive production.

## 2. Synthetic 4-Week (28-Day) Bakery Dataset

All products, dates, quantities, and unit costs are fictional:

| Product key | Product | Selling price ($P$) | Variable cost ($C$) | Salvage ($S$) | Underage ($C_u = P - C$) | Overage ($C_o = C - S$) | Critical fractile | History |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `butter-croissant` | Butter Croissant (same-day pastry) | `$4.75` | `$1.15` | `$0.00` | `$3.60` | `$1.15` | `75.8%` | 28 days (4 wks), weekend stockouts |
| `sourdough-boule` | Country Sourdough Boule (day-old discount salvage) | `$8.50` | `$2.40` | `$1.50` | `$6.10` | `$0.90` | `87.1%` | 28 days (4 wks), Saturday stockouts |
| `seasonal-fruit-tart` | Seasonal Fruit Tart (high-cost perishable) | `$6.50` | `$3.90` | `$0.00` | `$2.60` | `$3.90` | `40.0%` | 28 days (4 wks), conservative-bake counterexample |
| `new-seasonal-scone` | Cardamom Pear Scone (limited history) | `$4.50` | `$1.30` | `$0.00` | `$3.20` | `$1.30` | `71.1%` | 9 days total (only 1–2 comparable weekdays → triggers insufficient-data fallback) |

Each observation stores `{ dayIndex, date, weekday, baked, sold, stockoutTime, censored }` where `censored === true` indicates an early sellout (`sold >= baked` before closing).

## 3. Deterministic Forecast Baselines & Censoring Handling

No machine learning or black-box AI is used. Three explainable baselines are supported:

1. **`same-weekday-avg` (Default):** Arithmetic mean of past observations matching `targetWeekday`. Requires at least `MIN_COMPARABLE_DAYS = 3` observations of that weekday; if fewer exist, sets `insufficientWeekdayData = true` and transparently falls back to the trailing available history average with an explicit warning.
2. **`weighted-weekday`:** Linear recency weights `1, 2, ..., k` on the chronological past occurrences of `targetWeekday` (also requires `>= 3` comparable days; falls back explicitly if insufficient).
3. **`recent-7-day`:** Arithmetic mean of the most recent 7 observations (or all observations if fewer than 7).

### Stockout-Censoring Adjustment (`censoringMode`)
- **`naive-sold`:** Uses raw `sold` values directly (`effectiveDemand = day.sold`), demonstrating downward censoring bias.
- **`censoring-adjusted` (Default):** For observations with `day.censored === true`, applies an explicit, editable uplift factor: `effectiveDemand = day.sold * (1 + stockoutUpliftPercent / 100)` (default `15%`, bounds `0..100%`). Uncensored days keep exact `day.sold`. The uplift is explicitly labeled an illustrative censoring estimate, not observed sales.

### Spread / Uncertainty
- Sample standard deviation `sampleStd` across the comparable observations (using `n - 1` denominator when `n >= 2`).
- Effective forecast spread `forecastStd = Math.max(2, sampleStd || forecastMean * 0.12)` so constant/capped observations never produce a misleading zero-uncertainty forecast.

## 4. Leakage-Free Walk-Forward Backtest

`runWalkForwardBacktest(history, options)` evaluates forecast accuracy chronologically for each day `t` using **strictly `history.slice(0, t)`** (zero future rows ever inspected):
- Only scores days where `history[t].censored === false` (since unconstrained demand is unknown on stockout-censored days) and where the method has sufficient prior history.
- Reports `scoredDays`, `skippedCensoredDays`, `skippedInsufficientDays`, `mae` (mean `|forecast - actual|`), and `bias` (mean `forecast - actual`).

## 5. Exact Discrete Expected-Value & Newsvendor Economics

### Input Bounds
- `sellingPrice`: `$0.01` to `$500`
- `variableCost`: `$0` to `$500`
- `salvageValue`: `$0` to `$500` (must satisfy `salvageValue <= sellingPrice` and `salvageValue <= variableCost`, i.e., unsold salvage cannot exceed production cost)
- `stockoutUpliftPercent`: `0` to `100`
- `bakeQuantity`: integer `0` to `2,000`
- `riskTolerance`: `"profit-optimal"` | `"conservative"` | `"high-availability"`

### Single-Outcome Accounting (No Double-Counting, Unsold Goods Never Counted as Revenue)
For bake quantity $Q$ and realized integer demand $D$:
- `unitsSold = Math.min(Q, D)`
- `unsoldUnits = Math.max(0, Q - D)`
- `lostSalesUnits = Math.max(0, D - Q)`
- `salesRevenue = unitsSold * sellingPrice`
- `salvageRecovery = unsoldUnits * salvageValue`
- `productionCost = Q * variableCost`
- `netContribution = salesRevenue + salvageRecovery - productionCost`
  - Identity check: `netContribution === unitsSold * (sellingPrice - variableCost) - unsoldUnits * (variableCost - salvageValue)`
- `stockoutOpportunityCost = lostSalesUnits * Math.max(0, sellingPrice - variableCost)` (tracked separately, never deducted a second time from `netContribution`).

### Exact Discrete Demand Distribution
- Over integer demands $d \in [0, D_{\max}]$ where $D_{\max} = \max(20, \lceil \mu + 4\sigma \rceil, Q + 10)$:
  - Weight $w(d) = \exp\left(-\frac{(d - \mu)^2}{2\sigma^2}\right)$, normalized to $p(d) = w(d) / \sum_{k=0}^{D_{\max}} w(k)$ so $\sum p(d) = 1$.
- For any candidate bake quantity $Q$:
  - Exact expected units sold, expected waste, expected lost sales, expected revenue, expected salvage, expected net contribution, stockout probability $P(D > Q)$, and waste probability $P(D < Q)$ are computed by direct summation over all $d$.
- **Critical Fractile & Recommended Quantity:**
  - $C_u = \max(0, P - C)$, $C_o = \max(0, C - S)$.
  - When $P \le C$ (negative or zero unit margin): optimal bake quantity is `0` (do not bake an item that loses money on every unit sold!).
  - When $C_u > 0$ and $C_o = 0$: critical fractile is `1.0` (cap at high percentile `0.95` to avoid infinite bake).
  - Otherwise $CR = C_u / (C_u + C_o)$.
  - Target quantile by `riskTolerance`:
    - `profit-optimal`: $q = CR$ (matches discrete argmax of expected net contribution!)
    - `conservative`: $q = \min(CR, 0.55)$
    - `high-availability`: $q = \max(CR, 0.85)$
  - Recommended quantity $Q_{\text{rec}}$ is the smallest integer $Q$ with cumulative probability $\sum_{d=0}^Q p(d) \ge q$.

### 3-Quantity × 3-Scenario Proof Table
Evaluates three distinct bake plans (`Conservative`, `Recommended`, `Aggressive`) against three named demand scenarios with explicit probabilities summing to `100%`:
- **Low demand (25%):** `Math.max(0, Math.round(mean - 1.15 * std))`
- **Base demand (50%):** `Math.max(0, Math.round(mean))`
- **High demand (25%):** `Math.max(0, Math.round(mean + 1.15 * std))`

## 6. Limitations
- **Synthetic history:** Does not represent any real bakery's POS records.
- **No external context modeled automatically:** Weather swings, local holidays, catering pre-orders, and competing promotions must be tracked separately before real-world use.
- **Fixed labor/oven overhead excluded:** Only per-unit variable costs and salvage are included; batch-size tray constraints (e.g., trays of 12) should be applied when translating $Q$ into production sheets.
