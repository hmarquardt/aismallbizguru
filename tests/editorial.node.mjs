import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { publishEditorial, loadPublishedArticles } from "../scripts/editorial.mjs";
import { renderEditorialInventory } from "../scripts/editorial-inventory.mjs";

const slug = "stop-settling-for-software-that-almost-works";
const source = readFileSync(`content/articles/${slug}/article.md`, "utf8");
const [, front, body] = source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
const meta = JSON.parse(front);

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "editorial-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const out = join(root, "dist");
  mkdirSync(out);
  cpSync("index.html", join(out, "index.html"));
  cpSync("sitemap.xml", join(out, "sitemap.xml"));
  function add(overrides) {
    const a = { ...meta, relatedArticles: [], relatedArtifacts: [], ...overrides };
    const dir = join(root, "content/articles", a.slug);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "article.md"), `---\n${JSON.stringify(a)}\n---\n${body}`);
    cpSync(`content/articles/${slug}/cover.png`, join(dir, "cover.png"));
    writeFileSync(join(dir, "research.txt"), "private notes");
  }
  return { root, out, add };
}

test("a second article updates every discovery surface while draft text and assets stay private", t => {
  const { root, out, add } = fixture(t);
  add({});
  add({ slug: "unreleased", title: "PRIVATE DRAFT", status: "draft" });
  add({ slug: "next-story", title: "Bread & butter", published: "2026-12-09", modified: "2026-12-10", relatedArticles: [slug] });
  publishEditorial(root, out, []);
  assert.deepEqual(readdirSync(join(out, "articles")).sort(), [slug, "index.html", "next-story"].sort());
  assert.deepEqual(readdirSync(join(out, "articles/next-story")).sort(), ["cover.png", "index.html"]);
  for (const file of ["index.html", "articles/index.html", "rss.xml", "sitemap.xml", "articles/next-story/index.html"]) {
    const html = readFileSync(join(out, file), "utf8");
    assert.match(html, /\/articles\/next-story/);
    assert.doesNotMatch(html, /unreleased|PRIVATE DRAFT|research\.txt/);
  }
  const story = readFileSync(join(out, "articles/next-story/index.html"), "utf8");
  assert.match(story, /Related articles/);
  assert.match(story, /Updated <time datetime="2026-12-10"/);
  assert.match(readFileSync(join(out, "rss.xml"), "utf8"), /Bread &amp; butter/);
});

test("published metadata errors fail the build before release", t => {
  const { root, add, out } = fixture(t);
  for (const override of [{ author: "" }, { status: "publshed" }, { published: "2026-02-31" }, { image: "../cover.png" }, { tags: "tools" }, { sources: [{}] }]) {
    add(override);
    assert.throws(() => loadPublishedArticles(root));
  }
  add({ relatedArticles: ["unpublished"] });
  assert.throws(() => publishEditorial(root, out, []), /invalid related article/);
  add({ relatedArtifacts: ["missing-demo"] });
  assert.throws(() => publishEditorial(root, out, []), /invalid related artifact/);
});

test("generated editorial inventory matches canonical article, artifact and backlog sources", () => {
  const actual = readFileSync("docs/editorial/inventory.md", "utf8");
  const expected = renderEditorialInventory(process.cwd());
  assert.equal(actual, expected, "docs/editorial/inventory.md is out of sync; run npm run editorial:inventory");
});
