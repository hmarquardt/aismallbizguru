import test from "node:test";
import assert from "node:assert/strict";
import {
  buildArtifactAnalyticsReport,
  classifyAcquisitionBucket,
  formatMarkdownReport,
  loadPublishedSlugs,
} from "../scripts/artifact-analytics-report.mjs";

const SLUGS = loadPublishedSlugs(process.cwd());

test("published slug list matches all ten artifacts", () => {
  assert.equal(SLUGS.length, 10);
  assert(SLUGS.includes("ai-industry-intelligence-desk"));
  assert(SLUGS.includes("ai-shopping-readiness"));
  assert(SLUGS.includes("property-maintenance-triage"));
  assert(SLUGS.includes("ai-subscription-roi"));
});

test("classifyAcquisitionBucket distinguishes X referrers, stripped-referrer UTMs, and direct traffic", () => {
  assert.equal(
    classifyAcquisitionBucket({ referrer_host: "t.co" }),
    "x_referrer_only",
  );
  assert.equal(
    classifyAcquisitionBucket({
      referrer_host: "x.com",
      utm_source: "x",
      utm_campaign: "obopoa-005",
    }),
    "x_referrer_with_utm",
  );
  assert.equal(
    classifyAcquisitionBucket({
      referrer_host: null,
      utm_source: "x",
      utm_medium: "social",
      utm_campaign: "obopoa-005",
    }),
    "x_utm_referrer_stripped",
  );
  assert.equal(
    classifyAcquisitionBucket({
      referrer_host: null,
      utm_source: "chatgpt.com",
    }),
    "other_tagged_utm",
  );
  assert.equal(
    classifyAcquisitionBucket({ referrer_host: "google.com" }),
    "other_referrer",
  );
  assert.equal(
    classifyAcquisitionBucket({ referrer_host: null }),
    "direct_or_stripped_referrer",
  );
});

test("buildArtifactAnalyticsReport computes distinct engaged session rate, cross-artifact sessions, and form vs email funnel accurately", () => {
  const events = [
    // Session 1: lands from X (t.co + UTM) on plumber, interacts 3 times (counts as 1 engaged session!), clicks form CTA, submits contact
    {
      id: 1,
      received_at_ms: 1000,
      site_day: "2026-11-29",
      event_kind: "pageview",
      event_name: "pageview",
      session_id: "s_1",
      pathname: "/artifacts/plumber-service-reports",
      referrer_host: "t.co",
      utm_source: "x",
      utm_medium: "social",
      utm_campaign: "obopoa-001",
      props_json: null,
    },
    {
      id: 2,
      received_at_ms: 2000,
      site_day: "2026-11-29",
      event_kind: "event",
      event_name: "artifact_interaction",
      session_id: "s_1",
      pathname: "/artifacts/plumber-service-reports",
      props_json: JSON.stringify({
        artifact: "plumber-service-reports",
        action: "fixture_select",
        mode: "workflow",
      }),
    },
    {
      id: 3,
      received_at_ms: 3000,
      site_day: "2026-11-29",
      event_kind: "event",
      event_name: "artifact_interaction",
      session_id: "s_1",
      pathname: "/artifacts/plumber-service-reports",
      props_json: JSON.stringify({
        artifact: "plumber-service-reports",
        action: "review_approve",
        mode: "workflow",
      }),
    },
    {
      id: 4,
      received_at_ms: 4000,
      site_day: "2026-11-29",
      event_kind: "event",
      event_name: "artifact_interaction",
      session_id: "s_1",
      pathname: "/artifacts/plumber-service-reports",
      props_json: JSON.stringify({
        artifact: "plumber-service-reports",
        action: "copy_result",
        mode: "workflow",
      }),
    },
    {
      id: 5,
      received_at_ms: 5000,
      site_day: "2026-11-29",
      event_kind: "event",
      event_name: "contact_cta_click",
      session_id: "s_1",
      pathname: "/artifacts/plumber-service-reports",
      props_json: JSON.stringify({
        method: "form",
        placement: "artifact-cta",
        source_artifact: "plumber-service-reports",
      }),
    },
    {
      id: 6,
      received_at_ms: 6000,
      site_day: "2026-11-29",
      event_kind: "event",
      event_name: "contact_submit",
      session_id: "s_1",
      pathname: "/contact",
      props_json: JSON.stringify({
        category: "automation",
        source_artifact: "plumber-service-reports",
      }),
    },
    // Session 2: lands on /artifacts catalog (referrer stripped, UTM x), clicks bakery, also views plumber (no interaction), clicks mailto email
    {
      id: 7,
      received_at_ms: 7000,
      site_day: "2026-11-29",
      event_kind: "pageview",
      event_name: "pageview",
      session_id: "s_2",
      pathname: "/artifacts",
      referrer_host: null,
      utm_source: "x",
      utm_medium: "social",
      utm_campaign: "catalog",
      props_json: null,
    },
    {
      id: 8,
      received_at_ms: 8000,
      site_day: "2026-11-29",
      event_kind: "event",
      event_name: "artifact_catalog_click",
      session_id: "s_2",
      pathname: "/artifacts",
      props_json: JSON.stringify({
        artifact: "bakery-demand-forecast",
        placement: "catalog",
      }),
    },
    {
      id: 9,
      received_at_ms: 9000,
      site_day: "2026-11-29",
      event_kind: "pageview",
      event_name: "pageview",
      session_id: "s_2",
      pathname: "/artifacts/bakery-demand-forecast",
      referrer_host: "aismallbizguru.com",
      props_json: null,
    },
    {
      id: 10,
      received_at_ms: 10000,
      site_day: "2026-11-29",
      event_kind: "pageview",
      event_name: "pageview",
      session_id: "s_2",
      pathname: "/artifacts/plumber-service-reports",
      referrer_host: "aismallbizguru.com",
      props_json: null,
    },
    {
      id: 11,
      received_at_ms: 11000,
      site_day: "2026-11-29",
      event_kind: "event",
      event_name: "contact_cta_click",
      session_id: "s_2",
      pathname: "/artifacts/plumber-service-reports",
      props_json: JSON.stringify({
        method: "email",
        placement: "footer",
        source_artifact: "plumber-service-reports",
      }),
    },
  ];

  const report = buildArtifactAnalyticsReport({
    events,
    publishedSlugs: SLUGS,
    annotation: "Unit test fixture",
  });

  // Plumber had 2 sessions (s_1 and s_2) and 3 interactions all in s_1 -> 1/2 = 50% engagement rate (NOT 3/2 = 150%!)
  const plumber = report.artifacts.find(
    (item) => item.slug === "plumber-service-reports",
  );
  assert.equal(plumber.pageviews, 2);
  assert.equal(plumber.sessions, 2);
  assert.equal(plumber.engagedSessions, 1);
  assert.equal(plumber.engagementRatePct, 50);
  assert.equal(plumber.interactions, 3);
  assert.equal(plumber.contactFormClicks, 1);
  assert.equal(plumber.contactEmailClicks, 1);
  assert.equal(plumber.confirmedSubmits, 1);

  const bakery = report.artifacts.find(
    (item) => item.slug === "bakery-demand-forecast",
  );
  assert.equal(bakery.catalogClicksIn, 1);
  assert.equal(bakery.engagedSessions, 0);
  assert.equal(bakery.engagementRatePct, 0);

  // Zero-traffic artifact shows null engagement rate (rendered as "—"), never NaN
  const shopping = report.artifacts.find(
    (item) => item.slug === "ai-shopping-readiness",
  );
  assert.equal(shopping.sessions, 0);
  assert.equal(shopping.engagementRatePct, null);

  // Cross-artifact navigation: s_2 visited bakery + plumber
  assert.equal(report.totals.multiArtifactSessions, 1);
  assert.equal(report.totals.artifactAttributedSubmits, 1);
  assert.equal(report.totals.artifactContactFormSessions, 1);
  assert.equal(report.totals.artifactContactEmailSessions, 1);
  assert.equal(report.acquisitionBuckets.x_referrer_with_utm.pageviews, 1);
  assert.equal(report.acquisitionBuckets.x_utm_referrer_stripped.pageviews, 1);

  const markdown = formatMarkdownReport(report);
  assert(markdown.includes("Unit test fixture"));
  assert(markdown.includes("`plumber-service-reports`"));
  assert(markdown.includes("50%"));
  assert(markdown.includes("mailto:"));
});

