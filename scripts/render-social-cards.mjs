import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { chromium } from "@playwright/test";
import {
  CATALOG_SOCIAL,
  SITE_ORIGIN,
  inspectPng,
  loadArtifacts,
} from "./artifacts-lib.mjs";

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function buildCardHtml({
  variant,
  width,
  height,
  eyebrow,
  headline,
  subheadline,
  canonicalPath,
  evidenceBadge,
  metrics,
}) {
  const isX = variant === "x";
  const safeUrl = `${SITE_ORIGIN.replace(/^https?:\/\//, "")}${canonicalPath}`;
  const metricsHtml = metrics
    .map(
      (item) => `
      <div class="metric">
        <div class="metric-label">${escapeHtml(item.label)}</div>
        <div class="metric-value">${escapeHtml(item.value)}</div>
      </div>`,
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${width}px;
    height: ${height}px;
    overflow: hidden;
    background: #f8f7f2;
    color: #243c34;
    font-family: "Avenir Next", Avenir, "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .frame {
    position: relative;
    width: ${width}px;
    height: ${height}px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: ${isX ? "56px 64px 52px" : "48px 60px 44px"};
    background: #f8f7f2;
  }
  .top-stripe {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 10px;
    background: #173f35;
  }
  .top-accent {
    position: absolute;
    top: 0;
    right: 0;
    width: 240px;
    height: 10px;
    background: #ddeb9c;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding-bottom: ${isX ? "26px" : "22px"};
    border-bottom: 1px solid #d8ddd2;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .brand-mark {
    width: 54px;
    height: 54px;
    border-radius: 50%;
    background: #173f35;
    color: #ffffff;
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 40px;
    line-height: 1;
    padding-bottom: 4px;
  }
  .brand-mark span {
    color: #ddeb9c;
  }
  .brand-text {
    font-size: 18px;
    line-height: 1.2;
    letter-spacing: -0.02em;
    color: #243c34;
  }
  .brand-text strong {
    display: block;
    font-weight: 700;
  }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    background: #173f35;
    color: #f8f7f2;
    padding: 10px 18px;
    border-radius: 4px;
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .badge-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #ddeb9c;
  }
  .body {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding-block: ${isX ? "28px 24px" : "22px 20px"};
  }
  .eyebrow {
    display: flex;
    align-items: center;
    gap: 14px;
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.13em;
    text-transform: uppercase;
    color: #54645b;
    margin-bottom: 18px;
  }
  .eyebrow-rule {
    width: 34px;
    height: 3px;
    background: #173f35;
    display: inline-block;
  }
  h1 {
    font-size: ${isX ? "68px" : "64px"};
    line-height: 1.04;
    letter-spacing: -0.04em;
    font-weight: 600;
    color: #173f35;
    max-width: 980px;
  }
  .subheadline {
    margin-top: 20px;
    font-size: ${isX ? "26px" : "24px"};
    line-height: 1.42;
    color: #46574d;
    max-width: 920px;
  }
  .metrics {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 18px;
    margin-bottom: ${isX ? "26px" : "22px"};
  }
  .metric {
    background: #fdfdf9;
    border: 1px solid #d8ddd2;
    border-left: 4px solid #173f35;
    border-radius: 4px;
    padding: ${isX ? "18px 20px" : "15px 18px"};
  }
  .metric-label {
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: #54645b;
  }
  .metric-value {
    margin-top: 6px;
    font-size: 21px;
    font-weight: 600;
    color: #243c34;
    letter-spacing: -0.02em;
  }
  .footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding-top: 18px;
    border-top: 1px solid #d8ddd2;
    font-size: 15px;
    color: #54645b;
  }
  .footer-url {
    font-weight: 700;
    color: #173f35;
    letter-spacing: -0.01em;
  }
