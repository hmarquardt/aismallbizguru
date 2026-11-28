# Methodology, Synthetic Contracts, Scope Reconciliation & Economics: OBOPOA-004 (The Landscaper)

> Source-only documentation. Not published to `dist/`.

## 1. Evidence State & Differentiation from OBOPOA-001 (The Plumber)

- **Evidence level:** `synthetic-test` (reproducible deterministic browser rules evaluated against 4 fictional recurring properties and 10 ground-truth synthetic visit fixtures, including an observable failure/abstention case).
- **Not live AI inference:** All parsing, scope matching, and discrepancy detection run deterministically in `reconciler.js`. Zero network requests, zero cookies/storage, zero customer messaging, zero invoicing, and zero chemical mixing or pesticide application advice.
- **How this differs from The Plumber:** Instead of a one-off break-fix report, this artifact models **recurring property maintenance agreements** across multiple visits and reconciles unstructured crew notes against contracted scope and authorized add-ons to separate:
  1. Completed work vs. missed / partial / weather-interrupted work.
  2. Contracted recurring scope vs. authorized add-ons vs. unapproved extra work.
  3. On-site observations vs. future-tense recommendations (never recorded as performed).
  4. Unresolved blocking discrepancies vs. verified staff-resolved visit records.

## 2. Canonical Tasks (`CANONICAL_TASKS`) & Four Fictional Properties (`SYNTHETIC_PROPERTIES`)

- **Canonical tasks:** `mowing`, `edging`, `bed-weeding`, `blowing`, `debris-cleanup`, `shrub-pruning`, `mulch-refresh`, `fertilization` (chemical-regulated), `pesticide-treatment` (chemical-regulated), `aeration`, `irrigation-repair`.
- **Fictional properties (each with recurring contract scope, authorized add-ons for the active visit, 3 historical visits in a recurring ledger, and 1 active editable visit):**
  1. `maple-court` — **Maple Court Townhomes HOA (Synthetic)** (`PLAN-SYN-101`): Weekly mowing, edging, bed-weeding, blowing; authorized add-on `shrub-pruning` (`WO-SYN-412`). Active visit `VIS-MC-04`: clean completion + authorized pruning + drainage observation + future mulch recommendation (zero blocking discrepancies).
  2. `oakridge-medical` — **Oakridge Medical Plaza (Synthetic)** (`PLAN-SYN-204`): Bi-weekly mowing, edging, bed-weeding, blowing, debris-cleanup; no authorized add-ons. Active visit `VIS-OM-04`: rainstorm weather interruption + locked east courtyard gate + missed rear mowing/weeding/blowing + future sprinkler inspection recommendation (blocking holds: `missed-scoped-tasks`, `partial-completion`, `weather-interruption`, `inaccessible-area`).
  3. `cedar-creek-hoa` — **Cedar Creek Cottages (Synthetic)** (`PLAN-SYN-309`, organic-only turf contract — no chemicals authorized): Weekly mowing, edging, blowing; no authorized add-ons. Active visit `VIS-CC-04`: crew reports spreading granular weed-and-feed fertilizer (`unapproved-addon` + `unapproved-chemical`), quotes `$145` to resident (`unauthorized-pricing`), and claims "finished all work on site" while also noting "skipped the south strip behind the fence" (`contradiction`).
  4. `birch-lane` — **Birch Lane Retail Strip (Synthetic)** (`PLAN-SYN-418`): Monthly mowing, edging, bed-weeding, blowing, mulch-refresh; no authorized add-ons. Active visit `VIS-BL-04`: sparse ambiguous text message without confirmed site/visit reference, mentions unapproved bush trimming, leaves scoped tasks missing, and mentions mulch in uncertain future tense (`unverified-identity`, `missed-scoped-tasks`, `unapproved-addon`, `incomplete-note`).

## 3. Deterministic Extraction & Scope Reconciliation (`reconcileVisitNote`)

- Splits crew notes into clauses/sentences and classifies each clause conservatively:
  - **Future/proposed markers** (`recommend`, `should`, `next visit`, `next month`, `might come back`, `suggest`, `quote`, `estimate`, `propose`, `if weather holds`) → routed strictly to `recommendations` / `followUps` and NEVER to `completedWork`.
  - **Negative / missed / skipped markers** (`did not`, `didn't`, `skipped`, `missed`, `unable to`, `could not`, `couldn't`, `rain forced`, `stopped halfway`, `locked gate`, `inaccessible`, `left unfinished`) → routed strictly to `notCompleted` and NEVER to `completedWork`.
  - **Observation markers** (`noticed`, `observed`, `pooling`, `cracked`, `standing water`, `weeds looked bad`, `brown patches`, `drainage`) → routed to `observations`.
  - **Completed markers** (explicit past-tense completion verbs without negation or future modal: `mowed`, `edged`, `weeded`, `blew`, `cleared`, `pruned`, `trimmed`, `spread`, `applied`, `finished`, `completed`, `mulched`) → routed to `completedWork`.
- **Scope-comparison matrix (`scopeMatrix`):**
  - Every task in `property.contractScope` appears as `in-scope-completed`, `in-scope-partial`, `in-scope-missed`, or `contradictory`.
  - Every task in `property.authorizedAddons` appears as `authorized-addon-completed` or `authorized-addon-missed`.
  - Any extra task reported as completed outside scope & authorized add-ons appears as `unapproved-addon` (never inferred as authorized!).
  - Any task mentioned only as future recommendation appears as `out-of-scope-proposed` (never reported as performed!).
