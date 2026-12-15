import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import {
  SITE_ORIGIN,
  CATALOG_SOCIAL,
  syncManifest,
  getPublishedArtifactAllowlist,
  validatePublicDiscoveryConsistency,
} from "./artifacts-lib.mjs";

const html = readFileSync("index.html", "utf8");
const guide = readFileSync("getting-started.html", "utf8");
const guideJs = readFileSync("getting-started.js", "utf8");
const contact = readFileSync("contact.html", "utf8");
const contactJs = readFileSync("contact.js", "utf8");
const work = readFileSync("work.html", "utf8");
const wlu = readFileSync("work/worth-looking-up.html", "utf8");
const ff = readFileSync("work/fruiting-forecast.html", "utf8");
const artifactsIndex = readFileSync("artifacts/index.html", "utf8");
const roiPage = readFileSync("artifacts/ai-subscription-roi/index.html", "utf8");
const roiJs = readFileSync("artifacts/ai-subscription-roi/calculator.js", "utf8");
const routingPage = readFileSync("artifacts/model-routing-economics/index.html", "utf8");
const routingJs = readFileSync("artifacts/model-routing-economics/calculator.js", "utf8");
const plumberPage = readFileSync("artifacts/plumber-service-reports/index.html", "utf8");
const plumberJs = readFileSync("artifacts/plumber-service-reports/demo.js", "utf8");
const bakeryPage = readFileSync("artifacts/bakery-demand-forecast/index.html", "utf8");
const bakeryJs = readFileSync("artifacts/bakery-demand-forecast/simulator.js", "utf8");
const retailerPage = readFileSync("artifacts/retailer-inquiry-triage/index.html", "utf8");
const retailerJs = readFileSync("artifacts/retailer-inquiry-triage/triage.js", "utf8");
const landscaperPage = readFileSync("artifacts/landscaper-job-records/index.html", "utf8");
const landscaperJs = readFileSync("artifacts/landscaper-job-records/reconciler.js", "utf8");
const autoPage = readFileSync("artifacts/auto-repair-estimate-intake/index.html", "utf8");
const autoJs = readFileSync("artifacts/auto-repair-estimate-intake/intake.js", "utf8");
const pmPage = readFileSync("artifacts/property-maintenance-triage/index.html", "utf8");
const pmJs = readFileSync("artifacts/property-maintenance-triage/triage.js", "utf8");
const srPage = readFileSync("artifacts/ai-shopping-readiness/index.html", "utf8");
const srJs = readFileSync("artifacts/ai-shopping-readiness/auditor.js", "utf8");
const deskPage = readFileSync(
  "artifacts/ai-industry-intelligence-desk/index.html",
  "utf8",
);
const deskJs = readFileSync(
  "artifacts/ai-industry-intelligence-desk/builder.js",
  "utf8",
);
const worker = readFileSync("site-worker.mjs", "utf8");
const build = readFileSync("scripts/build.mjs", "utf8");
const analyticsJs = readFileSync("analytics.js", "utf8");

assert.equal((html.match(/<h1\b/g) || []).length, 1);
assert(html.includes('href="/getting-started"'));
assert(html.includes("hank@aismallbizguru.com"));
assert(html.includes("See How We Get Started"));
assert(
  readFileSync("robots.txt", "utf8").includes(
    "https://aismallbizguru.com/sitemap.xml",
  ),
);
const structuredDataMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
assert(structuredDataMatch, "Homepage must contain organization JSON-LD");
const structuredData = JSON.parse(structuredDataMatch[1]);
assert.equal(structuredData["@type"], "Organization");
assert.equal(structuredData.url, "https://aismallbizguru.com/");
assert.equal(structuredData.email, "hank@aismallbizguru.com");
const sitemap = readFileSync("sitemap.xml", "utf8");
assert(sitemap.includes("https://aismallbizguru.com/"));
assert(sitemap.includes("https://aismallbizguru.com/getting-started"));
assert(sitemap.includes("https://aismallbizguru.com/work"));
assert(sitemap.includes("https://aismallbizguru.com/work/worth-looking-up"));
assert(sitemap.includes("https://aismallbizguru.com/work/fruiting-forecast"));
assert(sitemap.includes("https://aismallbizguru.com/artifacts"));
assert(sitemap.includes("https://aismallbizguru.com/artifacts/ai-subscription-roi"));
assert(sitemap.includes("https://aismallbizguru.com/contact"));
assert(html.includes('href="/artifacts"'), "Homepage navigation must link to the Artifact Library");
assert(readFileSync("404.html", "utf8").includes('href="/getting-started"'));

