# Artifact Analytics Readiness & Reporting Guide

AI Small Business Guru uses the self-hosted [`analytics.js`](../analytics.js) client posting to the existing CFLab Analytics collector (`https://analytics.aismallbizguru.com/collect`, Site `as_4YsDnNOcpAQq4l1ARNY2pl`). This repository authors or loads no third-party tracking scripts, sets no cookies or persistent visitor identifiers, and creates no new D1 tables. The Cloudflare zone also injects its own Web Analytics beacon, which is intentionally enabled as a supplementary collector; see [Cloudflare Web Analytics](#cloudflare-web-analytics-supplementary-intentional).

## Event Taxonomy (Strictly Allowlisted)

Every custom event is validated at a single centralized entrypoint in `analytics.js` against hardcoded allowlists matching CFLab's collector limits (`<= 10` flat props, key pattern `^[a-zA-Z][a-zA-Z0-9_.-]{0,39}$`, strings `<= 200` chars, JSON `<= 2 KiB`, `<= 100` event names per Site).

| Event name | Trigger | Allowlisted properties | Notes |
| --- | --- | --- | --- |
| `pageview` | Automatic once per page load | _(none — pathname, referrer host, UTM sent at top level)_ | Covers `/artifacts` and all 10 `/artifacts/<slug>` routes. Records session-scoped `last_artifact` in `sessionStorage` (30-min TTL). |
| `artifact_catalog_click` | Explicit click on a link to `/artifacts/<slug>` | `artifact` (known slug), `placement` (`catalog` \| `related` \| `nav` \| `page`) | Never fires on page load or self-links. |
| `artifact_interaction` | Explicit, meaningful user action inside an artifact | `artifact` (known slug), `action` (`calculator_run` \| `scenario_select` \| `demo_run` \| `fixture_select` \| `review_approve` \| `validation_run` \| `example_generate` \| `copy_result`), optional `mode` (`calculator` \| `simulator` \| `workflow` \| `economics` \| `auditor` \| `effort` \| `prompt-builder`) | Never fires on keystrokes, sliders, blur, checkboxes, or disabled buttons. Coalesced within 300ms to prevent double-counting. |
| `contact_cta_click` | Click on `/contact` or `mailto:` link | `method` (`form` \| `email`), `placement`, optional `source_artifact` (when clicked from an artifact page) | Remains the single canonical contact-intent event (no duplicate contact event). `mailto:` clicks cannot confirm email delivery. |
| `live_app_click` | Click from portfolio or case study to live product | `project`, `placement` | Existing portfolio metric (unchanged). |
| `contact_submit` | Fired by `contact.js` ONLY after `/api/contact` returns HTTP 200 `{ ok: true }` | `category`, optional `source_artifact` (auto-attached from 30-min `sessionStorage` last-artifact attribution) | Never fires on validation error, 403, or 502; never sends inquiry text or contact details. |

## Privacy & Data Boundaries

- **Zero user content in analytics:** No input text, numbers entered into calculators, customer/property/vehicle names, pasted JSON-LD, synthetic fixture text, or raw query strings ever leave the browser.
- **DNT & GPC honored everywhere:** When `navigator.doNotTrack === "1"` or `navigator.globalPrivacyControl === true`, every network request and `sessionStorage` read/write is suppressed.
- **Session-scoped attribution only:** Both `aismallbizguru.analytics.session` and `aismallbizguru.analytics.last_artifact` live in `sessionStorage` only and expire after 30 minutes of inactivity. Attribution is **last-touch within the current browser tab/session** and does not survive tab closure or cross-device visits.
- **Raw retention:** CFLab retains raw `analytics_events` rows for **90 days** (`raw_retention_days = 90`).

## Cloudflare Web Analytics (supplementary, intentional)

The `aismallbizguru.com` zone injects Cloudflare Web Analytics into HTML responses: `https://static.cloudflareinsights.com/beacon.min.js` loads as a module and reports to the same-origin `/cdn-cgi/rum` endpoint, with `https://cloudflareinsights.com/cdn-cgi/rum` as the documented cross-origin fallback. It is added at the edge and is not authored, referenced, or configurable from this repository.

Cloudflare Web Analytics is **intentionally enabled** by the owner. It complements CFLab and does not replace it:

| Collector | Role | What it covers |
| --- | --- | --- |
| CFLab Analytics (`as_4YsDnNOcpAQq4l1ARNY2pl`) | Primary | Canonical product analytics: pageviews, artifact interactions, contact intent, UTM attribution, and every figure in this guide |
| Cloudflare Web Analytics | Supplementary | Zone-level page-load performance and navigation telemetry; never a source for the reports in this guide |

- **Boundary:** the beacon receives no artifact input, prompt text, contact-form content, or UTM parameters from this site's code, and it sets no cookies. It reports page URL, navigation timing, and browser/device metadata to Cloudflare.
- **CSP:** `site-worker.mjs` permits both collectors with explicit hosts — `script-src` includes `https://static.cloudflareinsights.com` and `connect-src` includes `https://cloudflareinsights.com` — so the policy blocks neither collector and allows no other script or connect host.
- **No remediation implied:** keeping the beacon is the documented configuration. Nothing in this guide requires disabling it, and the publishing registry records CFLab as the primary provider with Cloudflare Web Analytics as a supplementary collector.

## Running the Reproducible Read-Only Report

With authorized Cloudflare/Wrangler read-only access to `cflab-analytics`:

```sh
npm run analytics:report -- --from 2026-11-01 --to 2026-11-30 --annotation "Post-instrumentation release"
```

Pass `--json` for machine-readable output or `--fixture <path>` to run deterministically against a saved JSON snapshot. By default, `npm run analytics:report` excludes the production verification campaign `editorial-launch-verification` and any downstream rows from its verification sessions (while leaving the underlying D1 rows intact for audit; pass `--include-verification` for an unfiltered audit view). For editorial article reporting queries, see [`docs/editorial/analytics.md`](editorial/analytics.md).

## Minimum Evidence Before Revising Editorial / X Cadence

- **Do not compare pre- vs. post-instrumentation `artifact_interaction` counts directly** (pre-release history has zero interaction events because they were not instrumented).
- **Recommended primary metrics:**
  1. Distinct artifact sessions by acquisition channel (`x_referrer_only`, `x_referrer_with_utm`, `x_utm_referrer_stripped`, `direct_or_stripped_referrer`).
  2. Artifact engagement rate (`engaged_sessions / artifact_sessions`, never `events / pageviews`).
  3. Artifact-to-contact intent rate (`artifact_contact_form_sessions / artifact_sessions`) and confirmed `contact_submit` count.
- **Minimum sample before drawing cadence conclusions:** Wait for at least **3–4 weeks** of post-instrumentation data and at least **30–50 distinct sessions per tested artifact** (or **>= 150 total artifact sessions** across tagged X posts) before shifting topic mix or cadence; treat small-`n` ratios as directional noise only.
