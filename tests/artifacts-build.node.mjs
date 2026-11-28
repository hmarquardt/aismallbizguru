import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  validatePublishFilePath,
  validateArtifactMetadata,
  loadArtifacts,
  buildManifestObject,
  getPublishedArtifactAllowlist,
  validatePublicDiscoveryConsistency,
  SITE_ORIGIN,
} from "../scripts/artifacts-lib.mjs";

function makeMinimalPng(width, height) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(13, 0);
  const type = Buffer.from("IHDR", "ascii");
  const data = Buffer.alloc(13);
  data.writeUInt32BE(width, 0);
  data.writeUInt32BE(height, 4);
  data[8] = 8; // bit depth
  data[9] = 6; // RGBA
  const crc = Buffer.alloc(4);
  return Buffer.concat([sig, length, type, data, crc]);
}

function sampleMeta(overrides = {}) {
  return {
    schemaVersion: 1,
    slug: "sample-tool",
    title: "Sample Tool",
    shortTitle: "Sample",
    series: "Decision Tools",
    seriesCode: "TOOL-999",
    status: "published",
    evidenceLevel: "concept",
    evidenceLabel: "Concept · Illustrative",
    category: "Testing",
    summary: "Sample summary for allowlist testing.",
    canonicalPath: "/artifacts/sample-tool",
    publishedDate: "2026-11-28",
    updatedDate: "2026-11-28",
    assumptionsSummary: "Illustrative only.",
    ctaLabel: "Discuss this tool",
    social: {
      ogTitle: "Sample Tool | AI Small Business Guru",
      ogDescription: "Sample OG description.",
      xTitle: "Sample Tool",
      xDescription: "Sample X description.",
      cardEyebrow: "Artifact Library",
      cardHeadline: "Sample Tool",
      cardSubheadline: "Sample subheadline.",
      cardMetrics: [{ label: "State", value: "Concept" }],
      ogImage: "/artifacts/sample-tool/social/og.png",
      ogImageAlt: "Sample OG alt",
      ogWidth: 1200,
      ogHeight: 630,
      xImage: "/artifacts/sample-tool/social/x.png",
      xImageAlt: "Sample X alt",
      xWidth: 1200,
      xHeight: 675,
    },
    publishFiles: ["index.html", "social/og.png", "social/x.png"],
    ...overrides,
  };
}

test("validatePublishFilePath rejects traversal, hidden paths, artifact.json, and unknown extensions", () => {
  for (const bad of [
    "../styles.css",
    "social/../../README.md",
    "/etc/passwd",
    "social\\og.png",
    ".env",
    "social/.hidden.png",
    "artifact.json",
    "methodology.md",
    "notes.txt",
    "draft.bak",
    "script.sh",
    "index.html\0.png",
    "",
  ]) {
    assert.ok(validatePublishFilePath(bad), `Expected rejection for "${bad}"`);
  }
  for (const good of [
    "index.html",
    "calculator.js",
    "styles.css",
    "social/og.png",
    "diagram.svg",
  ]) {
    assert.equal(validatePublishFilePath(good), null, `Expected acceptance for "${good}"`);
  }
});

test("validateArtifactMetadata enforces slug match, evidence taxonomy, social paths, and required files", () => {
  assert.deepEqual(validateArtifactMetadata(sampleMeta(), "sample-tool"), []);

  const wrongSlug = validateArtifactMetadata(sampleMeta(), "other-folder");
  assert.ok(wrongSlug.some((err) => err.includes("does not match directory")));

  const badEvidence = validateArtifactMetadata(
    sampleMeta({ evidenceLevel: "marketing-hype" }),
    "sample-tool",
  );
  assert.ok(badEvidence.some((err) => err.includes("evidenceLevel")));

  const missingOg = validateArtifactMetadata(
    sampleMeta({ publishFiles: ["index.html", "social/x.png"] }),
    "sample-tool",
  );
  assert.ok(missingOg.some((err) => err.includes("social/og.png")));
});

