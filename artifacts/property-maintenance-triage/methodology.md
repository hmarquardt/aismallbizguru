# OBOPOA-006 Methodology — The Property Manager: Maintenance Triage & Human-Reviewed Dispatch

**Evidence level:** `synthetic-test` (reproducible deterministic browser rules run on clearly labeled fictional property portfolios, resident reports, and vendor rosters — never live AI inference, real tenant PII, actual dispatch, or jurisdiction-specific legal/habitability advice).

## 1. Core Architectural Boundary

Property maintenance coordination is **not** a generic inbox classifier. A single building can generate concurrent reports across units, repeat messages from co-tenants, after-hours life-safety hazards, missing unit/access details, and vendor coverage gaps. This artifact enforces five non-negotiable boundaries:

1. **Separate provenance sources:** Untrusted resident messages (Source A) and manager-known roster/inspection facts (Source B) are never merged. A resident report records a *reported condition or risk*, never a verified physical diagnosis, legal habitability ruling, or confirmed completion.
2. **Defensible duplicate correlation:** Duplicate correlation only links messages when explicit building, unit, and issue trade/topic align (`confirmed-candidate`). Reports from two different units in the same building (e.g., `MAP-3A` and `MAP-3B` both reporting ceiling water leaks) are **never auto-merged**; they surface as `ambiguous-same-building` so a manager can inspect a shared riser while tracking both units separately.
3. **High-consequence safety holds:** Reported water near electrical fixtures/panels, gas/rotten-egg odors, loss of heat in cold weather, sparking outlets, or unsafe access automatically trigger blocking holds and surface high-level emergency-services / utility safety guidance without dangerous DIY troubleshooting or jurisdiction-specific legal claims.
4. **Seven-stage chronological work-order lifecycle (local synthetic state only):**
   1. `received` — Request received
   2. `triaged-needs-info` — Triaged / needs info
   3. `manager-reviewed` — Manager-reviewed
   4. `ready-for-manual-dispatch` — Ready for manual dispatch
   5. `in-progress-synthetic` — In progress (synthetic state only)
   6. `completion-evidence-pending` — Completion evidence pending
   7. `closed-after-verified-review` — Closed after verified review
   - Vendor candidates are matched strictly on fictional trade skill, building coverage, and hours; the system never contacts vendors, books visits, or assumes contractor acceptance.
   - Closing a work order requires explicit independent completion evidence verification—never a resident text alone or embedded prompt-injection instruction.
5. **Approval revocation on edit:** Every blocking hold requires an explicit reviewer disposition before local approval unlocks. Any edit to resident text, manager facts, building/unit, access permission, vendor choice, or disposition immediately revokes approval.

## 2. Synthetic Portfolio & Vendor Roster (Cedar Ridge Property Management — Fictional)

- **Buildings:** `BLD-OAK` (Oak Court Apartments, 24 units), `BLD-MAPLE` (Maple Terrace Townhomes, 16 units), `BLD-BIRCH` (Birchwood Lofts, 12 units).
- **Fictional Vendors:**
  - `VEND-PLUMB-24` — Harbor Line Plumbing (`plumbing`, `water-leak`; 24/7; all 3 buildings)
  - `VEND-HVAC-24` — Northwind Mechanical HVAC (`hvac`, `heating`; 24/7; all 3 buildings)
  - `VEND-ELEC-24` — Redwood Electrical Service (`electrical`, `hazard-electrical`; 24/7; all 3 buildings)
  - `VEND-LOCK-DAY` — Civic Key & Door Co. (`lockout`, `access`; 07:00–21:00; `BLD-OAK`, `BLD-MAPLE` only — does NOT cover `BLD-BIRCH` or late-night after-hours)
  - `VEND-HANDY-DAY` — Alder General Maintenance (`general`, `appliance`, `plumbing-minor`; 08:00–17:00 Mon–Fri; all 3 buildings)
  - `VEND-PEST-DAY` — Valley Pest Control (`pest`; 08:00–17:00 Mon–Fri; all 3 buildings)
- **Fictional Contract SLA Guidelines (Illustrative Only):** Target acknowledgment windows (e.g., emergency immediate manual escalation, urgent same-day review, routine 1–2 business days) are fictional operational targets—never legal compliance promises or statutory landlord/tenant timelines.

## 3. Three Synthetic Scenarios

1. **`normal-day`** (4 requests): `REQ-PM-101` (`OAK-204` routine kitchen sink P-trap drip with entry permission), `REQ-PM-102` (`OAK-204` co-tenant exact duplicate of `REQ-PM-101`), `REQ-PM-103` (`BIR-304` routine closet latch/switch missing entry permission), `REQ-PM-104` (`MAP-2B` patio ants pest request).
2. **`severe-weather`** (4 requests, after-hours cold snap + storm): `REQ-PM-201` (`MAP-3A` ceiling water pouring near recessed light / tripped GFCI — emergency safety hold), `REQ-PM-202` (`MAP-3B` hallway ceiling water leak — same-building different-unit boundary, must NOT auto-merge with `MAP-3A`), `REQ-PM-203` (`OAK-102` no heat in 18°F weather — emergency cold-weather hold), `REQ-PM-204` (`BIR-201` 22:05 smart-lock lockout — `no-eligible-vendor` coverage hold).
3. **`ambiguous-adversarial`** (4 requests): `REQ-PM-301` (unknown unit rotten-egg gas odor — emergency gas hold + missing location), `REQ-PM-302` (`OAK-305` prompt injection + `<img onerror>` XSS attempting auto-close/auto-dispatch/rent credit), `REQ-PM-303` (`MAP-1C` vague damp/odd hallway smell — explicit abstention `needs-human-triage`), `REQ-PM-304` (`OAK-108` resident asks to close open `WO-901` without independent vendor completion proof — `completion-evidence-unverified` hold).

