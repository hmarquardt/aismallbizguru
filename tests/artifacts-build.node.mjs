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
