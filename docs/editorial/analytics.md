# Editorial Analytics Reporting Guide

Read-only SQL procedures for measuring AI Small Business Guru editorial performance in the existing CFLab Analytics D1 database (`cflab-analytics`, binding `ANALYTICS`, Site `as_4YsDnNOcpAQq4l1ARNY2pl`).

No new tracking scripts, cookies, D1 tables, or synthetic production inquiries are introduced. For Artifact Library reporting, see [`docs/artifact-analytics.md`](../artifact-analytics.md).

## Verification-Traffic Exclusion Policy

Production launch verification generated tagged telemetry under `utm_campaign = 'editorial-launch-verification'` (including subsequent in-session navigation to `/artifacts/...` and `/contact` where the query string is no longer present).

- **Audit preservation:** Do **not** delete or modify rows in `analytics_events`. Verification records stay in D1 for release audit within the normal 90-day raw retention window.
- **Audience reporting exclusion:** Every audience-performance query below excludes both:
  1. Rows where `utm_campaign = 'editorial-launch-verification'`, and
  2. All rows belonging to any `session_id` that carried `utm_campaign = 'editorial-launch-verification'` (so downstream artifact or contact hits from a QA verification session are also excluded).

## Running Read-Only Queries

All queries below are strictly read-only `SELECT` statements executed with authorized read-only Cloudflare/Wrangler access:

```sh
npx wrangler d1 execute ANALYTICS --remote \
  --config ../aismallbizguru-cflab/wrangler.analytics.jsonc \
  --command "<SQL FROM BELOW>"
```

Pass `--json` for machine-readable output. To scope a query to a UTC date range, uncomment the `site_day` filter inside the `audience_events` CTE (for example, `AND site_day >= '2026-12-07' AND site_day <= '2026-12-31'`).

## 1. Article Pageviews

Counts pageviews and distinct anonymous sessions for `/articles` and each `/articles/<slug>` path.

```sql
WITH site AS (
  SELECT id FROM analytics_sites WHERE public_id = 'as_4YsDnNOcpAQq4l1ARNY2pl'
),
verification_sessions AS (
  SELECT DISTINCT session_id
  FROM analytics_events
  WHERE site_id = (SELECT id FROM site)
    AND utm_campaign = 'editorial-launch-verification'
    AND session_id IS NOT NULL
),
audience_events AS (
  SELECT *
  FROM analytics_events
  WHERE site_id = (SELECT id FROM site)
    AND COALESCE(utm_campaign, '') != 'editorial-launch-verification'
    AND (session_id IS NULL OR session_id NOT IN (SELECT session_id FROM verification_sessions))
    -- AND site_day >= '2026-12-07' AND site_day <= '2026-12-31'
)
SELECT
  pathname,
  COUNT(*) AS pageviews,
  COUNT(DISTINCT session_id) AS sessions
FROM audience_events
WHERE event_kind = 'pageview'
  AND (pathname = '/articles' OR pathname LIKE '/articles/%')
GROUP BY pathname
ORDER BY sessions DESC, pageviews DESC, pathname ASC;
```

## 2. Reading Engagement

Compares distinct article pageview sessions with distinct sessions that fired `article_engaged` on the same article path.

```sql
WITH site AS (
  SELECT id FROM analytics_sites WHERE public_id = 'as_4YsDnNOcpAQq4l1ARNY2pl'
),
verification_sessions AS (
  SELECT DISTINCT session_id
  FROM analytics_events
  WHERE site_id = (SELECT id FROM site)
    AND utm_campaign = 'editorial-launch-verification'
    AND session_id IS NOT NULL
),
audience_events AS (
  SELECT *
  FROM analytics_events
  WHERE site_id = (SELECT id FROM site)
    AND COALESCE(utm_campaign, '') != 'editorial-launch-verification'
    AND (session_id IS NULL OR session_id NOT IN (SELECT session_id FROM verification_sessions))
    -- AND site_day >= '2026-12-07' AND site_day <= '2026-12-31'
),
article_views AS (
  SELECT pathname, COUNT(DISTINCT session_id) AS view_sessions
  FROM audience_events
  WHERE event_kind = 'pageview' AND pathname LIKE '/articles/%'
  GROUP BY pathname
),
article_engaged AS (
  SELECT pathname, COUNT(DISTINCT session_id) AS engaged_sessions
  FROM audience_events
  WHERE event_kind = 'event' AND event_name = 'article_engaged' AND pathname LIKE '/articles/%'
  GROUP BY pathname
)
SELECT
  v.pathname,
  v.view_sessions,
  COALESCE(e.engaged_sessions, 0) AS engaged_sessions,
  CASE
    WHEN v.view_sessions > 0 THEN ROUND(100.0 * COALESCE(e.engaged_sessions, 0) / v.view_sessions, 1)
    ELSE NULL
  END AS engagement_rate_pct
FROM article_views v
LEFT JOIN article_engaged e ON e.pathname = v.pathname
ORDER BY v.view_sessions DESC, v.pathname ASC;
```

