import {
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { extname, join, posix, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const SITE_ORIGIN = "https://aismallbizguru.com";

export const CATALOG_SOCIAL = {
  title: "Artifact Library | AI Small Business Guru",
  canonicalPath: "/artifacts",
  ogTitle: "Artifact Library | AI Small Business Guru",
  ogDescription:
    "Interactive calculators, transparent methodologies, and evidence-labeled small-business AI case studies. No login, no hype, and no hidden tracking.",
  xTitle: "AI Small Business Guru — Artifact Library",
  xDescription:
    "Interactive small-business AI calculators and case studies with explicit assumptions and evidence labels.",
  cardEyebrow: "AI Small Business Guru · Public Resource",
  cardHeadline: "Artifact Library",
  cardSubheadline:
    "Interactive calculators, transparent math, and evidence-labeled small-business AI case studies.",
  cardMetrics: [
    { label: "Format", value: "Interactive + static" },
    { label: "Evidence", value: "Labeled on every page" },
    { label: "Access", value: "Public · No login" },
  ],
  ogImage: "/artifacts/social/og.png",
  ogImageAlt:
    "AI Small Business Guru — Artifact Library: interactive calculators, transparent math, and evidence-labeled small-business AI case studies.",
  ogWidth: 1200,
  ogHeight: 630,
  xImage: "/artifacts/social/x.png",
  xImageAlt:
    "AI Small Business Guru — Artifact Library featuring small-business AI decision tools and case studies with explicit assumptions.",
  xWidth: 1200,
  xHeight: 675,
};

export const ARTIFACT_SHELL_FILES = [
  "artifacts/index.html",
  "artifacts/artifacts.css",
  "artifacts/manifest.json",
  "artifacts/social/og.png",
  "artifacts/social/x.png",
];

export const ALLOWED_STATUSES = new Set(["published", "draft", "archived"]);

export const ALLOWED_EVIDENCE_LEVELS = new Set([
  "concept",
  "synthetic-test",
  "measured",
  "validated-case-study",
]);

export const ALLOWED_PUBLISH_EXTENSIONS = new Set([
  ".html",
  ".js",
  ".css",
  ".png",
  ".svg",
]);

export const REQUIRED_ARTIFACT_PUBLISH_FILES = [
  "index.html",
  "social/og.png",
  "social/x.png",
];

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

function assertNonEmptyString(value, field, errors) {
  if (typeof value !== "string" || value.trim().length === 0) {
    errors.push(`${field} must be a non-empty string`);
  }
}

export function validatePublishFilePath(relPath) {
  if (typeof relPath !== "string" || relPath.length === 0) {
    return "publish file path must be a non-empty string";
  }
  if (relPath.includes("\0") || relPath.includes("\\")) {
    return `publish file "${relPath}" contains disallowed characters`;
  }
  if (relPath.startsWith("/") || relPath.endsWith("/")) {
    return `publish file "${relPath}" must be a relative file path`;
  }
  const normalized = posix.normalize(relPath);
  if (
    normalized !== relPath ||
    normalized === "." ||
    normalized.startsWith("../") ||
    normalized.includes("/../")
  ) {
    return `publish file "${relPath}" contains path traversal or non-canonical segments`;
  }
  const segments = normalized.split("/");
  for (const segment of segments) {
    if (!segment || segment === "." || segment === ".." || segment.startsWith(".")) {
      return `publish file "${relPath}" contains hidden or invalid segment "${segment}"`;
    }
  }
  if (normalized === "artifact.json" || normalized.endsWith("/artifact.json")) {
    return `publish file "${relPath}" must not expose internal artifact.json directly`;
  }
  const ext = extname(normalized).toLowerCase();
  if (!ALLOWED_PUBLISH_EXTENSIONS.has(ext)) {
    return `publish file "${relPath}" has disallowed extension "${ext || "(none)"}"`;
  }
  return null;
}

export function assertSafeRegularFile(rootDir, relPath) {
  const resolvedRoot = realpathSync(resolve(rootDir));
  const segments = relPath.split("/");
  let current = resolvedRoot;
  for (let i = 0; i < segments.length; i += 1) {
    current = join(current, segments[i]);
    if (!existsSync(current)) {
      throw new Error(`Missing published file: ${relPath}`);
    }
    const stat = lstatSync(current);
    if (stat.isSymbolicLink()) {
      throw new Error(`Symlinks are not permitted in published artifacts: ${relPath}`);
    }
    const isLast = i === segments.length - 1;
    if (isLast && !stat.isFile()) {
      throw new Error(`Published path must be a regular file: ${relPath}`);
    }
    if (!isLast && !stat.isDirectory()) {
      throw new Error(`Published path parent is not a directory: ${relPath}`);
    }
  }
  const realTarget = realpathSync(current);
  const rootPrefix = resolvedRoot.endsWith(sep)
    ? resolvedRoot
    : `${resolvedRoot}${sep}`;
  if (!realTarget.startsWith(rootPrefix)) {
    throw new Error(`Published file escapes artifact directory: ${relPath}`);
  }
  return realTarget;
}

export function inspectPng(filePath) {
  const buf = readFileSync(filePath);
  if (buf.length < 24) {
    throw new Error(`PNG file is too small (${buf.length} bytes): ${filePath}`);
  }
  if (!buf.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error(`Invalid PNG signature: ${filePath}`);
  }
  const chunkType = buf.subarray(12, 16).toString("ascii");
  if (chunkType !== "IHDR") {
    throw new Error(`PNG missing IHDR chunk: ${filePath}`);
  }
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (width <= 0 || height <= 0) {
    throw new Error(`Invalid PNG dimensions ${width}x${height}: ${filePath}`);
  }
  return { bytes: buf.length, width, height };
}

export function validateArtifactMetadata(meta, folderSlug) {
  const errors = [];
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) {
    return ["artifact.json must be a JSON object"];
  }
  if (meta.schemaVersion !== 1) {
    errors.push("schemaVersion must be 1");
  }
  assertNonEmptyString(meta.slug, "slug", errors);
  if (typeof meta.slug === "string") {
    if (!SLUG_RE.test(meta.slug)) {
      errors.push(`slug "${meta.slug}" must be lowercase kebab-case`);
    }
    if (folderSlug && meta.slug !== folderSlug) {
      errors.push(`slug "${meta.slug}" does not match directory "${folderSlug}"`);
    }
  }
  assertNonEmptyString(meta.title, "title", errors);
  assertNonEmptyString(meta.shortTitle, "shortTitle", errors);
  assertNonEmptyString(meta.series, "series", errors);
  assertNonEmptyString(meta.seriesCode, "seriesCode", errors);
  if (!ALLOWED_STATUSES.has(meta.status)) {
    errors.push(`status "${meta.status}" must be one of: ${[...ALLOWED_STATUSES].join(", ")}`);
  }
  if (!ALLOWED_EVIDENCE_LEVELS.has(meta.evidenceLevel)) {
    errors.push(
      `evidenceLevel "${meta.evidenceLevel}" must be one of: ${[...ALLOWED_EVIDENCE_LEVELS].join(", ")}`,
    );
  }
  assertNonEmptyString(meta.evidenceLabel, "evidenceLabel", errors);
  assertNonEmptyString(meta.category, "category", errors);
  assertNonEmptyString(meta.summary, "summary", errors);
  assertNonEmptyString(meta.assumptionsSummary, "assumptionsSummary", errors);
  assertNonEmptyString(meta.ctaLabel, "ctaLabel", errors);

  const expectedCanonical = `/artifacts/${meta.slug}`;
  if (meta.canonicalPath !== expectedCanonical) {
    errors.push(`canonicalPath must equal "${expectedCanonical}"`);
  }
  if (typeof meta.publishedDate !== "string" || !ISO_DATE_RE.test(meta.publishedDate)) {
    errors.push("publishedDate must be YYYY-MM-DD");
  }
  if (typeof meta.updatedDate !== "string" || !ISO_DATE_RE.test(meta.updatedDate)) {
    errors.push("updatedDate must be YYYY-MM-DD");
  }

  const social = meta.social;
  if (!social || typeof social !== "object" || Array.isArray(social)) {
    errors.push("social must be an object");
  } else {
    for (const key of [
      "ogTitle",
      "ogDescription",
      "xTitle",
      "xDescription",
      "cardEyebrow",
      "cardHeadline",
      "cardSubheadline",
      "ogImage",
      "ogImageAlt",
      "xImage",
      "xImageAlt",
    ]) {
      assertNonEmptyString(social[key], `social.${key}`, errors);
    }
    if (social.ogImage !== `/artifacts/${meta.slug}/social/og.png`) {
      errors.push(`social.ogImage must be "/artifacts/${meta.slug}/social/og.png"`);
    }
    if (social.xImage !== `/artifacts/${meta.slug}/social/x.png`) {
      errors.push(`social.xImage must be "/artifacts/${meta.slug}/social/x.png"`);
    }
    if (social.ogWidth !== 1200 || social.ogHeight !== 630) {
      errors.push("social.ogWidth/ogHeight must be 1200x630");
    }
    if (social.xWidth !== 1200 || social.xHeight !== 675) {
      errors.push("social.xWidth/xHeight must be 1200x675");
    }
    if (!Array.isArray(social.cardMetrics) || social.cardMetrics.length < 1 || social.cardMetrics.length > 3) {
      errors.push("social.cardMetrics must have 1 to 3 items");
    } else {
      social.cardMetrics.forEach((metric, index) => {
        if (!metric || typeof metric !== "object") {
          errors.push(`social.cardMetrics[${index}] must be an object`);
        } else {
          assertNonEmptyString(metric.label, `social.cardMetrics[${index}].label`, errors);
          assertNonEmptyString(metric.value, `social.cardMetrics[${index}].value`, errors);
        }
      });
    }
  }

  if (!Array.isArray(meta.publishFiles) || meta.publishFiles.length === 0) {
    errors.push("publishFiles must be a non-empty array");
  } else {
    const seen = new Set();
    for (const file of meta.publishFiles) {
      const pathError = validatePublishFilePath(file);
      if (pathError) errors.push(pathError);
      if (seen.has(file)) errors.push(`duplicate publishFiles entry "${file}"`);
      seen.add(file);
    }
    if (meta.status === "published") {
      for (const required of REQUIRED_ARTIFACT_PUBLISH_FILES) {
        if (!seen.has(required)) {
          errors.push(`published artifact must include "${required}" in publishFiles`);
        }
      }
    }
  }

  return errors;
}

export function loadArtifacts(repoRoot = process.cwd(), { validateFiles = true } = {}) {
  const artifactsDir = resolve(repoRoot, "artifacts");
  if (!existsSync(artifactsDir)) {
    throw new Error(`Artifacts directory not found: ${artifactsDir}`);
  }
  const dirStat = lstatSync(artifactsDir);
  if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) {
    throw new Error("artifacts/ must be a real directory, not a symlink");
  }

  const entries = readdirSync(artifactsDir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const all = [];
  for (const entry of entries) {
    if (entry.name === "social" || entry.name === "_shared") continue;
    const entryPath = join(artifactsDir, entry.name);
    const stat = lstatSync(entryPath);
    if (stat.isSymbolicLink()) {
      throw new Error(`Symlinks are not permitted under artifacts/: ${entry.name}`);
    }
    if (!stat.isDirectory()) continue;

    const metaPath = join(entryPath, "artifact.json");
    if (!existsSync(metaPath)) {
      throw new Error(`Artifact directory "artifacts/${entry.name}" is missing artifact.json`);
    }
    if (lstatSync(metaPath).isSymbolicLink()) {
      throw new Error(`artifact.json must not be a symlink: artifacts/${entry.name}/artifact.json`);
    }
    const meta = JSON.parse(readFileSync(metaPath, "utf8"));
    const errors = validateArtifactMetadata(meta, entry.name);
    if (errors.length > 0) {
      throw new Error(
        `Invalid artifact metadata in artifacts/${entry.name}/artifact.json:\n- ${errors.join("\n- ")}`,
      );
    }

    if (validateFiles && meta.status === "published") {
      for (const relFile of meta.publishFiles) {
        assertSafeRegularFile(entryPath, relFile);
      }
      const og = inspectPng(join(entryPath, "social/og.png"));
      if (og.width !== meta.social.ogWidth || og.height !== meta.social.ogHeight) {
        throw new Error(
          `OG PNG dimensions mismatch for ${meta.slug}: got ${og.width}x${og.height}, expected ${meta.social.ogWidth}x${meta.social.ogHeight}`,
        );
      }
      const xCard = inspectPng(join(entryPath, "social/x.png"));
      if (xCard.width !== meta.social.xWidth || xCard.height !== meta.social.xHeight) {
        throw new Error(
          `X PNG dimensions mismatch for ${meta.slug}: got ${xCard.width}x${xCard.height}, expected ${meta.social.xWidth}x${meta.social.xHeight}`,
        );
      }
    }

    all.push(meta);
  }
  return all;
}

export function buildManifestObject(artifacts) {
  const published = artifacts
    .filter((item) => item.status === "published")
    .sort((a, b) => {
      if (a.publishedDate !== b.publishedDate) {
        return b.publishedDate.localeCompare(a.publishedDate);
      }
      return a.slug.localeCompare(b.slug);
    })
    .map((item) => ({
      slug: item.slug,
      title: item.title,
      shortTitle: item.shortTitle,
      series: item.series,
      seriesCode: item.seriesCode,
      category: item.category,
      evidenceLevel: item.evidenceLevel,
      evidenceLabel: item.evidenceLabel,
      summary: item.summary,
      canonicalPath: item.canonicalPath,
      canonicalUrl: `${SITE_ORIGIN}${item.canonicalPath}`,
      publishedDate: item.publishedDate,
      updatedDate: item.updatedDate,
      assumptionsSummary: item.assumptionsSummary,
      social: {
        ogImage: `${SITE_ORIGIN}${item.social.ogImage}`,
        ogImageAlt: item.social.ogImageAlt,
        ogWidth: item.social.ogWidth,
        ogHeight: item.social.ogHeight,
        xImage: `${SITE_ORIGIN}${item.social.xImage}`,
        xImageAlt: item.social.xImageAlt,
        xWidth: item.social.xWidth,
        xHeight: item.social.xHeight,
      },
    }));

  return {
    schemaVersion: 1,
    catalog: {
      title: CATALOG_SOCIAL.title,
      canonicalPath: CATALOG_SOCIAL.canonicalPath,
      canonicalUrl: `${SITE_ORIGIN}${CATALOG_SOCIAL.canonicalPath}`,
      ogImage: `${SITE_ORIGIN}${CATALOG_SOCIAL.ogImage}`,
      xImage: `${SITE_ORIGIN}${CATALOG_SOCIAL.xImage}`,
    },
    artifacts: published,
  };
}

export function getPublishedArtifactAllowlist(repoRoot = process.cwd()) {
  const artifacts = loadArtifacts(repoRoot, { validateFiles: true });
  const files = [...ARTIFACT_SHELL_FILES];
  for (const shellFile of ARTIFACT_SHELL_FILES) {
    assertSafeRegularFile(repoRoot, shellFile);
  }
  const catalogOg = inspectPng(resolve(repoRoot, "artifacts/social/og.png"));
  if (catalogOg.width !== CATALOG_SOCIAL.ogWidth || catalogOg.height !== CATALOG_SOCIAL.ogHeight) {
    throw new Error(
      `Catalog OG PNG mismatch: got ${catalogOg.width}x${catalogOg.height}, expected ${CATALOG_SOCIAL.ogWidth}x${CATALOG_SOCIAL.ogHeight}`,
    );
  }
  const catalogX = inspectPng(resolve(repoRoot, "artifacts/social/x.png"));
  if (catalogX.width !== CATALOG_SOCIAL.xWidth || catalogX.height !== CATALOG_SOCIAL.xHeight) {
    throw new Error(
      `Catalog X PNG mismatch: got ${catalogX.width}x${catalogX.height}, expected ${CATALOG_SOCIAL.xWidth}x${CATALOG_SOCIAL.xHeight}`,
    );
  }

  for (const artifact of artifacts) {
    if (artifact.status !== "published") continue;
    for (const relFile of artifact.publishFiles) {
      files.push(`artifacts/${artifact.slug}/${relFile}`);
    }
  }
  return { artifacts, files };
}

export function validatePublicDiscoveryConsistency({
  artifacts,
  catalogHtml,
  sitemapXml,
  siteOrigin = SITE_ORIGIN,
}) {
  const errors = [];
  const published = artifacts.filter((item) => item.status === "published");
  const nonPublished = artifacts.filter((item) => item.status !== "published");
  const publishedBySlug = new Map(published.map((item) => [item.slug, item]));
  const nonPublishedSlugs = new Set(nonPublished.map((item) => item.slug));

  // 1. Catalog cards (data-artifact-slug + canonical href inside each card)
  const cardSlugs = [];
  const cardPattern = /<article\b[^>]*class="[^"]*\bartifact-card\b[^"]*"[^>]*>([\s\S]*?)<\/article>/gi;
  for (const match of catalogHtml.matchAll(cardPattern)) {
    const tag = match[0].slice(0, match[0].indexOf(">") + 1);
    const body = match[1];
    const slugMatch = tag.match(/\bdata-artifact-slug="([^"]+)"/);
    if (!slugMatch) {
      errors.push("Catalog card <article class=\"artifact-card\"> is missing data-artifact-slug");
      continue;
    }
    const slug = slugMatch[1];
    cardSlugs.push(slug);
    const expectedHref = `/artifacts/${slug}`;
    if (!body.includes(`href="${expectedHref}"`)) {
      errors.push(`Catalog card for "${slug}" is missing canonical link href="${expectedHref}"`);
    }
  }

  const cardCounts = new Map();
  for (const slug of cardSlugs) {
    cardCounts.set(slug, (cardCounts.get(slug) || 0) + 1);
  }
  for (const [slug, count] of cardCounts) {
    if (nonPublishedSlugs.has(slug)) {
      errors.push(`Non-published artifact "${slug}" must not appear in catalog cards`);
    } else if (!publishedBySlug.has(slug)) {
      errors.push(`Unknown artifact slug "${slug}" appears in catalog cards`);
    } else if (count !== 1) {
      errors.push(`Published artifact "${slug}" appears ${count} times in catalog cards (expected 1)`);
    }
  }
  for (const item of published) {
    if (!cardCounts.has(item.slug)) {
      errors.push(`Published artifact "${item.slug}" is missing from catalog cards`);
    }
  }
  for (const item of nonPublished) {
    if (catalogHtml.includes(`/artifacts/${item.slug}`)) {
      errors.push(`Non-published artifact "${item.slug}" is referenced in catalog HTML`);
    }
  }

  // 2. Catalog JSON-LD ItemList
  const ldMatch = catalogHtml.match(
    /<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/i,
  );
  if (!ldMatch) {
    errors.push("Catalog HTML is missing JSON-LD structured data");
  } else {
    let ld;
    try {
      ld = JSON.parse(ldMatch[1]);
    } catch (error) {
      errors.push(`Catalog JSON-LD is invalid JSON: ${error.message}`);
    }
    if (ld) {
      const items = ld?.mainEntity?.itemListElement;
      if (!Array.isArray(items)) {
        errors.push("Catalog JSON-LD must define mainEntity.itemListElement as an array");
      } else {
        const ldUrlCounts = new Map();
        const positions = [];
        for (const entry of items) {
          const url = entry?.url;
          if (typeof url !== "string" || !url.startsWith(`${siteOrigin}/artifacts/`)) {
            errors.push(`Catalog JSON-LD item has invalid artifact URL: ${String(url)}`);
            continue;
          }
          ldUrlCounts.set(url, (ldUrlCounts.get(url) || 0) + 1);
          positions.push(entry?.position);
        }
        const expectedPositions = published.map((_, index) => index + 1);
        if (JSON.stringify(positions) !== JSON.stringify(expectedPositions)) {
          errors.push(
            `Catalog JSON-LD item positions ${JSON.stringify(positions)} must be sequential ${JSON.stringify(expectedPositions)}`,
          );
        }
        for (const [url, count] of ldUrlCounts) {
          const slug = url.slice(`${siteOrigin}/artifacts/`.length);
          if (nonPublishedSlugs.has(slug)) {
            errors.push(`Non-published artifact "${slug}" must not appear in catalog JSON-LD`);
          } else if (!publishedBySlug.has(slug)) {
            errors.push(`Unknown artifact URL "${url}" appears in catalog JSON-LD`);
          } else if (count !== 1) {
            errors.push(`Published artifact "${slug}" appears ${count} times in catalog JSON-LD (expected 1)`);
          }
        }
        for (const item of published) {
          const expectedUrl = `${siteOrigin}${item.canonicalPath}`;
          if (!ldUrlCounts.has(expectedUrl)) {
            errors.push(`Published artifact "${item.slug}" is missing from catalog JSON-LD (${expectedUrl})`);
          }
        }
      }
    }
  }

  // 3. Sitemap consistency
  const locs = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
  const catalogUrl = `${siteOrigin}${CATALOG_SOCIAL.canonicalPath}`;
  const catalogLocCount = locs.filter((loc) => loc === catalogUrl).length;
  if (catalogLocCount !== 1) {
    errors.push(`Sitemap must include "${catalogUrl}" exactly once (found ${catalogLocCount})`);
  }
  const artifactLocs = locs.filter((loc) => loc.startsWith(`${siteOrigin}/artifacts/`));
  const sitemapCounts = new Map();
  for (const loc of artifactLocs) {
    sitemapCounts.set(loc, (sitemapCounts.get(loc) || 0) + 1);
  }
  for (const [loc, count] of sitemapCounts) {
    const slug = loc.slice(`${siteOrigin}/artifacts/`.length);
    if (nonPublishedSlugs.has(slug)) {
      errors.push(`Non-published artifact "${slug}" must not appear in sitemap.xml`);
    } else if (!publishedBySlug.has(slug)) {
      errors.push(`Unknown artifact URL "${loc}" appears in sitemap.xml`);
    } else if (count !== 1) {
      errors.push(`Published artifact "${slug}" appears ${count} times in sitemap.xml (expected 1)`);
    }
  }
  for (const item of published) {
    const expectedUrl = `${siteOrigin}${item.canonicalPath}`;
    if (!sitemapCounts.has(expectedUrl)) {
      errors.push(`Published artifact "${item.slug}" is missing from sitemap.xml (${expectedUrl})`);
    }
  }

  return errors;
}