test("draft artifacts are excluded from manifest and build allowlist, and source-only files never leak", () => {
  const tmp = mkdtempSync(join(tmpdir(), "aisbg-artifacts-"));
  try {
    mkdirSync(join(tmp, "artifacts/social"), { recursive: true });
    writeFileSync(join(tmp, "artifacts/index.html"), "<!doctype html>");
    writeFileSync(join(tmp, "artifacts/artifacts.css"), "body {}");
    writeFileSync(join(tmp, "artifacts/social/og.png"), makeMinimalPng(1200, 630));
    writeFileSync(join(tmp, "artifacts/social/x.png"), makeMinimalPng(1200, 675));

    // Published artifact with extra private/source files sitting in its folder
    mkdirSync(join(tmp, "artifacts/sample-tool/social"), { recursive: true });
    writeFileSync(
      join(tmp, "artifacts/sample-tool/artifact.json"),
      JSON.stringify(sampleMeta()),
    );
    writeFileSync(join(tmp, "artifacts/sample-tool/index.html"), "<!doctype html>");
    writeFileSync(join(tmp, "artifacts/sample-tool/methodology.md"), "# Internal notes");
    writeFileSync(join(tmp, "artifacts/sample-tool/secret-draft.txt"), "do not publish");
    writeFileSync(
      join(tmp, "artifacts/sample-tool/social/og.png"),
      makeMinimalPng(1200, 630),
    );
    writeFileSync(
      join(tmp, "artifacts/sample-tool/social/x.png"),
      makeMinimalPng(1200, 675),
    );

    // Draft artifact must never appear in manifest or allowlist
    mkdirSync(join(tmp, "artifacts/unreleased-draft"), { recursive: true });
    writeFileSync(
      join(tmp, "artifacts/unreleased-draft/artifact.json"),
      JSON.stringify(
        sampleMeta({
          slug: "unreleased-draft",
          status: "draft",
          canonicalPath: "/artifacts/unreleased-draft",
          social: {
            ...sampleMeta().social,
            ogImage: "/artifacts/unreleased-draft/social/og.png",
            xImage: "/artifacts/unreleased-draft/social/x.png",
          },
          publishFiles: ["index.html"],
        }),
      ),
    );
    writeFileSync(join(tmp, "artifacts/unreleased-draft/index.html"), "<!doctype html>");

    const all = loadArtifacts(tmp, { validateFiles: true });
    const manifest = buildManifestObject(all);
    writeFileSync(
      join(tmp, "artifacts/manifest.json"),
      `${JSON.stringify(manifest, null, 2)}\n`,
    );

    assert.equal(manifest.artifacts.length, 1);
    assert.equal(manifest.artifacts[0].slug, "sample-tool");

    const { files } = getPublishedArtifactAllowlist(tmp);
    assert.ok(files.includes("artifacts/sample-tool/index.html"));
    assert.ok(files.includes("artifacts/sample-tool/social/og.png"));
    assert.ok(files.includes("artifacts/sample-tool/social/x.png"));
    assert.ok(!files.some((f) => f.includes("unreleased-draft")));
    assert.ok(!files.some((f) => f.includes("methodology.md")));
    assert.ok(!files.some((f) => f.includes("secret-draft.txt")));
    assert.ok(!files.some((f) => f.endsWith("artifact.json")));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("symlinks and invalid PNG dimensions are rejected", () => {
  const tmp = mkdtempSync(join(tmpdir(), "aisbg-symlink-"));
  try {
    mkdirSync(join(tmp, "artifacts/sample-tool/social"), { recursive: true });
    writeFileSync(join(tmp, "outside.html"), "secret");
    writeFileSync(
      join(tmp, "artifacts/sample-tool/artifact.json"),
      JSON.stringify(sampleMeta()),
    );
    symlinkSync(join(tmp, "outside.html"), join(tmp, "artifacts/sample-tool/index.html"));
    writeFileSync(
      join(tmp, "artifacts/sample-tool/social/og.png"),
      makeMinimalPng(1200, 630),
    );
    writeFileSync(
      join(tmp, "artifacts/sample-tool/social/x.png"),
      makeMinimalPng(1200, 675),
    );

    assert.throws(() => loadArtifacts(tmp, { validateFiles: true }), /Symlinks are not permitted/);

    // Replace symlink with real file, break OG PNG dimensions
    rmSync(join(tmp, "artifacts/sample-tool/index.html"));
    writeFileSync(join(tmp, "artifacts/sample-tool/index.html"), "<!doctype html>");
    writeFileSync(
      join(tmp, "artifacts/sample-tool/social/og.png"),
      makeMinimalPng(800, 400),
    );
    assert.throws(
      () => loadArtifacts(tmp, { validateFiles: true }),
      /OG PNG dimensions mismatch/,
    );
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

const SITE = SITE_ORIGIN;
const CATALOG_URL = `${SITE}/artifacts`;

function discoveryArtifact(slug, status = "published") {
  return { slug, status, canonicalPath: `/artifacts/${slug}` };
}

function artifactUrl(slug) {
  return `${SITE}/artifacts/${slug}`;
}

function catalogCard(slug, { dataArtifactSlug = true, href = `/artifacts/${slug}` } = {}) {
  const slugAttr = dataArtifactSlug ? ` data-artifact-slug="${slug}"` : "";
  const link = href === null ? "" : `<a href="${href}">Open artifact</a>`;
  return `<article class="artifact-card"${slugAttr}><h3>${slug}</h3>${link}</article>`;
}

function listItem(url, position = 1) {
  return { "@type": "ListItem", position, url };
}

function buildCatalogHtml({
  cards = [],
  itemListElement = [],
  includeJsonLd = true,
  jsonLdBody = null,
  extraHtml = "",
} = {}) {
  const jsonLd = includeJsonLd
    ? `<script type="application/ld+json">${
        jsonLdBody ??
        JSON.stringify({
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          mainEntity: { "@type": "ItemList", itemListElement },
        })
      }</script>`
    : "";
  return [
    "<!doctype html>",
    '<html lang="en">',
    `<head><title>Artifact Library</title>${jsonLd}</head>`,
    "<body>",
    "<main>",
    ...cards,
    extraHtml,
    "</main>",
    "</body>",
    "</html>",
  ].join("\n");
}

function sitemapFromLocs(locs) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...locs.map((loc) => `  <url><loc>${loc}</loc></url>`),
    "</urlset>",
    "",
  ].join("\n");
}

function buildSitemap(slugs, { catalogLocs = [CATALOG_URL], extraLocs = [] } = {}) {
  return sitemapFromLocs([...catalogLocs, ...slugs.map(artifactUrl), ...extraLocs]);
}

function validDiscoveryFixture() {
  return {
    artifacts: [
      discoveryArtifact("sample-tool", "published"),
      discoveryArtifact("unreleased-draft", "draft"),
      discoveryArtifact("retired-tool", "archived"),
    ],
    catalogHtml: buildCatalogHtml({
      cards: [catalogCard("sample-tool")],
      itemListElement: [listItem(artifactUrl("sample-tool"), 1)],
    }),
    sitemapXml: buildSitemap(["sample-tool"]),
  };
}

test("validatePublicDiscoveryConsistency accepts one published artifact alongside draft and archived artifacts", () => {
  const fixture = validDiscoveryFixture();

  assert.deepEqual(validatePublicDiscoveryConsistency(fixture), []);

  // The fixture only exposes the published artifact on public surfaces.
  assert.ok(!fixture.catalogHtml.includes("unreleased-draft"));
  assert.ok(!fixture.catalogHtml.includes("retired-tool"));
  assert.ok(!fixture.sitemapXml.includes("unreleased-draft"));
  assert.ok(!fixture.sitemapXml.includes("retired-tool"));
});

test("validatePublicDiscoveryConsistency honors an explicit siteOrigin", () => {
  const origin = "https://staging.example.com";
  const errors = validatePublicDiscoveryConsistency({
    artifacts: [discoveryArtifact("sample-tool", "published")],
    catalogHtml: buildCatalogHtml({
      cards: [catalogCard("sample-tool")],
      itemListElement: [listItem(`${origin}/artifacts/sample-tool`, 1)],
    }),
    sitemapXml: sitemapFromLocs([`${origin}/artifacts`, `${origin}/artifacts/sample-tool`]),
    siteOrigin: origin,
  });

  assert.deepEqual(errors, []);
});


test("validatePublicDiscoveryConsistency reports a published artifact missing from cards, JSON-LD, or sitemap", () => {
  const { artifacts } = validDiscoveryFixture();
  const publishedCard = catalogCard("sample-tool");
  const publishedItem = listItem(artifactUrl("sample-tool"), 1);

  assert.deepEqual(
    validatePublicDiscoveryConsistency({
      artifacts,
      catalogHtml: buildCatalogHtml({ cards: [], itemListElement: [publishedItem] }),
      sitemapXml: buildSitemap(["sample-tool"]),
    }),
    ['Published artifact "sample-tool" is missing from catalog cards'],
  );

  assert.deepEqual(
    validatePublicDiscoveryConsistency({
      artifacts,
      catalogHtml: buildCatalogHtml({ cards: [publishedCard], itemListElement: [] }),
      sitemapXml: buildSitemap(["sample-tool"]),
    }),
    [
      "Catalog JSON-LD item positions [] must be sequential [1]",
      `Published artifact "sample-tool" is missing from catalog JSON-LD (${artifactUrl("sample-tool")})`,
    ],
  );

  assert.deepEqual(
    validatePublicDiscoveryConsistency({
      artifacts,
      catalogHtml: buildCatalogHtml({ cards: [publishedCard], includeJsonLd: false }),
      sitemapXml: buildSitemap(["sample-tool"]),
    }),
    ["Catalog HTML is missing JSON-LD structured data"],
  );

  assert.deepEqual(
    validatePublicDiscoveryConsistency({
      artifacts,
      catalogHtml: buildCatalogHtml({
        cards: [publishedCard],
        itemListElement: [publishedItem],
      }),
      sitemapXml: buildSitemap([]),
    }),
    [`Published artifact "sample-tool" is missing from sitemap.xml (${artifactUrl("sample-tool")})`],
  );
});

test("validatePublicDiscoveryConsistency detects duplicated published entries", () => {
  const { artifacts } = validDiscoveryFixture();
  const publishedCard = catalogCard("sample-tool");
  const publishedItem = listItem(artifactUrl("sample-tool"), 1);

  assert.deepEqual(
    validatePublicDiscoveryConsistency({
      artifacts,
      catalogHtml: buildCatalogHtml({
        cards: [publishedCard, publishedCard],
        itemListElement: [publishedItem],
      }),
      sitemapXml: buildSitemap(["sample-tool"]),
    }),
    ['Published artifact "sample-tool" appears 2 times in catalog cards (expected 1)'],
  );

  assert.deepEqual(
    validatePublicDiscoveryConsistency({
      artifacts,
      catalogHtml: buildCatalogHtml({
        cards: [publishedCard],
        itemListElement: [publishedItem, listItem(artifactUrl("sample-tool"), 2)],
      }),
      sitemapXml: buildSitemap(["sample-tool"]),
    }),
    [
      "Catalog JSON-LD item positions [1,2] must be sequential [1]",
      'Published artifact "sample-tool" appears 2 times in catalog JSON-LD (expected 1)',
    ],
  );

  assert.deepEqual(
    validatePublicDiscoveryConsistency({
      artifacts,
      catalogHtml: buildCatalogHtml({
        cards: [publishedCard],
        itemListElement: [publishedItem],
      }),
      sitemapXml: buildSitemap(["sample-tool"], { extraLocs: [artifactUrl("sample-tool")] }),
    }),
    ['Published artifact "sample-tool" appears 2 times in sitemap.xml (expected 1)'],
  );
});


test("validatePublicDiscoveryConsistency rejects draft and archived artifacts on every public surface", () => {
  const { artifacts } = validDiscoveryFixture();
  const publishedCard = catalogCard("sample-tool");
  const publishedItem = listItem(artifactUrl("sample-tool"), 1);

  for (const slug of ["unreleased-draft", "retired-tool"]) {
    assert.deepEqual(
      validatePublicDiscoveryConsistency({
        artifacts,
        catalogHtml: buildCatalogHtml({
          cards: [publishedCard, catalogCard(slug)],
          itemListElement: [publishedItem],
        }),
        sitemapXml: buildSitemap(["sample-tool"]),
      }),
      [
        `Non-published artifact "${slug}" must not appear in catalog cards`,
        `Non-published artifact "${slug}" is referenced in catalog HTML`,
      ],
      `Expected card rejection for ${slug}`,
    );

    assert.deepEqual(
      validatePublicDiscoveryConsistency({
        artifacts,
        catalogHtml: buildCatalogHtml({
          cards: [publishedCard],
          itemListElement: [publishedItem],
          extraHtml: `<a href="/artifacts/${slug}">Preview</a>`,
        }),
        sitemapXml: buildSitemap(["sample-tool"]),
      }),
      [`Non-published artifact "${slug}" is referenced in catalog HTML`],
      `Expected HTML link rejection for ${slug}`,
    );

    assert.deepEqual(
      validatePublicDiscoveryConsistency({
        artifacts,
        catalogHtml: buildCatalogHtml({
          cards: [publishedCard],
          itemListElement: [listItem(artifactUrl(slug), 1)],
        }),
        sitemapXml: buildSitemap(["sample-tool"]),
      }),
      [
        `Non-published artifact "${slug}" is referenced in catalog HTML`,
        `Non-published artifact "${slug}" must not appear in catalog JSON-LD`,
        `Published artifact "sample-tool" is missing from catalog JSON-LD (${artifactUrl("sample-tool")})`,
      ],
      `Expected JSON-LD rejection for ${slug}`,
    );

    assert.deepEqual(
      validatePublicDiscoveryConsistency({
        artifacts,
        catalogHtml: buildCatalogHtml({
          cards: [publishedCard],
          itemListElement: [publishedItem],
        }),
        sitemapXml: buildSitemap(["sample-tool"], { extraLocs: [artifactUrl(slug)] }),
      }),
      [`Non-published artifact "${slug}" must not appear in sitemap.xml`],
      `Expected sitemap rejection for ${slug}`,
    );
  }
});


test("validatePublicDiscoveryConsistency rejects unknown or stale artifact slugs", () => {
  const { artifacts } = validDiscoveryFixture();
  const publishedCard = catalogCard("sample-tool");
  const publishedItem = listItem(artifactUrl("sample-tool"), 1);

  assert.deepEqual(
    validatePublicDiscoveryConsistency({
      artifacts,
      catalogHtml: buildCatalogHtml({
        cards: [publishedCard, catalogCard("stale-tool")],
        itemListElement: [publishedItem],
      }),
      sitemapXml: buildSitemap(["sample-tool"]),
    }),
    ['Unknown artifact slug "stale-tool" appears in catalog cards'],
  );

  assert.deepEqual(
    validatePublicDiscoveryConsistency({
      artifacts,
      catalogHtml: buildCatalogHtml({
        cards: [publishedCard],
        itemListElement: [publishedItem, listItem(artifactUrl("stale-tool"), 2)],
      }),
      sitemapXml: buildSitemap(["sample-tool"]),
    }),
    [
      "Catalog JSON-LD item positions [1,2] must be sequential [1]",
      `Unknown artifact URL "${artifactUrl("stale-tool")}" appears in catalog JSON-LD`,
    ],
  );

  assert.deepEqual(
    validatePublicDiscoveryConsistency({
      artifacts,
      catalogHtml: buildCatalogHtml({
        cards: [publishedCard],
        itemListElement: [publishedItem],
      }),
      sitemapXml: buildSitemap(["sample-tool"], { extraLocs: [artifactUrl("stale-tool")] }),
    }),
    [`Unknown artifact URL "${artifactUrl("stale-tool")}" appears in sitemap.xml`],
  );
});

test("validatePublicDiscoveryConsistency requires data-artifact-slug and a canonical href on catalog cards", () => {
  const { artifacts } = validDiscoveryFixture();
  const publishedItem = listItem(artifactUrl("sample-tool"), 1);

  assert.deepEqual(
    validatePublicDiscoveryConsistency({
      artifacts,
      catalogHtml: buildCatalogHtml({
        cards: [
          catalogCard("sample-tool"),
          catalogCard("sample-tool", { dataArtifactSlug: false }),
        ],
        itemListElement: [publishedItem],
      }),
      sitemapXml: buildSitemap(["sample-tool"]),
    }),
    ['Catalog card <article class="artifact-card"> is missing data-artifact-slug'],
  );

  for (const href of [null, "/artifacts/sample-tool/", "/artifacts/other-tool"]) {
    assert.deepEqual(
      validatePublicDiscoveryConsistency({
        artifacts,
        catalogHtml: buildCatalogHtml({
          cards: [catalogCard("sample-tool", { href })],
          itemListElement: [publishedItem],
        }),
        sitemapXml: buildSitemap(["sample-tool"]),
      }),
      ['Catalog card for "sample-tool" is missing canonical link href="/artifacts/sample-tool"'],
      `Expected canonical href error for href=${String(href)}`,
    );
  }
});


test("validatePublicDiscoveryConsistency rejects mismatched canonical URLs and broken sitemap catalog entries", () => {
  const { artifacts } = validDiscoveryFixture();
  const publishedCard = catalogCard("sample-tool");
  const publishedItem = listItem(artifactUrl("sample-tool"), 1);
  const validSitemap = buildSitemap(["sample-tool"]);

  // JSON-LD pointing at the wrong domain
  assert.deepEqual(
    validatePublicDiscoveryConsistency({
      artifacts,
      catalogHtml: buildCatalogHtml({
        cards: [publishedCard],
        itemListElement: [
          publishedItem,
          listItem("https://example.com/artifacts/sample-tool", 2),
        ],
      }),
      sitemapXml: validSitemap,
    }),
    ["Catalog JSON-LD item has invalid artifact URL: https://example.com/artifacts/sample-tool"],
  );

  // JSON-LD canonical URL with a trailing slash
  assert.deepEqual(
    validatePublicDiscoveryConsistency({
      artifacts,
      catalogHtml: buildCatalogHtml({
        cards: [publishedCard],
        itemListElement: [listItem(`${artifactUrl("sample-tool")}/`, 1)],
      }),
      sitemapXml: validSitemap,
    }),
    [
      `Unknown artifact URL "${artifactUrl("sample-tool")}/" appears in catalog JSON-LD`,
      `Published artifact "sample-tool" is missing from catalog JSON-LD (${artifactUrl("sample-tool")})`,
    ],
  );

  // Sitemap canonical URL with a trailing slash
  assert.deepEqual(
    validatePublicDiscoveryConsistency({
      artifacts,
      catalogHtml: buildCatalogHtml({
        cards: [publishedCard],
        itemListElement: [publishedItem],
      }),
      sitemapXml: buildSitemap(["sample-tool"], {
        extraLocs: [`${artifactUrl("sample-tool")}/`],
      }),
    }),
    [`Unknown artifact URL "${artifactUrl("sample-tool")}/" appears in sitemap.xml`],
  );

  // Sitemap canonical URL on the wrong domain leaves the published page uncrawled
  assert.deepEqual(
    validatePublicDiscoveryConsistency({
      artifacts,
      catalogHtml: buildCatalogHtml({
        cards: [publishedCard],
        itemListElement: [publishedItem],
      }),
      sitemapXml: sitemapFromLocs([CATALOG_URL, "https://example.com/artifacts/sample-tool"]),
    }),
    [`Published artifact "sample-tool" is missing from sitemap.xml (${artifactUrl("sample-tool")})`],
  );

  // Duplicated /artifacts catalog URL
  assert.deepEqual(
    validatePublicDiscoveryConsistency({
      artifacts,
      catalogHtml: buildCatalogHtml({
        cards: [publishedCard],
        itemListElement: [publishedItem],
      }),
      sitemapXml: buildSitemap(["sample-tool"], { catalogLocs: [CATALOG_URL, CATALOG_URL] }),
    }),
    [`Sitemap must include "${CATALOG_URL}" exactly once (found 2)`],
  );

  // Missing /artifacts catalog URL
  assert.deepEqual(
    validatePublicDiscoveryConsistency({
      artifacts,
      catalogHtml: buildCatalogHtml({
        cards: [publishedCard],
        itemListElement: [publishedItem],
      }),
      sitemapXml: buildSitemap(["sample-tool"], { catalogLocs: [] }),
    }),
    [`Sitemap must include "${CATALOG_URL}" exactly once (found 0)`],
  );
});