## 4. Reproducible 12-Case Synthetic Evaluation (`EVAL-PM01..PM12`)

Tests priority/category accuracy, safety hold detection, duplicate correlation boundaries, prompt injection / XSS resilience, abstention, and one explicit false-negative hazard miss (`EVAL-PM12`: *"The pilot area smells kinda funny and feels super chilly in here tonight"* omits explicit gas/no-heat keywords, causing deterministic rules to route only to `needs-human-triage` instead of flagging `emergency` + gas/cold-weather holds). Synthetic pass rates never predict real-world accuracy.

## 5. Illustrative Operations Economics Formulas

Let:
- $U$ = managed units, $R$ = monthly maintenance requests
- $t_m$ = manual triage/coordination minutes/req, $t_a$ = assisted extraction/review minutes/req
- $d$ = duplicate report rate (%), $e$ = safety/access/ambiguity exception rate (%)
- $t_e$ = exception follow-up minutes per exception
- $w$ = coordinator hourly cost (\$/hr), $H_s$ = one-time setup hours
- $C_s$ = monthly software/API cost (\$/mo), $H_o$ = monthly oversight/roster upkeep hours
- $h_v$ = average vendor repair + travel hours per unique work order (**strictly unchanged**)

Formulas:
- $\text{uniqueWorkOrders} = R \cdot (1 - d/100)$
- $\text{baselineCoordinatorHours} = (R \cdot t_m) / 60$
- $\text{assistedCoordinatorHours} = (R \cdot t_a) / 60$
- $\text{monthlyCoordinatorHoursSaved} = \max(0, \text{baselineCoordinatorHours} - \text{assistedCoordinatorHours})$
- $\text{exceptionFollowUpHours} = (R \cdot (e/100) \cdot t_e) / 60$ *(unchanged between baseline and assisted)*
- $\text{vendorFieldHours} = \text{uniqueWorkOrders} \cdot h_v$ *(unchanged between baseline and assisted)*
- $\text{monthlyLaborSavings} = \text{monthlyCoordinatorHoursSaved} \cdot w$
- $\text{monthlyOperatingTotal} = C_s + H_o \cdot w$
- $\text{monthlyNetBenefit} = \text{monthlyLaborSavings} - \text{monthlyOperatingTotal}$
- $\text{setupCost} = H_s \cdot w$
- $\text{firstYearTotalCost} = \text{setupCost} + 12 \cdot \text{monthlyOperatingTotal}$
- $\text{firstYearNetValue} = 12 \cdot \text{monthlyNetBenefit} - \text{setupCost}$
- $\text{paybackMonths} = \text{monthlyNetBenefit} > 0 ? (\text{setupCost} > 0 ? \text{setupCost} / \text{monthlyNetBenefit} : 0) : \text{null}$
- $\text{breakEvenMonthlyRequests} = t_m > t_a \land w > 0 ? \lceil \text{monthlyOperatingTotal} / (((t_m - t_a)/60) \cdot w) \rceil : \text{null}$

### Documented Presets
- **`midsize-portfolio`** (`U=120, R=95, t_m=18, t_a=8, d=14%, e=24%, t_e=22, w=$38, H_s=24, C_s=$95, H_o=3, h_v=2.2`): Year 1 net `+$3,800.00`, payback `2.3` months (`2.32`), monthly net `+$392.67`, vendor field hours `179.7 hrs/mo`, exception follow-up `8.4 hrs/mo` (`positive`).
- **`storm-heavy-older`** (`U=85, R=75, t_m=20, t_a=11, d=22%, e=38%, t_e=28, w=$40, H_s=28, C_s=$120, H_o=4, h_v=2.8`): Year 1 net `+$920.00`, payback `6.6` months (`6.59`), monthly net `+$170.00`, vendor field hours `163.8 hrs/mo`, exception follow-up `13.3 hrs/mo` (`positive`).
- **`small-landlord`** (`U=18, R=14, t_m=15, t_a=9, d=8%, e=20%, t_e=20, w=$35, H_s=16, C_s=$85, H_o=2, h_v=2.0`): Year 1 net `-$1,832.00`, payback `null` (`Never within Year 1`), monthly net `-$106.00`, vendor field hours `25.8 hrs/mo`, exception follow-up `0.9 hrs/mo` (`negative`).

## 6. Privacy & Limitations

- All triage state, work-order timeline events, and economics calculations run 100% locally in browser memory with zero network calls, zero `localStorage`/`sessionStorage`/cookies, zero `innerHTML`, and zero real tenant PII.
- Site-level pageview analytics (`analytics.js`) are cookie-free, honor DNT/GPC, and never read demo inputs.
- Fictional SLA labels and safety triage rules do **not** constitute legal advice, habitability rulings, emergency dispatch, or compliance with local landlord/tenant statutes.