export function syncManifest(repoRoot = process.cwd(), { write = false, validateFiles = false } = {}) {
  const artifacts = loadArtifacts(repoRoot, { validateFiles });
  const manifest = buildManifestObject(artifacts);
  const expectedJson = `${JSON.stringify(manifest, null, 2)}\n`;
  const manifestPath = resolve(repoRoot, "artifacts/manifest.json");
  if (write) {
    writeFileSync(manifestPath, expectedJson, "utf8");
    return { manifest, changed: true };
  }
  if (!existsSync(manifestPath)) {
    throw new Error("Missing artifacts/manifest.json. Run: node scripts/artifacts-lib.mjs --write-manifest");
  }
  const actualJson = readFileSync(manifestPath, "utf8");
  if (actualJson !== expectedJson) {
    throw new Error(
      "artifacts/manifest.json is out of sync with artifacts/*/artifact.json. Run: node scripts/artifacts-lib.mjs --write-manifest",
    );
  }
  return { manifest, changed: false };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const write = process.argv.includes("--write-manifest");
  const skipFiles = process.argv.includes("--skip-files");
  const result = syncManifest(process.cwd(), { write, validateFiles: !skipFiles });
  console.log(
    write
      ? `Wrote artifacts/manifest.json with ${result.manifest.artifacts.length} published artifact(s).`
      : `Verified artifacts/manifest.json with ${result.manifest.artifacts.length} published artifact(s).`,
  );
}