// The guide is a standalone, server-rendered page with one clear heading.
assert.equal((guide.match(/<h1\b/g) || []).length, 1);
assert(guide.includes('<link rel="canonical" href="https://aismallbizguru.com/getting-started">'));
assert(guide.includes("The handoff happens before we begin"));
assert(guide.includes("Your accounts"));
assert(guide.includes("You're Never Locked In."));
assert(guide.includes("Your Domain &amp; Identity"));
assert(guide.includes("Development Accounts"));
assert(guide.includes("Additional Services"));
assert(guide.includes("Backups &amp; Continuity"));
assert(guide.includes("Ownership &amp; Changing Developers"));
assert(guide.includes("Workers Paid"));
assert(guide.includes("$5 USD a month"));
assert(guide.includes("OpenRouter"));
assert(guide.includes("hmarquardt"));

// No credential collection, form submission, or third-party runtime assets.
assert(!/<form\b/i.test(guide), "The guide must not contain a form");
assert(!/type="(?:password|email|tel|number)"/i.test(guide), "The guide must not collect credentials or personal data");
assert(!/name="(?:password|token|secret|card)/i.test(guide));
const inputTypes = [...guide.matchAll(/<input\b[^>]*type="([^"]+)"/g)].map((match) => match[1]);
assert(inputTypes.length > 0, "The guide should include checklist controls");
assert(inputTypes.every((type) => type === "checkbox"), "Every guide input must be a checkbox");
assert(!/<script[^>]+src="https?:/i.test(guide), "Scripts must be self-hosted");
assert(!/<link[^>]+rel="stylesheet"[^>]+href="https?:/i.test(guide), "Styles must be self-hosted");

const stepIds = [...guide.matchAll(/data-step="([^"]+)"/g)].map((match) => match[1]);
assert.equal(stepIds.length, 22, "Expected 22 checklist steps");
assert.equal(new Set(stepIds).size, stepIds.length, "Checklist step IDs must be unique");
assert.equal([...guide.matchAll(/data-skip-group="([^"]+)"/g)].length, 2, "Two optional groups must be skippable");
assert(guide.includes('data-checklist-status="domain"'));
assert(guide.includes('data-checklist-status="github"'));
assert(guide.includes('data-checklist-status="cloudflare"'));
assert(guide.includes('data-checklist-status="openrouter"'));
assert(guide.includes('data-checklist-status="backups"'));
assert(guide.includes('data-checklist-status="transition"'));

// Checklist persistence is local and contains no network or credential handling.
assert(guideJs.includes('const STORAGE_KEY = "aismallbizguru:getting-started:v1";'));
assert(!/\bfetch\s*\(|XMLHttpRequest|sendBeacon|document\.cookie|navigator\.credentials/.test(guideJs), "Checklist code must not make network requests, use cookies, or read browser credentials");
assert(!/type=\\?["'](?:password|email|tel)/.test(guideJs), "Checklist code must not create credential or contact fields");
assert(guideJs.includes('localStorage.setItem'));
assert(guideJs.includes('JSON.stringify({ version: 1, checks: state.checks, skipped: state.skipped })'));

// Every external link points at an official provider or documentation domain.
const externalLinks = [...guide.matchAll(/href="(https:\/\/[^"]+)"/g)].map((match) => match[1]);
assert(externalLinks.length >= 20, "Expected direct links to provider documentation");
const allowedHosts = new Set([
  "aismallbizguru.com",
  "github.com",
  "docs.github.com",
  "dash.cloudflare.com",
  "developers.cloudflare.com",
  "www.cloudflare.com",
  "openrouter.ai",
  "dashboard.stripe.com",
  "squareup.com",
  "workspace.google.com",
  "www.microsoft.com",
  "calendly.com",
  "www.hubspot.com",
  "www.twilio.com",
]);
for (const link of externalLinks) {
  assert(allowedHosts.has(new URL(link).hostname), `Unexpected external host: ${link}`);
}
for (const required of [
  "https://github.com/signup",
  "https://docs.github.com/en/authentication/securing-your-account-with-two-factor-authentication-2fa/configuring-two-factor-authentication",
  "https://docs.github.com/en/organizations/managing-membership-in-your-organization/inviting-users-to-join-your-organization",
  "https://dash.cloudflare.com/sign-up",
  "https://developers.cloudflare.com/fundamentals/manage-domains/add-site/",
  "https://developers.cloudflare.com/fundamentals/manage-members/manage/",
  "https://developers.cloudflare.com/workers/platform/pricing/",
  "https://developers.cloudflare.com/email-service/",
  "https://openrouter.ai/sign-up",
  "https://openrouter.ai/docs/cookbook/administration/organization-management",
  "https://openrouter.ai/docs/guides/best-practices/spend-controls",
  "https://openrouter.ai/docs/guides/features/notifications",
]) {
  assert(guide.includes(required), `Missing required provider link: ${required}`);
}

// The build publishes the new route and its supporting assets explicitly.
for (const file of [
  '"getting-started.html"',
  '"getting-started.css"',
  '"getting-started.js"',
  '"analytics.js"',
  '"contact.html"',
  '"contact.css"',
  '"contact.js"',
  '"work.html"',
  '"work.css"',
  '"work/worth-looking-up.html"',
  '"work/fruiting-forecast.html"',
  '"images/work/worth-looking-up-desktop.jpg"',
  '"images/work/worth-looking-up-mobile.jpg"',
  '"images/work/fruiting-forecast-desktop.jpg"',
  '"images/work/fruiting-forecast-results.jpg"',
  '"images/work/fruiting-forecast-mobile.jpg"',
]) {
  assert(build.includes(file), `Build is missing ${file}`);
}
// Analytics: one self-hosted client, one registered CFLab Analytics site, and
// no personal data in any payload. Page views cover traffic and portfolio
// interest; only clicks and confirmed conversions need custom events.
for (const [file, page] of Object.entries({
  "index.html": html,
  "getting-started.html": guide,
  "contact.html": contact,
  "work.html": work,
  "work/worth-looking-up.html": wlu,
  "work/fruiting-forecast.html": ff,
  "artifacts/index.html": artifactsIndex,
  "artifacts/ai-subscription-roi/index.html": roiPage,
})) {
  assert(
    page.includes('src="/analytics.js"') || page.includes('src="./analytics.js"'),
    `${file} must load the analytics client`,
  );
  assert(!/<script[^>]+src="https?:/i.test(page), `${file} scripts must be self-hosted`);
}
assert(analyticsJs.includes('var SITE_ID = "as_4YsDnNOcpAQq4l1ARNY2pl";'));
assert(analyticsJs.includes('"https://analytics.aismallbizguru.com/collect"'));
assert(analyticsJs.includes('"pageview"'));
assert(analyticsJs.includes('"contact_cta_click"'));
assert(analyticsJs.includes('"live_app_click"'));
assert(analyticsJs.includes('"artifact_catalog_click"'));
assert(analyticsJs.includes('"artifact_interaction"'));
assert(analyticsJs.includes('"contact_submit"'));
assert(contactJs.includes('"contact_submit"'));
assert(contactJs.includes("response.ok && result.ok"));
assert(
  /track\("contact_submit",\s*\{\s*category: values\.category,?\s*\}\)/.test(contactJs),
  "Contact conversion must send only the selected category",
);
assert(!/getElementById\(|querySelector\(/.test(analyticsJs), "Analytics must not read page or form values");
assert(!/localStorage|document\.cookie|sendBeacon/.test(analyticsJs), "Analytics must keep its session in sessionStorage only");
assert(!/google-analytics|googletagmanager|facebook\.net|doubleclick/i.test(analyticsJs));
for (const [file, page] of Object.entries({
  "work.html": work,
  "work/worth-looking-up.html": wlu,
  "work/fruiting-forecast.html": ff,
})) {
  assert(page.includes('data-live-project="'), `${file} must mark its live-product links`);
}



// The site keeps one deploy version across all public HTML pages.
const versionPattern = /AISBG_DEPLOY_FOOTER version="(\d{4}\.\d{2}\.\d{2}\.\d+)"/;
const homeVersion = html.match(versionPattern);
const guideVersion = guide.match(versionPattern);
const contactVersion = contact.match(versionPattern);
const workVersion = work.match(versionPattern);
const wluVersion = wlu.match(versionPattern);
const ffVersion = ff.match(versionPattern);
const artifactsIndexVersion = artifactsIndex.match(versionPattern);
const roiVersion = roiPage.match(versionPattern);
assert(homeVersion, "Homepage deploy version is missing");
assert(guideVersion, "Guide deploy version is missing");
assert(contactVersion, "Contact deploy version is missing");
assert(workVersion, "Work index deploy version is missing");
assert(wluVersion, "Worth Looking Up deploy version is missing");
assert(ffVersion, "Fruiting Forecast deploy version is missing");
assert(artifactsIndexVersion, "Artifacts catalog deploy version is missing");
assert(roiVersion, "AI Subscription ROI deploy version is missing");
assert.equal(homeVersion[1], guideVersion[1], "Deploy versions must match");
assert.equal(homeVersion[1], contactVersion[1], "Deploy versions must match");
assert.equal(homeVersion[1], workVersion[1], "Deploy versions must match");
assert.equal(homeVersion[1], wluVersion[1], "Deploy versions must match");
assert.equal(homeVersion[1], ffVersion[1], "Deploy versions must match");
assert.equal(homeVersion[1], artifactsIndexVersion[1], "Deploy versions must match");
assert.equal(homeVersion[1], roiVersion[1], "Deploy versions must match");

// Artifact Library: validated manifest, strict allowlist, initial-HTML social metadata,
// real PNG social cards, and isolated client-side calculator.
assert(
  build.includes("getPublishedArtifactAllowlist"),
  "Build must source artifact files from the validated allowlist",
);
syncManifest(process.cwd(), { write: false, validateFiles: true });
const { artifacts: loadedArtifacts, files: artifactAllowlist } =
  getPublishedArtifactAllowlist(process.cwd());
assert(
  loadedArtifacts.some((item) => item.slug === "ai-subscription-roi" && item.status === "published"),
  "Expected ai-subscription-roi to be published in artifacts/",
);
assert(
  !artifactAllowlist.some((file) => file.endsWith("artifact.json") || file.endsWith(".md")),
  "Source-only artifact metadata and markdown must not enter the build allowlist",
);
const discoveryErrors = validatePublicDiscoveryConsistency({
  artifacts: loadedArtifacts,
  catalogHtml: artifactsIndex,
  sitemapXml: sitemap,
});
assert.deepEqual(
  discoveryErrors,
  [],
  `Artifact discovery inconsistency:\n- ${discoveryErrors.join("\n- ")}`,
);

function assertSocialMeta(file, page, expected) {
  assert.equal((page.match(/<h1\b/g) || []).length, 1, `${file} must have exactly one h1`);
  assert(!/<script[^>]+src="https?:/i.test(page), `${file} scripts must be self-hosted`);
  assert(!/<link[^>]+rel="stylesheet"[^>]+href="https?:/i.test(page), `${file} styles must be self-hosted`);
  assert(!/google-analytics|googletagmanager|facebook\.net|doubleclick/i.test(page), `${file} must not include trackers`);
  assert(
    new RegExp(`rel="canonical"[\\s\\S]{0,80}?href="${expected.canonical.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`).test(page),
    `${file} is missing canonical URL ${expected.canonical}`,
  );
  for (const [attr, name, expectedValue] of [
    ["property", "og:title", expected.ogTitle],
    ["property", "og:description", expected.ogDescription],
    ["property", "og:url", expected.canonical],
    ["property", "og:image", expected.ogImage],
    ["property", "og:image:width", String(expected.ogWidth)],
    ["property", "og:image:height", String(expected.ogHeight)],
    ["property", "og:image:alt", expected.ogImageAlt],
    ["name", "twitter:card", "summary_large_image"],
    ["name", "twitter:title", expected.xTitle],
    ["name", "twitter:description", expected.xDescription],
    ["name", "twitter:image", expected.xImage],
    ["name", "twitter:image:alt", expected.xImageAlt],
  ]) {
    const pattern = new RegExp(
      `<meta\\b[^>]*${attr}="${name}"[^>]*content="${expectedValue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`,
      "i",
    );
    assert(pattern.test(page), `${file} missing or mismatched meta ${name}`);
  }
  const ldMatch = page.match(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/i);
  assert(ldMatch, `${file} is missing JSON-LD structured data`);
  const ld = JSON.parse(ldMatch[1]);
  assert.equal(ld["@context"], "https://schema.org", `${file} JSON-LD context must be schema.org`);
  assert.equal(ld.url, expected.canonical, `${file} JSON-LD url must match canonical URL`);
}

assertSocialMeta("artifacts/index.html", artifactsIndex, {
  canonical: `${SITE_ORIGIN}${CATALOG_SOCIAL.canonicalPath}`,
  ogTitle: CATALOG_SOCIAL.ogTitle,
  ogDescription: CATALOG_SOCIAL.ogDescription,
  ogImage: `${SITE_ORIGIN}${CATALOG_SOCIAL.ogImage}`,
  ogWidth: CATALOG_SOCIAL.ogWidth,
  ogHeight: CATALOG_SOCIAL.ogHeight,
  ogImageAlt: CATALOG_SOCIAL.ogImageAlt,
  xTitle: CATALOG_SOCIAL.xTitle,
  xDescription: CATALOG_SOCIAL.xDescription,
  xImage: `${SITE_ORIGIN}${CATALOG_SOCIAL.xImage}`,
  xImageAlt: CATALOG_SOCIAL.xImageAlt,
});
assert(artifactsIndex.includes('href="/artifacts/ai-subscription-roi"'));

for (const artifact of loadedArtifacts) {
  if (artifact.status !== "published") continue;
  const pagePath = `artifacts/${artifact.slug}/index.html`;
  const pageHtml = readFileSync(pagePath, "utf8");
  const pageVersion = pageHtml.match(versionPattern);
  assert(pageVersion, `${pagePath} deploy version is missing`);
  assert.equal(homeVersion[1], pageVersion[1], `${pagePath} deploy version must match`);
  assert(
    pageHtml.includes('src="/analytics.js"') || pageHtml.includes('src="./analytics.js"'),
    `${pagePath} must load the analytics client`,
  );
  assert(
    analyticsJs.includes(`"${artifact.slug}": true`),
    `analytics.js PUBLISHED_ARTIFACTS allowlist is missing published slug ${artifact.slug}`,
  );
  assertSocialMeta(pagePath, pageHtml, {
    canonical: `${SITE_ORIGIN}${artifact.canonicalPath}`,
    ogTitle: artifact.social.ogTitle,
    ogDescription: artifact.social.ogDescription,
    ogImage: `${SITE_ORIGIN}${artifact.social.ogImage}`,
    ogWidth: artifact.social.ogWidth,
    ogHeight: artifact.social.ogHeight,
    ogImageAlt: artifact.social.ogImageAlt,
    xTitle: artifact.social.xTitle,
    xDescription: artifact.social.xDescription,
    xImage: `${SITE_ORIGIN}${artifact.social.xImage}`,
    xImageAlt: artifact.social.xImageAlt,
  });
}
assert(roiPage.includes("Evidence: Concept"), "ROI page must visibly display its evidence state");
assert(roiPage.includes("Illustrative numbers only"), "ROI page must clearly label default figures as illustrative");
assert(
  !/\bfetch\s*\(|XMLHttpRequest|sendBeacon|document\.cookie|localStorage|sessionStorage|navigator\.credentials/.test(roiJs),
  "ROI calculator must not perform network requests or store user data",
);
assert(
  loadedArtifacts.some((item) => item.slug === "model-routing-economics" && item.status === "published"),
  "Expected model-routing-economics to be published in artifacts/",
);
assert(routingPage.includes("Evidence: Concept"), "Model routing page must visibly display its evidence state");
assert(routingPage.includes("Illustrative numbers only"), "Model routing page must clearly label default figures as illustrative");
assert(
  !/\bfetch\s*\(|XMLHttpRequest|sendBeacon|document\.cookie|localStorage|sessionStorage|navigator\.credentials|innerHTML/.test(routingJs),
  "Model routing calculator must not perform network requests, store user data, or use innerHTML",
);
assert(
  loadedArtifacts.some((item) => item.slug === "plumber-service-reports" && item.status === "published"),
  "Expected plumber-service-reports to be published in artifacts/",
);
assert(plumberPage.includes("Evidence: Synthetic test"), "Plumber artifact must visibly display its synthetic-test evidence state");
assert(plumberPage.includes("not a live AI model"), "Plumber artifact must explicitly distinguish deterministic browser demo from live AI inference");
assert(
  !/\bfetch\s*\(|XMLHttpRequest|sendBeacon|document\.cookie|localStorage|sessionStorage|navigator\.credentials|innerHTML|mailto:/.test(plumberJs),
  "Plumber demo must not perform network requests, store user data, use innerHTML, or trigger mailto",
);
assert(
  loadedArtifacts.some((item) => item.slug === "bakery-demand-forecast" && item.status === "published"),
  "Expected bakery-demand-forecast to be published in artifacts/",
);
assert(bakeryPage.includes("Evidence: Synthetic test"), "Bakery artifact must visibly display its synthetic-test evidence state");
assert(bakeryPage.includes("not machine"), "Bakery artifact must explicitly distinguish deterministic baselines from machine learning");
assert(
  !/\bfetch\s*\(|XMLHttpRequest|sendBeacon|document\.cookie|localStorage|sessionStorage|navigator\.credentials|innerHTML/.test(bakeryJs),
  "Bakery simulator must not perform network requests, store user data, or use innerHTML",
);
assert(
  loadedArtifacts.some((item) => item.slug === "retailer-inquiry-triage" && item.status === "published"),
  "Expected retailer-inquiry-triage to be published in artifacts/",
);
assert(retailerPage.includes("Evidence: Synthetic test"), "Retailer artifact must visibly display its synthetic-test evidence state");
assert(retailerPage.includes("not a live AI"), "Retailer artifact must explicitly distinguish deterministic browser rules from live AI inference");
assert(
  !/\bfetch\s*\(|XMLHttpRequest|sendBeacon|document\.cookie|localStorage|sessionStorage|navigator\.credentials|innerHTML|mailto:/.test(retailerJs),
  "Retailer triage demo must not perform network requests, store user data, use innerHTML, or trigger mailto",
);
assert(
  loadedArtifacts.some((item) => item.slug === "landscaper-job-records" && item.status === "published"),
  "Expected landscaper-job-records to be published in artifacts/",
);
assert(landscaperPage.includes("Evidence: Synthetic test"), "Landscaper artifact must visibly display its synthetic-test evidence state");
assert(landscaperPage.includes("not a live"), "Landscaper artifact must explicitly distinguish deterministic browser rules from live AI inference");
assert(
  !/\bfetch\s*\(|XMLHttpRequest|sendBeacon|document\.cookie|localStorage|sessionStorage|navigator\.credentials|innerHTML|mailto:/.test(landscaperJs),
  "Landscaper reconciliation demo must not perform network requests, store user data, use innerHTML, or trigger mailto",
);
assert(
  loadedArtifacts.some((item) => item.slug === "auto-repair-estimate-intake" && item.status === "published"),
  "Expected auto-repair-estimate-intake to be published in artifacts/",
);
assert(autoPage.includes("Evidence: Synthetic test"), "Auto repair artifact must visibly display its synthetic-test evidence state");
assert(autoPage.includes("not live AI"), "Auto repair artifact must explicitly distinguish deterministic browser rules from live AI inference");
assert(
  !/\bfetch\s*\(|XMLHttpRequest|sendBeacon|document\.cookie|localStorage|sessionStorage|navigator\.credentials|innerHTML|mailto:/.test(autoJs),
  "Auto repair intake demo must not perform network requests, store user data, use innerHTML, or trigger mailto",
);
assert(
  loadedArtifacts.some((item) => item.slug === "property-maintenance-triage" && item.status === "published"),
  "Expected property-maintenance-triage to be published in artifacts/",
);
assert(pmPage.includes("Evidence: Synthetic test"), "Property manager artifact must visibly display its synthetic-test evidence state");
assert(pmPage.includes("not live AI"), "Property manager artifact must explicitly distinguish deterministic browser rules from live AI inference");
assert(
  !/\bfetch\s*\(|XMLHttpRequest|sendBeacon|document\.cookie|localStorage|sessionStorage|navigator\.credentials|innerHTML|mailto:/.test(pmJs),
  "Property manager triage demo must not perform network requests, store user data, use innerHTML, or trigger mailto",
);
assert(
  loadedArtifacts.some((item) => item.slug === "ai-shopping-readiness" && item.status === "published"),
  "Expected ai-shopping-readiness to be published in artifacts/",
);
assert(srPage.includes("Evidence: Synthetic test"), "AI Shopping Readiness artifact must visibly display its synthetic-test evidence state");
assert(srPage.includes("not an AI ranker"), "AI Shopping Readiness artifact must explicitly distinguish deterministic checks from AI ranking prediction");
assert(
  !/\bfetch\s*\(|XMLHttpRequest|sendBeacon|document\.cookie|localStorage|sessionStorage|navigator\.credentials|innerHTML|mailto:/.test(srJs),
  "AI Shopping Readiness auditor must not perform network requests, store user data, use innerHTML, or trigger mailto",
);
assert(
  loadedArtifacts.some((item) => item.slug === "ai-industry-intelligence-desk" && item.status === "published"),
  "Expected ai-industry-intelligence-desk to be published in artifacts/",
);
assert(
  deskPage.includes("Evidence: Concept"),
  "Intelligence desk artifact must visibly display its concept evidence state",
);
assert(
  deskPage.includes("not a live AI researcher"),
  "Intelligence desk artifact must explicitly distinguish the prompt builder from a live AI researcher",
);
assert(
  deskPage.includes("https://elasticbanana.com/the-peel/who-gets-to-build-the-future/"),
  "Intelligence desk artifact must link to the original Peel article",
);
assert(
  deskPage.includes("https://theopenfrontier.org/ledger/national-security-presidential-memorandum-nspm-19/"),
  "Intelligence desk artifact must link to the Open Frontier example",
);
assert(
  deskJs.includes("VERIFIED FACT") &&
    deskJs.includes("ACT NOW") &&
    deskJs.includes("MONITOR") &&
    deskJs.includes("IGNORE"),
  "Intelligence desk prompt must require fact-versus-speculation labels and act/monitor/ignore triage",
);
assert(
  !/\bfetch\s*\(|XMLHttpRequest|sendBeacon|document\.cookie|localStorage|sessionStorage|navigator\.credentials|innerHTML|mailto:/.test(deskJs),
  "Intelligence desk prompt builder must not perform network requests, store user data, use innerHTML, or trigger mailto",
);

// The portfolio publishes two live products with self-hosted assets.
for (const [file, page] of Object.entries({
  "work.html": work,
  "work/worth-looking-up.html": wlu,
  "work/fruiting-forecast.html": ff,
})) {
  assert.equal((page.match(/<h1\b/g) || []).length, 1, `${file} must have exactly one h1`);
  assert(!/<script[^>]+src="https?:/i.test(page), `${file} scripts must be self-hosted`);
  assert(!/<link[^>]+rel="stylesheet"[^>]+href="https?:/i.test(page), `${file} styles must be self-hosted`);
  assert(!/<form\b/i.test(page), `${file} must not contain a form`);
  assert(!/google-analytics|googletagmanager|facebook\.net|doubleclick/i.test(page), `${file} must not include trackers`);
}
assert(html.includes('href="/work"'), "Homepage navigation must link to the portfolio");
assert(work.includes('<link rel="canonical" href="https://aismallbizguru.com/work">'));
assert(wlu.includes('<link rel="canonical" href="https://aismallbizguru.com/work/worth-looking-up">'));
assert(
  /rel="canonical"[\s\S]{0,60}?href="https:\/\/aismallbizguru\.com\/work\/fruiting-forecast"/.test(
    ff,
  ),
  "Fruiting Forecast canonical URL is missing",
);
assert(work.includes('href="/work/worth-looking-up"'));
assert(work.includes('href="/work/fruiting-forecast"'));
assert(wlu.includes("https://worthlookingup.com/"));
assert(ff.includes("https://fruitingforecast.com/"));
for (const image of [
  "worth-looking-up-desktop.jpg",
  "worth-looking-up-mobile.jpg",
  "fruiting-forecast-desktop.jpg",
  "fruiting-forecast-results.jpg",
  "fruiting-forecast-mobile.jpg",
]) {
  assert(statSync(`images/work/${image}`).size > 0, `Missing portfolio image ${image}`);
  assert(
    [work, wlu, ff].some((page) => page.includes(`/images/work/${image}`)),
    `${image} is not referenced by a portfolio page`,
  );
}

// Contact page: one clear heading, a real form, privacy, and direct email.
assert.equal((contact.match(/<h1\b/g) || []).length, 1);
assert(contact.includes('<link rel="canonical" href="https://aismallbizguru.com/contact">'));
assert(contact.includes('id="contact-form"'));
for (const id of ["name", "email", "category", "description"]) {
  assert(contact.includes(`for="${id}"`), `Contact form is missing a label for ${id}`);
  assert(contact.includes(`id="${id}"`), `Contact form is missing ${id}`);
}
assert(contact.includes('name="website"'), "Contact form is missing its honeypot");
assert(contact.includes("cf-turnstile"));
assert(contact.includes("form does not create an account"));
assert(contact.includes("cookie-free, first-party analytics"));
assert(contact.includes("Do Not Track and Global Privacy Control"));
assert(/never\s+receive anything typed into this form/.test(contact));
assert(contact.includes("mailto:contact@aismallbizguru.com"));
assert(contact.includes("contact@aismallbizguru.com"));
assert(!/type="(?:password|tel|number)"/i.test(contact), "Contact form must not collect credentials, phone, or payment data");
assert(!/localStorage|sessionStorage|sendBeacon|document\.cookie/.test(contactJs), "Contact code must not persist inquiry content");
assert(!/google-analytics|googletagmanager|facebook\.net|doubleclick/i.test(contact), "Contact page must not include trackers");
assert(contactJs.includes('fetch("/api/contact"'));
assert(contactJs.includes("form.hidden = true"));
assert(contactJs.includes("turnstileToken"));
assert(worker.includes("/api/contact"));
assert(worker.includes('"hmarquardt+aismallbizguru@gmail.com"'));
assert(worker.includes('"contact@aismallbizguru.com"'));
assert(worker.includes("CONTACT_RATE_LIMIT"));
assert(worker.includes("TURNSTILE_SECRET"));
assert(worker.includes("cf-connecting-ip"));
assert(!/input\.(?:to|from|recipient)/.test(worker), "Delivery recipients must not come from visitor input");

const workflow = readFileSync(".github/workflows/production.yml", "utf8");
assert(workflow.includes("branches: [main]"));
assert(workflow.includes("needs: validate"));
assert(workflow.includes("npm run check"));
assert(workflow.includes("npm test"));
assert(workflow.includes("npm run deploy"));
assert(!/actions\/(?:deploy-pages|upload-pages-artifact)|pages: write|github-pages/.test(workflow));
const config = JSON.parse(readFileSync("wrangler.json", "utf8"));
assert.equal(config.name, "aismallbizguru-site");
assert.equal(config.account_id, "b1aa310aa0a1638d72b8b086a21e557c");
assert.equal(config.main, "site-worker.mjs");
assert.equal(config.assets.directory, "./dist");
assert.equal(config.assets.binding, "ASSETS");
assert.equal(config.assets.html_handling, "drop-trailing-slash");
assert.equal(config.assets.run_worker_first, true);
assert.equal(config.assets.not_found_handling, "404-page");
assert.equal(config.workers_dev, true);
const allowed = new Set([
  "$schema",
  "name",
  "account_id",
  "main",
  "compatibility_date",
  "workers_dev",
  "preview_urls",
  "assets",
  "routes",
  "send_email",
  "ratelimits",
]);
for (const key of Object.keys(config)) assert(allowed.has(key), `Unexpected resource configuration: ${key}`);
assert.deepEqual(config.send_email, [
  {
    name: "SEND_EMAIL",
    destination_address: "hmarquardt+aismallbizguru@gmail.com",
    allowed_sender_addresses: ["contact@aismallbizguru.com"],
  },
]);
assert.deepEqual(config.ratelimits, [
  {
    name: "CONTACT_RATE_LIMIT",
    namespace_id: "4301",
    simple: { limit: 5, period: 60 },
  },
]);
if (config.routes) assert.deepEqual(config.routes, [
  { pattern: "aismallbizguru.com", custom_domain: true },
  { pattern: "www.aismallbizguru.com", custom_domain: true },
]);
function scan(dir) {
  for (const name of readdirSync(dir)) {
    if (
      [
        ".git",
        "node_modules",
        "dist",
        "test-results",
        "playwright-report",
        ".opencode",
      ].includes(name)
    )
      continue;
    const path = `${dir}/${name}`;
    if (statSync(path).isDirectory()) scan(path);
    else {
      const text = readFileSync(path, "utf8");
      assert(
        !/(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|(?:oauth_token|api_token)\s*=\s*["'][A-Za-z0-9_-]{20,})/.test(
          text,
        ),
        `Possible secret in ${path}`,
      );
    }
  }
}
scan(".");
console.log(
  "Homepage, guide, contact form, provider links, metadata, route publication, deployment gating and secret-pattern checks passed.",
);