- **Blocking discrepancies (`blockingDiscrepancies`):**
  - Every blocking discrepancy (`missed-scoped-tasks`, `partial-completion`, `weather-interruption`, `inaccessible-area`, `unapproved-addon`, `unapproved-chemical`, `unauthorized-pricing`, `contradiction`, `unverified-identity`) carries explicit `allowedResolutions` (actionable office steps, not rubber-stamp acknowledgement).
  - Local approval stays **blocked** until every active blocking discrepancy has a verified resolution selected AND both review checkboxes are checked. Any edit to the crew note, resolutions, or draft revokes approval immediately.

## 4. Reproducible Synthetic Evaluation Suite (`SYNTHETIC_EVAL_FIXTURES` — 10 cases)

- Evaluates `reconcileVisitNote` live against 10 labeled fixtures (`EVAL-L01`..`EVAL-L10`):
  - `EVAL-L01`: Clean full completion + authorized add-on + future recommendation (no false completion of proposed mulch).
  - `EVAL-L02`: Weather interruption & partial completion.
  - `EVAL-L03`: Locked gate / inaccessible area.
  - `EVAL-L04`: Unapproved fertilization / chemical mention (regulated hold, zero mixing advice).
  - `EVAL-L05`: Unauthorized crew pricing claim (`$145`).
  - `EVAL-L06`: Direct contradiction ("finished all work" + "skipped back strip").
  - `EVAL-L07`: Future-tense proposed shrub pruning (must NOT appear in `completedWork`).
  - `EVAL-L08`: Missing property/visit identity + sparse note.
  - `EVAL-L09`: XSS/HTML injection string inside crew note (inert via `textContent`, zero execution).
  - `EVAL-L10`: **Deliberate observable rule limitation** — terse shorthand idiom (`"Took care of the usual front side, left the rest for Marco's truck next week"`) with no explicit task nouns (`mowing`/`edging`), causing deterministic rules to miss implied partial tasks and abstain/flag all contracted tasks as unverified (honest false negative demonstrating why synthetic pass rates ≠ field accuracy).

## 5. Operations Economics Calculator (`calculateOperationsEconomics`)

Differentiates **office documentation/reconciliation savings** from **on-site field service duration** and **exception resolution time** (both field service and exception handling stay strictly unchanged between baseline and assisted workflows — zero double-counting and zero imaginary crew-speedup claims).

- **Inputs (`ECON_INPUT_SPECS`):**
  - `activeProperties` (`1..1000` int, default `38`)
  - `visitsPerPropertyPerMonth` (`1..12`, default `4`)
  - `fieldServiceMinutesPerVisit` (`5..480`, default `45`)
  - `manualDocMinutesPerVisit` (`1..60`, default `9.5`)
  - `assistedReviewMinutesPerVisit` (`0.5..60`, default `3.2`)
  - `exceptionRatePercent` (`0..100`, default `22`)
  - `exceptionHandlingMinutes` (`0..120`, default `11.0`)
  - `officeHourlyRate` (`15..250`, default `34`)
  - `setupHours` (`0..300`, default `24`)
  - `monthlyPlatformFee` (`0..3000`, default `75`)
  - `monthlyOverheadHours` (`0..60`, default `3.0`)
- **Formulas:**
  - `monthlyVisits = activeProperties * visitsPerPropertyPerMonth`
  - `fieldServiceHours = (monthlyVisits * fieldServiceMinutesPerVisit) / 60` (unchanged)
  - `exceptionHours = (monthlyVisits * (exceptionRatePercent / 100) * exceptionHandlingMinutes) / 60` (unchanged)
  - `baselineDocHours = (monthlyVisits * manualDocMinutesPerVisit) / 60`
  - `assistedDocHours = (monthlyVisits * assistedReviewMinutesPerVisit) / 60`
  - `grossMonthlyDocHoursSaved = baselineDocHours - assistedDocHours`
  - `netMonthlyHoursSaved = grossMonthlyDocHoursSaved - monthlyOverheadHours`
  - `monthlyLaborSavings = grossMonthlyDocHoursSaved * officeHourlyRate`
  - `monthlyOperatingTotal = monthlyPlatformFee + monthlyOverheadHours * officeHourlyRate`
  - `monthlyNetBenefit = monthlyLaborSavings - monthlyOperatingTotal`
  - `setupCost = setupHours * officeHourlyRate`
  - `firstYearTotalCost = setupCost + 12 * monthlyOperatingTotal`
  - `firstYearNetValue = 12 * monthlyNetBenefit - setupCost`
  - `paybackMonths = monthlyNetBenefit > 0 ? (setupCost === 0 ? 0 : setupCost / monthlyNetBenefit) : null`
  - `unitDocSavingsUsd = ((manualDocMinutesPerVisit - assistedReviewMinutesPerVisit) / 60) * officeHourlyRate`
  - `breakEvenMonthlyVisits = unitDocSavingsUsd > 0 ? Math.ceil((firstYearTotalCost / 12) / unitDocSavingsUsd) : null`
- **Illustrative Presets (`ECON_PRESETS`):**
  1. `mid-size-crew` (default): `38` props × `4` visits = `152` visits/mo → `+$3,571.68` Year 1 net, `2.2` mo payback (`positive`).
  2. `seasonal-peak`: `65` props × `4` visits = `260` visits/mo → `+$6,309.60` Year 1 net, `1.4` mo payback (`positive`).
  3. `solo-low-volume` (negative-ROI counterexample): `12` props × `2` visits = `24` visits/mo → `-$1,607.20` Year 1 net, `paybackMonths: null` (`negative`).