## 3. Traffic by Source and Campaign

Breaks down article pageviews and distinct sessions by UTM tags and referrer host. Note that the CFLab Analytics dashboard aggregates by `utm_source`, `utm_medium`, and `utm_campaign`, while raw D1 also retains `utm_content` and `utm_term`.

```sql
WITH site AS (
  SELECT id FROM analytics_sites WHERE public_id = 'as_4YsDnNOcpAQq4l1ARNY2pl'
),
verification_sessions AS (
  SELECT DISTINCT session_id
  FROM analytics_events
  WHERE site_id = (SELECT id FROM site)
    AND utm_campaign = 'editorial-launch-verification'
    AND session_id IS NOT NULL
),
audience_events AS (
  SELECT *
  FROM analytics_events
  WHERE site_id = (SELECT id FROM site)
    AND COALESCE(utm_campaign, '') != 'editorial-launch-verification'
    AND (session_id IS NULL OR session_id NOT IN (SELECT session_id FROM verification_sessions))
    -- AND site_day >= '2026-12-07' AND site_day <= '2026-12-31'
)
SELECT
  pathname,
  COALESCE(utm_source, '(none)') AS utm_source,
  COALESCE(utm_medium, '(none)') AS utm_medium,
  COALESCE(utm_campaign, '(none)') AS utm_campaign,
  COALESCE(utm_content, '(none)') AS utm_content,
  COALESCE(referrer_host, '(direct/stripped)') AS referrer_host,
  COUNT(*) AS pageviews,
  COUNT(DISTINCT session_id) AS sessions
FROM audience_events
WHERE event_kind = 'pageview'
  AND (pathname = '/articles' OR pathname LIKE '/articles/%')
GROUP BY pathname, utm_source, utm_medium, utm_campaign, utm_content, referrer_host
ORDER BY sessions DESC, pageviews DESC, pathname ASC;
```

## 4. Article-to-Artifact Navigation

Counts `artifact_catalog_click` events fired from article pages, grouped by source article path and destination artifact slug (`props.artifact`).

```sql
WITH site AS (
  SELECT id FROM analytics_sites WHERE public_id = 'as_4YsDnNOcpAQq4l1ARNY2pl'
),
verification_sessions AS (
  SELECT DISTINCT session_id
  FROM analytics_events
  WHERE site_id = (SELECT id FROM site)
    AND utm_campaign = 'editorial-launch-verification'
    AND session_id IS NOT NULL
),
audience_events AS (
  SELECT *
  FROM analytics_events
  WHERE site_id = (SELECT id FROM site)
    AND COALESCE(utm_campaign, '') != 'editorial-launch-verification'
    AND (session_id IS NULL OR session_id NOT IN (SELECT session_id FROM verification_sessions))
    -- AND site_day >= '2026-12-07' AND site_day <= '2026-12-31'
)
SELECT
  pathname AS article_path,
  json_extract(props_json, '$.artifact') AS target_artifact,
  json_extract(props_json, '$.placement') AS placement,
  COUNT(*) AS clicks,
  COUNT(DISTINCT session_id) AS sessions
FROM audience_events
WHERE event_kind = 'event'
  AND event_name = 'artifact_catalog_click'
  AND pathname LIKE '/articles/%'
GROUP BY pathname, target_artifact, placement
ORDER BY sessions DESC, clicks DESC, article_path ASC;
```

## 5. Article-to-Contact Navigation

Counts `contact_cta_click` events fired from article pages, separating `/contact` form links (`method = 'form'`) from `mailto:` links (`method = 'email'`).