test("empty event set produces safe zero/unknown report without NaN", () => {
  const report = buildArtifactAnalyticsReport({
    events: [],
    publishedSlugs: SLUGS,
  });
  assert.equal(report.totals.totalPageviews, 0);
  assert.equal(report.totals.artifactEngagementRatePct, null);
  const md = formatMarkdownReport(report);
  assert(md.includes("`none`"));
  assert(!md.includes("NaN"));
});

test("editorial-launch-verification campaign and its downstream session rows are excluded by default", () => {
  const events = [
    {
      id: 100,
      received_at_ms: 1000,
      site_day: "2026-12-07",
      event_kind: "pageview",
      event_name: "pageview",
      session_id: "s_qa",
      pathname: "/articles/stop-settling-for-software-that-almost-works",
      utm_source: "release-check",
      utm_medium: "qa",
      utm_campaign: "editorial-launch-verification",
      props_json: null,
    },
    {
      id: 101,
      received_at_ms: 2000,
      site_day: "2026-12-07",
      event_kind: "pageview",
      event_name: "pageview",
      session_id: "s_qa",
      pathname: "/artifacts/bakery-demand-forecast",
      utm_source: null,
      utm_medium: null,
      utm_campaign: null,
      props_json: null,
    },
    {
      id: 102,
      received_at_ms: 3000,
      site_day: "2026-12-07",
      event_kind: "pageview",
      event_name: "pageview",
      session_id: "s_real",
      pathname: "/artifacts/bakery-demand-forecast",
      utm_source: "x",
      utm_medium: "social",
      utm_campaign: "stop-settling-for-software-that-almost-works",
      props_json: null,
    },
  ];

  const audienceReport = buildArtifactAnalyticsReport({
    events,
    publishedSlugs: SLUGS,
  });
  assert.equal(audienceReport.totals.excludedVerificationRows, 2);
  assert.equal(audienceReport.totals.excludedVerificationSessions, 1);
  assert.equal(audienceReport.totals.totalPageviews, 1);
  assert.equal(audienceReport.totals.artifactAreaSessions, 1);
  const bakery = audienceReport.artifacts.find(
    (item) => item.slug === "bakery-demand-forecast",
  );
  assert.equal(bakery.pageviews, 1);
  assert.equal(bakery.sessions, 1);

  const auditReport = buildArtifactAnalyticsReport({
    events,
    publishedSlugs: SLUGS,
    excludeVerification: false,
  });
  assert.equal(auditReport.totals.excludedVerificationRows, 0);
  assert.equal(auditReport.totals.totalPageviews, 3);
  assert.equal(
    auditReport.artifacts.find((item) => item.slug === "bakery-demand-forecast").sessions,
    2,
  );
});
