#!/usr/bin/env node
/**
 * Reproducible read-only Artifact Analytics engagement & conversion report.
 *
 * Queries the existing CFLab Analytics D1 database (`cflab-analytics`) using
 * strictly read-only SELECT queries via `wrangler d1 execute --remote --json`
 * (or reads a JSON fixture via `--fixture <path>` for offline/unit tests).
 *
 * Never writes to D1, never invents historical events, and preserves all
 * privacy and attribution caveats (anonymous 30-minute sessionStorage IDs,
 * DNT/GPC suppression, 90-day raw retention, last-touch session attribution).
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SITE_PUBLIC_ID = "as_4YsDnNOcpAQq4l1ARNY2pl";
export const EXCLUDED_VERIFICATION_CAMPAIGNS = new Set([
  "editorial-launch-verification",
]);
export const X_REFERRER_HOSTS = new Set([
  "t.co",
  "x.com",
  "twitter.com",
  "mobile.twitter.com",
  "mobile.x.com",
]);

export function loadPublishedSlugs(repoRoot = process.cwd()) {
  const manifestPath = resolve(repoRoot, "artifacts/manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  return manifest.artifacts.map((item) => item.slug).sort();
}

export function artifactSlugFromPath(pathname, knownSlugs) {
  if (typeof pathname !== "string") return null;
  const normalized = pathname.replace(/\/+$/, "");
  if (!normalized.startsWith("/artifacts/")) return null;
  const slug = normalized.slice("/artifacts/".length);
  return knownSlugs.has(slug) ? slug : null;
}

export function parsePropsJson(raw) {
  if (!raw || typeof raw !== "string") return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
}

export function classifyAcquisitionBucket(row) {
  const host = (row.referrer_host || "").toLowerCase();
  const utmSource = (row.utm_source || "").toLowerCase();
  const hasUtm = Boolean(row.utm_source || row.utm_medium || row.utm_campaign);

  if (X_REFERRER_HOSTS.has(host)) {
    return hasUtm ? "x_referrer_with_utm" : "x_referrer_only";
  }
  if (hasUtm && (utmSource === "x" || utmSource === "twitter")) {
    return "x_utm_referrer_stripped";
  }
  if (hasUtm) {
    return "other_tagged_utm";
  }
  if (host) {
    return "other_referrer";
  }
  return "direct_or_stripped_referrer";
}

function pct(numerator, denominator) {
  if (!denominator) return null;
  return Math.round((numerator / denominator) * 1000) / 10;
}

export function buildArtifactAnalyticsReport({
  events,
  publishedSlugs,
  site = {
    public_id: SITE_PUBLIC_ID,
    slug: "aismallbizguru",
    timezone: "UTC",
    raw_retention_days: 90,
  },
  from = null,
  to = null,
  annotation = "",
  excludeVerification = true,
}) {
  const slugList = [...publishedSlugs].sort();
  const knownSlugs = new Set(slugList);
  const verificationSessions = new Set();
  for (const row of events) {
    if (
      row.session_id &&
      EXCLUDED_VERIFICATION_CAMPAIGNS.has(row.utm_campaign || "")
    ) {
      verificationSessions.add(row.session_id);
    }
  }
  const filteredEvents = [];
  let excludedVerificationRows = 0;
  for (const row of events) {
    const isVerification =
      EXCLUDED_VERIFICATION_CAMPAIGNS.has(row.utm_campaign || "") ||
      Boolean(row.session_id && verificationSessions.has(row.session_id));
    if (excludeVerification && isVerification) {
      excludedVerificationRows += 1;
      continue;
    }
    filteredEvents.push(row);
  }
  const sorted = [...filteredEvents].sort(
    (a, b) =>
      Number(a.received_at_ms || 0) - Number(b.received_at_ms || 0) ||
      Number(a.id || 0) - Number(b.id || 0),
  );

  const days = sorted
    .map((row) => row.site_day)
    .filter((day) => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day))
    .sort();
  const observedFrom = from || days[0] || null;
  const observedTo = to || days[days.length - 1] || null;

  const siteSessions = new Set();
  const artifactAreaSessions = new Set();
  const engagedArtifactSessions = new Set();
  const artifactCtaFormSessions = new Set();
  const artifactCtaEmailSessions = new Set();
  const attributedSubmitSessions = new Set();

  let totalPageviews = 0;
  let totalCustomEvents = 0;
  let totalArtifactPageviews = 0;
  let catalogPageviews = 0;
  const catalogSessions = new Set();
  let totalContactSubmits = 0;
  let totalArtifactAttributedSubmits = 0;

  const perArtifact = new Map();
  for (const slug of slugList) {
    perArtifact.set(slug, {
      slug,
      path: `/artifacts/${slug}`,
      pageviews: 0,
      sessions: new Set(),
      engagedSessions: new Set(),
      interactions: 0,
      actionCounts: new Map(),
      catalogClicksIn: 0,
      relatedClicksIn: 0,
      contactFormClicks: 0,
      contactFormSessions: new Set(),
      contactEmailClicks: 0,
      contactEmailSessions: new Set(),
      confirmedSubmits: 0,
      confirmedSubmitSessions: new Set(),
    });
  }

  // Per-session tracking for entry pages, cross-artifact nav, and acquisition
  const sessionInfo = new Map();
  function ensureSession(sessionId) {
    if (!sessionId) return null;
    let info = sessionInfo.get(sessionId);
    if (!info) {
      info = {
        firstArtifactPath: null,
        artifactSlugs: new Set(),
        firstArtifactAcquisition: null,
        engaged: false,
        submitted: false,
      };
      sessionInfo.set(sessionId, info);
    }
    return info;
  }

  const referrerMap = new Map();
  const utmMap = new Map();
  const xBucketCounts = {
    x_referrer_only: { pageviews: 0, sessions: new Set() },
    x_referrer_with_utm: { pageviews: 0, sessions: new Set() },
    x_utm_referrer_stripped: { pageviews: 0, sessions: new Set() },
    other_tagged_utm: { pageviews: 0, sessions: new Set() },
    other_referrer: { pageviews: 0, sessions: new Set() },
    direct_or_stripped_referrer: { pageviews: 0, sessions: new Set() },
  };
  const dailyMap = new Map();

  for (const row of sorted) {
    const sid = row.session_id || null;
    if (sid) siteSessions.add(sid);
    const props = parsePropsJson(row.props_json);
    const normalizedPath = (row.pathname || "").replace(/\/+$/, "") || "/";
    const pathSlug = artifactSlugFromPath(normalizedPath, knownSlugs);
    const isCatalog = normalizedPath === "/artifacts";
    const isArtifactArea = isCatalog || Boolean(pathSlug);

    if (row.event_kind === "pageview") {
      totalPageviews += 1;

      if (isArtifactArea) {
        totalArtifactPageviews += 1;
        if (sid) artifactAreaSessions.add(sid);

        const day = row.site_day || "unknown";
        if (!dailyMap.has(day)) {
          dailyMap.set(day, { day, pageviews: 0, sessions: new Set(), interactions: 0 });
        }
        const dRec = dailyMap.get(day);
        dRec.pageviews += 1;
        if (sid) dRec.sessions.add(sid);

        const bucket = classifyAcquisitionBucket(row);
        xBucketCounts[bucket].pageviews += 1;
        if (sid) xBucketCounts[bucket].sessions.add(sid);

        const refKey = row.referrer_host || "direct";
        if (!referrerMap.has(refKey)) {
          referrerMap.set(refKey, { referrer: refKey, pageviews: 0, sessions: new Set() });
        }
        const rRec = referrerMap.get(refKey);
        rRec.pageviews += 1;
        if (sid) rRec.sessions.add(sid);

        if (row.utm_source || row.utm_medium || row.utm_campaign) {
          const utmKey = `${row.utm_source || ""}|${row.utm_medium || ""}|${row.utm_campaign || ""}`;
          if (!utmMap.has(utmKey)) {
            utmMap.set(utmKey, {
              source: row.utm_source || "",
              medium: row.utm_medium || "",
              campaign: row.utm_campaign || "",
              pageviews: 0,
              sessions: new Set(),
            });
          }
          const uRec = utmMap.get(utmKey);
          uRec.pageviews += 1;
          if (sid) uRec.sessions.add(sid);
        }

        const sInfo = ensureSession(sid);
        if (sInfo) {
          if (!sInfo.firstArtifactPath) {
            sInfo.firstArtifactPath = normalizedPath;
            sInfo.firstArtifactAcquisition = bucket;
          }
          if (pathSlug) sInfo.artifactSlugs.add(pathSlug);
        }
      }

      if (isCatalog) {
        catalogPageviews += 1;
        if (sid) catalogSessions.add(sid);
      } else if (pathSlug) {
        const rec = perArtifact.get(pathSlug);
        rec.pageviews += 1;
        if (sid) rec.sessions.add(sid);
      }
    } else if (row.event_kind === "event") {
      totalCustomEvents += 1;

      if (row.event_name === "artifact_interaction") {
        const slug = knownSlugs.has(props.artifact) ? props.artifact : pathSlug;
        if (slug) {
          const rec = perArtifact.get(slug);
          rec.interactions += 1;
          const action = typeof props.action === "string" ? props.action : "unknown";
          rec.actionCounts.set(action, (rec.actionCounts.get(action) || 0) + 1);
          if (sid) {
            rec.engagedSessions.add(sid);
            engagedArtifactSessions.add(sid);
            const sInfo = ensureSession(sid);
            if (sInfo) sInfo.engaged = true;
          }
          const day = row.site_day || "unknown";
          if (!dailyMap.has(day)) {
            dailyMap.set(day, { day, pageviews: 0, sessions: new Set(), interactions: 0 });
          }
          dailyMap.get(day).interactions += 1;
        }
      } else if (row.event_name === "artifact_catalog_click") {
        const slug = knownSlugs.has(props.artifact) ? props.artifact : null;
        if (slug) {
          const rec = perArtifact.get(slug);
          if (props.placement === "related") rec.relatedClicksIn += 1;
          else rec.catalogClicksIn += 1;
        }
      } else if (row.event_name === "contact_cta_click") {
        const sourceSlug = knownSlugs.has(props.source_artifact)
          ? props.source_artifact
          : pathSlug;
        if (sourceSlug) {
          const rec = perArtifact.get(sourceSlug);
          if (props.method === "email") {
            rec.contactEmailClicks += 1;
            if (sid) {
              rec.contactEmailSessions.add(sid);
              artifactCtaEmailSessions.add(sid);
            }
          } else {
            rec.contactFormClicks += 1;
            if (sid) {
              rec.contactFormSessions.add(sid);
              artifactCtaFormSessions.add(sid);
            }
          }
        }
      } else if (row.event_name === "contact_submit") {
        totalContactSubmits += 1;
        const sourceSlug = knownSlugs.has(props.source_artifact)
          ? props.source_artifact
          : null;
        if (sourceSlug) {
          totalArtifactAttributedSubmits += 1;
          const rec = perArtifact.get(sourceSlug);
          rec.confirmedSubmits += 1;
          if (sid) {
            rec.confirmedSubmitSessions.add(sid);
            attributedSubmitSessions.add(sid);
            const sInfo = ensureSession(sid);
            if (sInfo) sInfo.submitted = true;
          }
        }
      }
    }
  }

  const entryCounts = new Map();
  let multiArtifactSessions = 0;
  for (const sInfo of sessionInfo.values()) {
    if (sInfo.firstArtifactPath) {
      entryCounts.set(
        sInfo.firstArtifactPath,
        (entryCounts.get(sInfo.firstArtifactPath) || 0) + 1,
      );
    }
    if (sInfo.artifactSlugs.size >= 2) multiArtifactSessions += 1;
  }

  const artifacts = slugList.map((slug) => {
    const rec = perArtifact.get(slug);
    const sessions = rec.sessions.size;
    const engagedSessions = rec.engagedSessions.size;
    return {
      slug,
      path: rec.path,
      pageviews: rec.pageviews,
      sessions,
      engagedSessions,
      engagementRatePct: pct(engagedSessions, sessions),
      interactions: rec.interactions,
      actions: Object.fromEntries([...rec.actionCounts.entries()].sort()),
      catalogClicksIn: rec.catalogClicksIn,
      relatedClicksIn: rec.relatedClicksIn,
      contactFormClicks: rec.contactFormClicks,
      contactFormSessions: rec.contactFormSessions.size,
      contactEmailClicks: rec.contactEmailClicks,
      contactEmailSessions: rec.contactEmailSessions.size,
      confirmedSubmits: rec.confirmedSubmits,
      confirmedSubmitSessions: rec.confirmedSubmitSessions.size,
      submitRatePct: pct(rec.confirmedSubmitSessions.size, sessions),
    };
  });

  const artifactSessionTotal = artifactAreaSessions.size;
  const engagedTotal = engagedArtifactSessions.size;

  return {
    site,
    range: { from: observedFrom, to: observedTo, timezone: site.timezone || "UTC" },
    annotation,
    totals: {
      totalRows: sorted.length,
      excludedVerificationRows,
      excludedVerificationSessions: excludeVerification ? verificationSessions.size : 0,
      totalPageviews,
      totalCustomEvents,
      siteSessions: siteSessions.size,
      catalogPageviews,
      catalogSessions: catalogSessions.size,
      artifactAreaPageviews: totalArtifactPageviews,
      artifactAreaSessions: artifactSessionTotal,
      engagedArtifactSessions: engagedTotal,
      artifactEngagementRatePct: pct(engagedTotal, artifactSessionTotal),
      artifactContactFormSessions: artifactCtaFormSessions.size,
      artifactContactEmailSessions: artifactCtaEmailSessions.size,
      totalContactSubmits,
      artifactAttributedSubmits: totalArtifactAttributedSubmits,
      artifactAttributedSubmitSessions: attributedSubmitSessions.size,
      multiArtifactSessions,
    },
    artifacts,
    acquisitionBuckets: Object.fromEntries(
      Object.entries(xBucketCounts).map(([key, val]) => [
        key,
        { pageviews: val.pageviews, sessions: val.sessions.size },
      ]),
    ),
    referrers: [...referrerMap.values()]
      .map((r) => ({ referrer: r.referrer, pageviews: r.pageviews, sessions: r.sessions.size }))
      .sort((a, b) => b.pageviews - a.pageviews || a.referrer.localeCompare(b.referrer)),
    campaigns: [...utmMap.values()]
      .map((u) => ({
        source: u.source,
        medium: u.medium,
        campaign: u.campaign,
        pageviews: u.pageviews,
        sessions: u.sessions.size,
      }))
      .sort((a, b) => b.pageviews - a.pageviews || a.source.localeCompare(b.source)),
    topEntryPages: [...entryCounts.entries()]
      .map(([path, sessions]) => ({ path, sessions }))
      .sort((a, b) => b.sessions - a.sessions || a.path.localeCompare(b.path)),
    daily: [...dailyMap.values()]
      .map((d) => ({
        day: d.day,
        pageviews: d.pageviews,
        sessions: d.sessions.size,
        interactions: d.interactions,
      }))
      .sort((a, b) => a.day.localeCompare(b.day)),
  };
}

export function formatMarkdownReport(report) {
  const lines = [];
  const { totals, range, site } = report;
  lines.push(`# Artifact Analytics Report — ${site.slug} (${site.public_id})`);
  lines.push("");
  lines.push(
    `- **UTC Date Range:** \`${range.from || "none"}\` to \`${range.to || "none"}\` (raw retention: ${site.raw_retention_days} days)`,
  );
  if (report.annotation) {
    lines.push(`- **Annotation:** ${report.annotation}`);
  }
  lines.push(
    `- **Privacy & Attribution Caveats:** Anonymous 30-minute \`sessionStorage\` sessions (not unique humans); DNT/GPC visits excluded; last-touch session-scoped \`source_artifact\` attribution (30-min window); \`mailto:\` email clicks cannot be confirmed as sent.`,
  );
  lines.push(
    `- **Verification Exclusion:** \`editorial-launch-verification\` rows and sessions excluded from audience totals (${totals.excludedVerificationRows} rows across ${totals.excludedVerificationSessions} sessions filtered; underlying D1 records preserved for audit).`,
  );
  lines.push("");
  lines.push("## Funnel Summary");
  lines.push("");
  lines.push("| Stage | Count | Notes |");
  lines.push("| --- | ---: | --- |");
  lines.push(
    `| Site pageviews / sessions | ${totals.totalPageviews} / ${totals.siteSessions} | All paths in retained window |`,
  );
  lines.push(
    `| Artifact area pageviews / sessions | ${totals.artifactAreaPageviews} / ${totals.artifactAreaSessions} | \`/artifacts\` (${totals.catalogPageviews} pv) + 9 artifact pages |`,
  );
  lines.push(
    `| Engaged artifact sessions (>=1 interaction) | ${totals.engagedArtifactSessions} (${totals.artifactEngagementRatePct === null ? "—" : `${totals.artifactEngagementRatePct}%`}) | Distinct engaged sessions / artifact sessions |`,
  );
  lines.push(
    `| Artifact -> Contact form CTA sessions | ${totals.artifactContactFormSessions} | Clicks to \`/contact\` from an artifact page |`,
  );
  lines.push(
    `| Artifact -> Email link sessions (unconfirmable) | ${totals.artifactContactEmailSessions} | \`mailto:\` clicks cannot confirm email delivery |`,
  );
  lines.push(
    `| Confirmed \`contact_submit\` (artifact-attributed / site total) | ${totals.artifactAttributedSubmits} / ${totals.totalContactSubmits} | Counted only on accepted \`/api/contact\` HTTP 200 |`,
  );
  lines.push(
    `| Cross-artifact sessions (>=2 distinct artifacts) | ${totals.multiArtifactSessions} | Distinct sessions viewing 2+ published artifacts |`,
  );
  lines.push("");
  lines.push("## Per-Artifact Performance & Engagement");
  lines.push("");
  lines.push(
    "| Artifact | Pageviews | Sessions | Engaged Sessions | Engagement Rate | Interactions | Form CTA | Email CTA | Confirmed Submits |",
  );
  lines.push("| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
  for (const row of report.artifacts) {
    lines.push(
      `| \`${row.slug}\` | ${row.pageviews} | ${row.sessions} | ${row.engagedSessions} | ${row.engagementRatePct === null ? "—" : `${row.engagementRatePct}%`} | ${row.interactions} | ${row.contactFormClicks} | ${row.contactEmailClicks} | ${row.confirmedSubmits} |`,
    );
  }
  lines.push("");
  lines.push("## Artifact Acquisition (X Referrals vs. UTM Campaigns)");
  lines.push("");
  lines.push("| Channel Bucket | Artifact Pageviews | Sessions |");
  lines.push("| --- | ---: | ---: |");
  for (const [bucket, counts] of Object.entries(report.acquisitionBuckets)) {
    lines.push(`| \`${bucket}\` | ${counts.pageviews} | ${counts.sessions} |`);
  }
  lines.push("");
  if (report.campaigns.length > 0) {
    lines.push("### Tagged Artifact Campaigns (`utm_source / utm_medium / utm_campaign`)");
    lines.push("");
    lines.push("| Source | Medium | Campaign | Pageviews | Sessions |");
    lines.push("| --- | --- | --- | ---: | ---: |");
    for (const c of report.campaigns) {
      lines.push(
        `| \`${c.source || "(none)"}\` | \`${c.medium || "(none)"}\` | \`${c.campaign || "(none)"}\` | ${c.pageviews} | ${c.sessions} |`,
      );
    }
    lines.push("");
  } else {
    lines.push("_No UTM-tagged artifact pageviews in this window._");
    lines.push("");
  }
  lines.push("## Top Artifact Entry Pages");
  lines.push("");
  if (report.topEntryPages.length > 0) {
    lines.push("| First Artifact Path in Session | Sessions |");
    lines.push("| --- | ---: |");
    for (const entry of report.topEntryPages) {
      lines.push(`| \`${entry.path}\` | ${entry.sessions} |`);
    }
  } else {
    lines.push("_No artifact entry sessions in this window._");
  }
  return lines.join("\n");
}

function queryProductionD1({ cflabConfig, from, to }) {
  const dateFilter = [];
  if (from) dateFilter.push(`site_day >= '${from.replace(/[^0-9-]/g, "")}'`);
  if (to) dateFilter.push(`site_day <= '${to.replace(/[^0-9-]/g, "")}'`);
  const extraWhere = dateFilter.length ? ` AND ${dateFilter.join(" AND ")}` : "";

  const sql = `
SELECT id, public_id, slug, name, timezone, raw_retention_days, respect_dnt, respect_gpc
FROM analytics_sites WHERE public_id = '${SITE_PUBLIC_ID}';
SELECT id, received_at_ms, site_day, event_kind, event_name, session_id, pathname,
       referrer_host, utm_source, utm_medium, utm_campaign, props_json
FROM analytics_events
WHERE site_id = (SELECT id FROM analytics_sites WHERE public_id = '${SITE_PUBLIC_ID}')${extraWhere}
ORDER BY received_at_ms ASC, id ASC;
`;
  const raw = execFileSync(
    "npx",
    [
      "wrangler",
      "d1",
      "execute",
      "ANALYTICS",
      "--remote",
      "--config",
      cflabConfig,
      "--json",
      "--command",
      sql,
    ],
    { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 },
  );
  const parsed = JSON.parse(raw);
  const site = parsed[0]?.results?.[0];
  const events = parsed[1]?.results || [];
  if (!site) throw new Error(`Site ${SITE_PUBLIC_ID} not found in cflab-analytics`);
  return { site, events };
}

function parseCliArgs(argv) {
  const args = {
    from: null,
    to: null,
    fixture: null,
    json: false,
    includeVerification: false,
    annotation: "",
    cflabConfig: resolve(process.cwd(), "../aismallbizguru-cflab/wrangler.analytics.jsonc"),
  };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === "--from" && argv[i + 1]) args.from = argv[++i];
    else if (flag === "--to" && argv[i + 1]) args.to = argv[++i];
    else if (flag === "--fixture" && argv[i + 1]) args.fixture = argv[++i];
    else if (flag === "--cflab-config" && argv[i + 1]) args.cflabConfig = argv[++i];
    else if (flag === "--annotation" && argv[i + 1]) args.annotation = argv[++i];
    else if (flag === "--include-verification") args.includeVerification = true;
    else if (flag === "--json") args.json = true;
  }
  return args;
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const args = parseCliArgs(process.argv.slice(2));
  const publishedSlugs = loadPublishedSlugs(process.cwd());
  let site;
  let events;
  if (args.fixture) {
    const data = JSON.parse(readFileSync(args.fixture, "utf8"));
    site = data.site;
    events = data.events || [];
  } else {
    ({ site, events } = queryProductionD1(args));
  }
  const report = buildArtifactAnalyticsReport({
    events,
    publishedSlugs,
    site,
    from: args.from,
    to: args.to,
    annotation: args.annotation,
    excludeVerification: !args.includeVerification,
  });
  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(formatMarkdownReport(report));
  }
}