```sql
WITH site AS (
  SELECT id FROM analytics_sites WHERE public_id = 'as_4YsDnNOcpAQq4l1ARNY2pl'
),
verification_sessions AS (
  SELECT DISTINCT session_id
  FROM analytics_events
  WHERE site_id = (SELECT id FROM site)
    AND utm_campaign = 'editorial-launch-verification'
    AND session_id IS NOT NULL
),
audience_events AS (
  SELECT *
  FROM analytics_events
  WHERE site_id = (SELECT id FROM site)
    AND COALESCE(utm_campaign, '') != 'editorial-launch-verification'
    AND (session_id IS NULL OR session_id NOT IN (SELECT session_id FROM verification_sessions))
    -- AND site_day >= '2026-12-07' AND site_day <= '2026-12-31'
)
SELECT
  pathname AS article_path,
  json_extract(props_json, '$.method') AS method,
  json_extract(props_json, '$.placement') AS placement,
  COUNT(*) AS clicks,
  COUNT(DISTINCT session_id) AS sessions
FROM audience_events
WHERE event_kind = 'event'
  AND event_name = 'contact_cta_click'
  AND pathname LIKE '/articles/%'
GROUP BY pathname, method, placement
ORDER BY sessions DESC, clicks DESC, article_path ASC;
```

## 6. Confirmed Contact Conversions

Counts confirmed `contact_submit` events site-wide (fired by `contact.js` only after `POST /api/contact` returns HTTP 200 `{ ok: true }`).

```sql
WITH site AS (
  SELECT id FROM analytics_sites WHERE public_id = 'as_4YsDnNOcpAQq4l1ARNY2pl'
),
verification_sessions AS (
  SELECT DISTINCT session_id
  FROM analytics_events
  WHERE site_id = (SELECT id FROM site)
    AND utm_campaign = 'editorial-launch-verification'
    AND session_id IS NOT NULL
),
audience_events AS (
  SELECT *
  FROM analytics_events
  WHERE site_id = (SELECT id FROM site)
    AND COALESCE(utm_campaign, '') != 'editorial-launch-verification'
    AND (session_id IS NULL OR session_id NOT IN (SELECT session_id FROM verification_sessions))
    -- AND site_day >= '2026-12-07' AND site_day <= '2026-12-31'
)
SELECT
  json_extract(props_json, '$.category') AS category,
  COALESCE(json_extract(props_json, '$.source_artifact'), '(none)') AS source_artifact,
  COUNT(*) AS confirmed_submits,
  COUNT(DISTINCT session_id) AS submitting_sessions
FROM audience_events
WHERE event_kind = 'event'
  AND event_name = 'contact_submit'
GROUP BY category, source_artifact
ORDER BY confirmed_submits DESC, category ASC;
```

## 7. Article-Assisted Conversions

Matches article pageviews to subsequent confirmed `contact_submit` events within the same anonymous `session_id` and within 30 minutes (`1800000` ms). Each submitting session is counted once per article (and a separate summary query counts distinct article-assisted submitting sessions across all articles so multi-article sessions are never double-counted as separate leads).

```sql
WITH site AS (
  SELECT id FROM analytics_sites WHERE public_id = 'as_4YsDnNOcpAQq4l1ARNY2pl'
),
verification_sessions AS (
  SELECT DISTINCT session_id
  FROM analytics_events
  WHERE site_id = (SELECT id FROM site)
    AND utm_campaign = 'editorial-launch-verification'
    AND session_id IS NOT NULL
),
audience_events AS (
  SELECT *
  FROM analytics_events
  WHERE site_id = (SELECT id FROM site)
    AND COALESCE(utm_campaign, '') != 'editorial-launch-verification'
    AND (session_id IS NULL OR session_id NOT IN (SELECT session_id FROM verification_sessions))
    -- AND site_day >= '2026-12-07' AND site_day <= '2026-12-31'
),
article_views AS (
  SELECT session_id, pathname, utm_source, utm_medium, utm_campaign, received_at_ms
  FROM audience_events
  WHERE event_kind = 'pageview'
    AND pathname LIKE '/articles/%'
    AND session_id IS NOT NULL
),
submits AS (
  SELECT session_id, received_at_ms
  FROM audience_events
  WHERE event_kind = 'event'
    AND event_name = 'contact_submit'
    AND session_id IS NOT NULL
)
SELECT
  av.pathname AS article_path,
  COALESCE(av.utm_source, '(none)') AS utm_source,
  COALESCE(av.utm_campaign, '(none)') AS utm_campaign,
  COUNT(DISTINCT s.session_id) AS assisted_submitting_sessions
FROM article_views av
JOIN submits s
  ON s.session_id = av.session_id
  AND s.received_at_ms >= av.received_at_ms
  AND (s.received_at_ms - av.received_at_ms) <= 1800000
GROUP BY av.pathname, av.utm_source, av.utm_campaign
ORDER BY assisted_submitting_sessions DESC, article_path ASC;
```