</style>
</head>
<body>
  <div class="frame">
    <div class="top-stripe"></div>
    <div class="top-accent"></div>
    <div class="header">
      <div class="brand">
        <div class="brand-mark">g<span>.</span></div>
        <div class="brand-text">AI Small<strong>Business Guru</strong></div>
      </div>
      <div class="badge"><span class="badge-dot"></span>${escapeHtml(evidenceBadge)}</div>
    </div>
    <div class="body">
      <div class="eyebrow"><span class="eyebrow-rule"></span>${escapeHtml(eyebrow)}</div>
      <h1>${escapeHtml(headline)}</h1>
      <p class="subheadline">${escapeHtml(subheadline)}</p>
    </div>
    <div class="metrics">${metricsHtml}</div>
    <div class="footer">
      <span class="footer-url">${escapeHtml(safeUrl)}</span>
      <span>Practical technology. Ownership from the start.</span>
    </div>
  </div>
</body>
</html>`;
}

async function renderCard(page, targetPath, spec) {
  mkdirSync(dirname(targetPath), { recursive: true });
  await page.setViewportSize({ width: spec.width, height: spec.height });
  await page.setContent(buildCardHtml(spec), { waitUntil: "load" });
  await page.screenshot({
    path: targetPath,
    type: "png",
    animations: "disabled",
  });
  const info = inspectPng(targetPath);
  if (info.width !== spec.width || info.height !== spec.height) {
    throw new Error(
      `Rendered PNG ${targetPath} has unexpected dimensions ${info.width}x${info.height}`,
    );
  }
  return info;
}

async function main() {
  const repoRoot = process.cwd();
  const artifacts = loadArtifacts(repoRoot, { validateFiles: false }).filter(
    (item) => item.status === "published",
  );

  const jobs = [
    {
      path: resolve(repoRoot, "artifacts/social/og.png"),
      spec: {
        variant: "og",
        width: CATALOG_SOCIAL.ogWidth,
        height: CATALOG_SOCIAL.ogHeight,
        eyebrow: CATALOG_SOCIAL.cardEyebrow,
        headline: CATALOG_SOCIAL.cardHeadline,
        subheadline: CATALOG_SOCIAL.cardSubheadline,
        canonicalPath: CATALOG_SOCIAL.canonicalPath,
        evidenceBadge: "Evidence-labeled",
        metrics: CATALOG_SOCIAL.cardMetrics,
      },
    },
    {
      path: resolve(repoRoot, "artifacts/social/x.png"),
      spec: {
        variant: "x",
        width: CATALOG_SOCIAL.xWidth,
        height: CATALOG_SOCIAL.xHeight,
        eyebrow: CATALOG_SOCIAL.cardEyebrow,
        headline: CATALOG_SOCIAL.cardHeadline,
        subheadline: CATALOG_SOCIAL.cardSubheadline,
        canonicalPath: CATALOG_SOCIAL.canonicalPath,
        evidenceBadge: "Evidence-labeled",
        metrics: CATALOG_SOCIAL.cardMetrics,
      },
    },
  ];

  for (const artifact of artifacts) {
    jobs.push(
      {
        path: resolve(repoRoot, `artifacts/${artifact.slug}/social/og.png`),
        spec: {
          variant: "og",
          width: artifact.social.ogWidth,
          height: artifact.social.ogHeight,
          eyebrow: artifact.social.cardEyebrow,
          headline: artifact.social.cardHeadline,
          subheadline: artifact.social.cardSubheadline,
          canonicalPath: artifact.canonicalPath,
          evidenceBadge: artifact.evidenceLabel,
          metrics: artifact.social.cardMetrics,
        },
      },
      {
        path: resolve(repoRoot, `artifacts/${artifact.slug}/social/x.png`),
        spec: {
          variant: "x",
          width: artifact.social.xWidth,
          height: artifact.social.xHeight,
          eyebrow: artifact.social.cardEyebrow,
          headline: artifact.social.cardHeadline,
          subheadline: artifact.social.cardSubheadline,
          canonicalPath: artifact.canonicalPath,
          evidenceBadge: artifact.evidenceLabel,
          metrics: artifact.social.cardMetrics,
        },
      },
    );
  }

  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ deviceScaleFactor: 1 });
    const page = await context.newPage();
    for (const job of jobs) {
      const info = await renderCard(page, job.path, job.spec);
      console.log(
        `Rendered ${job.path.replace(`${repoRoot}/`, "")} (${info.width}x${info.height}, ${info.bytes} bytes)`,
      );
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