To count total unique submitting sessions assisted by **any** article (avoiding multi-article overlap):

```sql
WITH site AS (
  SELECT id FROM analytics_sites WHERE public_id = 'as_4YsDnNOcpAQq4l1ARNY2pl'
),
verification_sessions AS (
  SELECT DISTINCT session_id
  FROM analytics_events
  WHERE site_id = (SELECT id FROM site)
    AND utm_campaign = 'editorial-launch-verification'
    AND session_id IS NOT NULL
),
audience_events AS (
  SELECT *
  FROM analytics_events
  WHERE site_id = (SELECT id FROM site)
    AND COALESCE(utm_campaign, '') != 'editorial-launch-verification'
    AND (session_id IS NULL OR session_id NOT IN (SELECT session_id FROM verification_sessions))
    -- AND site_day >= '2026-12-07' AND site_day <= '2026-12-31'
)
SELECT COUNT(DISTINCT s.session_id) AS unique_article_assisted_submit_sessions
FROM audience_events av
JOIN audience_events s
  ON s.session_id = av.session_id
  AND s.received_at_ms >= av.received_at_ms
  AND (s.received_at_ms - av.received_at_ms) <= 1800000
WHERE av.event_kind = 'pageview'
  AND av.pathname LIKE '/articles/%'
  AND s.event_kind = 'event'
  AND s.event_name = 'contact_submit';
```

## Audit Query: Preserved Verification Records

Use this query only to inspect preserved launch-verification records separately from audience reports:

```sql
WITH site AS (
  SELECT id FROM analytics_sites WHERE public_id = 'as_4YsDnNOcpAQq4l1ARNY2pl'
),
verification_sessions AS (
  SELECT DISTINCT session_id
  FROM analytics_events
  WHERE site_id = (SELECT id FROM site)
    AND utm_campaign = 'editorial-launch-verification'
    AND session_id IS NOT NULL
)
SELECT id, site_day, event_kind, event_name, session_id, pathname, utm_source, utm_medium, utm_campaign, props_json
FROM analytics_events
WHERE site_id = (SELECT id FROM site)
  AND (
    utm_campaign = 'editorial-launch-verification'
    OR session_id IN (SELECT session_id FROM verification_sessions)
  )
ORDER BY id ASC;
```

## Measurement Boundaries and Caveats

- **Session scope, not people:** `session_id` lives in `sessionStorage` only and rotates after 30 minutes of inactivity or when a tab closes. Distinct sessions do not equal unique human visitors.
- **Privacy & blocker suppression:** Visitors with Do Not Track (`DNT=1`), Global Privacy Control (`GPC=true`), or request blockers generate zero analytics events.
- **No cross-tab or cross-device attribution:** Reading an article on mobile and submitting `/contact` later on desktop (or in a separate tab or after 30 minutes) will not match in the assisted-conversion query.
- **Reading opportunity only:** `article_engaged` fires once per page load after 30 continuous visible seconds and reaching the midpoint of the article body; it does not establish comprehension or completion.
- **Email intent vs. confirmed submission:** `contact_cta_click` with `method = 'email'` (`mailto:`) measures click intent only and cannot confirm an email was sent. Only `contact_submit` confirms an accepted `/api/contact` submission.
- **No campaign data in inquiries:** UTM parameters are never copied into contact form emails or `contact_submit` properties.
- **Assisted overlap:** Because one session can view multiple articles before submitting, per-article assisted counts are non-additive; use the unique-session summary query for overall article-assisted conversion counts.
- **Retention & small samples:** Raw `analytics_events` rows are retained for 90 days (`raw_retention_days = 90`). Do not infer customers, revenue, or editorial strategy changes from small samples.
