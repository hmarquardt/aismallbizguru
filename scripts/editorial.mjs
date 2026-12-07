import assert from "node:assert/strict";
import { readFileSync, readdirSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import MarkdownIt from "markdown-it";
import { SITE_ORIGIN, assertSafeRegularFile, inspectPng } from "./artifacts-lib.mjs";

const markdown = new MarkdownIt({ html: false });
const escape = markdown.utils.escapeHtml;
const brand = "AI Small Business Guru";
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const nonempty = (s) => typeof s === "string" && Boolean(s.trim());
const list = (items) => Array.isArray(items) && items.every(nonempty) && new Set(items).size === items.length;
const displayDate = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });
const pathOf = (a) => `/articles/${a.slug}`;
const cover = (a) => `${pathOf(a)}/${a.image}`;

export function loadPublishedArticles(root) {
  const dir = join(root, "content/articles");
  const articles = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const slug = entry.name;
    assert(entry.isDirectory() && slugPattern.test(slug) && slug !== "index", `Invalid article folder: ${slug}`);
    const prefix = `content/articles/${slug}/`;
    const file = assertSafeRegularFile(root, prefix + "article.md");
    const match = readFileSync(file, "utf8").replaceAll("\r\n", "\n").match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    assert(match, `${slug}: expected JSON front matter between --- lines`);
    const a = JSON.parse(match[1]);
    assert(a.slug === slug && ["published", "draft"].includes(a.status), `${slug}: invalid slug or status`);
    if (a.status === "draft") continue;
    for (const key of ["title", "subtitle", "description", "author", "category", "imageAlt"]) {
      assert(nonempty(a[key]), `${slug}: missing ${key}`);
    }
    for (const key of ["tags", "relatedArticles", "relatedArtifacts"]) {
      assert(list(a[key]), `${slug}: invalid ${key}`);
    }
    for (const date of [a.published, a.modified]) {
      assert(/^\d{4}-\d{2}-\d{2}$/.test(date) && new Date(date).toISOString().slice(0, 10) === date, `${slug}: invalid date`);
    }
    assert(a.modified >= a.published, `${slug}: modified before publication`);
    assert(Array.isArray(a.sources ?? []) && (a.sources ?? []).every(s => s && nonempty(s.title) && /^https:\/\//.test(s.url) && URL.canParse(s.url)), `${slug}: invalid sources`);
    assert(/^[a-z0-9-]+\.png$/.test(a.image), `${slug}: expected PNG filename`);
    const imageFile = assertSafeRegularFile(root, prefix + a.image);
    const { width, height } = inspectPng(imageFile);
    assert(width === 1200 && height === 630, `${slug}: expected 1200 × 630 cover`);
    assert(nonempty(match[2]), `${slug}: missing body`);
    const body = markdown.render(match[2]);
    assert(!/<h1>/.test(body), `${slug}: start sections at h2`);
    const minutes = Math.max(1, Math.ceil(body.replace(/<[^>]+>/g, " ").trim().split(/\s+/).length / 220));
    articles.push({ ...a, body, imageFile, minutes });
  }
  return articles.sort((a, b) => b.published.localeCompare(a.published) || a.slug.localeCompare(b.slug));
}

function byline(a) {
  const date = (value) => `<time datetime="${value}">${displayDate.format(new Date(value))}</time>`;
  const updated = a.modified === a.published ? "" : ` · Updated ${date(a.modified)}`;
  return `<p class="editorial-meta">${escape(a.author)} · ${date(a.published)}${updated} · ${a.minutes} min read</p>`;
}

function card(a, label) {
  return `<div class="editorial-card">
    <img src="${cover(a)}" width="1200" height="630" alt="${escape(a.imageAlt)}">
    <div><p class="eyebrow">${escape(label)}</p><h2><a href="${pathOf(a)}">${escape(a.title)}</a></h2>
    <p>${escape(a.subtitle)}</p>${byline(a)}</div></div>`;
}

function page({ title, description, path, article, image, schema, header, footer, main }) {
  const url = SITE_ORIGIN + path;
  const tags = [
    ["og:title", title], ["og:description", description], ["og:url", url], ["og:type", article ? "article" : "website"],
    ["og:site_name", brand], ["twitter:card", image ? "summary_large_image" : "summary"], ["twitter:title", title], ["twitter:description", description],
  ];
  if (image) tags.push(["og:image", SITE_ORIGIN + cover(image)], ["og:image:alt", image.imageAlt], ["og:image:width", "1200"], ["og:image:height", "630"], ["twitter:image", SITE_ORIGIN + cover(image)], ["twitter:image:alt", image.imageAlt]);
  if (article) tags.push(["article:published_time", article.published], ["article:modified_time", article.modified], ["article:section", article.category]);
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} | ${brand}</title><meta name="description" content="${escape(description)}">
<link rel="canonical" href="${url}"><link rel="alternate" type="application/rss+xml" title="${brand} articles" href="/rss.xml">
${tags.map(([key, value]) => `<meta ${key.startsWith("twitter:") ? "name" : "property"}="${key}" content="${escape(value)}">`).join("\n")}
<script type="application/ld+json">${JSON.stringify(schema).replaceAll("<", "\\u003c")}</script>
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/articles.css">
<script src="/site.js" defer></script><script src="/analytics.js" defer></script>${article ? '<script src="/article.js" defer></script>' : ""}</head>
<body><a class="skip-link" href="#main">Skip to content</a>${header}
<main id="main" tabindex="-1" class="wrap editorial"><nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> / ${article ? '<a href="/articles">Articles</a> / ' : ""}<span aria-current="page">${escape(title)}</span></nav>${main}</main>
${footer}</body></html>\n`;
}

function links(title, items) {
  if (!items.length) return "";
  return `<section class="editorial-links"><h2>${title}</h2><ul>${items.map(({ title, url }) => `<li><a href="${escape(url)}">${escape(title)}</a></li>`).join("")}</ul></section>`;
}

export function publishEditorial(root, out, artifacts) {
  const articles = loadPublishedArticles(root);
  const artifactMap = new Map(artifacts.filter(a => a.status === "published").map(a => [a.slug, a]));
  const homePath = join(out, "index.html");
  const home = readFileSync(homePath, "utf8");
  const header = home.match(/<header class="site-header">[\s\S]*?<\/header>/)[0].replaceAll('href="#', 'href="/#').replace('href="/#main"', 'href="/"');
  const footer = home.match(/<footer class="wrap footer">[\s\S]*?<\/footer>/)[0].replace('href="#main"', 'href="/"').replace("</footer>", '<a href="/rss.xml">Article RSS feed</a></footer>');
  const section = join(out, "articles");
  mkdirSync(section, { recursive: true });
  for (const a of articles) {
    const recommendations = a.relatedArticles.map(slug => {
      const related = articles.find(other => other.slug === slug && other !== a);
      assert(related, `${a.slug}: invalid related article ${slug}`);
      return { title: related.title, url: pathOf(related) };
    });
    const demos = a.relatedArtifacts.map(slug => {
      const demo = artifactMap.get(slug);
      assert(demo, `${a.slug}: invalid related artifact ${slug}`);
      return { title: demo.title, url: demo.canonicalPath };
    });
    const schema = {
      "@context": "https://schema.org", "@type": "BlogPosting", headline: a.title, description: a.description,
      url: SITE_ORIGIN + pathOf(a), mainEntityOfPage: SITE_ORIGIN + pathOf(a),
      datePublished: a.published, dateModified: a.modified, articleSection: a.category, keywords: a.tags,
      image: SITE_ORIGIN + cover(a), author: { "@type": a.author === brand ? "Organization" : "Person", name: a.author },
      publisher: { "@type": "Organization", name: brand, "@id": SITE_ORIGIN + "/#organization" },
    };
    const main = `<article class="article-column"><header class="editorial-heading"><p class="eyebrow">${escape(a.category)}</p><h1>${escape(a.title)}</h1>
    <p class="editorial-deck">${escape(a.subtitle)}</p>${byline(a)}</header>
    <img src="${cover(a)}" width="1200" height="630" alt="${escape(a.imageAlt)}">
    <div class="article-copy" data-editorial-body>${a.body}</div>
    ${links("Working demonstrations", demos)}${links("Related articles", recommendations)}${links("Sources", a.sources ?? [])}</article>`;
    const folder = join(section, a.slug);
    mkdirSync(folder, { recursive: true });
    copyFileSync(a.imageFile, join(folder, a.image));
    writeFileSync(join(folder, "index.html"), page({ ...a, article: a, image: a, path: pathOf(a), main, schema, header, footer }));
  }
  const path = "/articles";
  const description = "Practical perspectives on software, AI and the work of running a small business.";
  const main = `<header class="editorial-heading"><h1>Articles</h1><p class="editorial-deck">${description}</p></header>${articles.map(a => card(a, a.category)).join("")}`;
  writeFileSync(join(section, "index.html"), page({ title: "Articles", description, path, image: articles[0], footer, header: header.replace('href="/articles"', 'href="/articles" aria-current="page"'), main, schema: { "@context": "https://schema.org", "@type": "CollectionPage", name: "Articles", url: SITE_ORIGIN + path } }));
  assert(home.includes("<!-- latest-editorial -->"), "Missing homepage editorial slot");
  const feature = articles.length ? card(articles[0], "Latest article") : "";
  writeFileSync(homePath, home.replace("<!-- latest-editorial -->", () => feature));
  const items = articles.map(a => {
    const url = SITE_ORIGIN + pathOf(a);
    return `<item><title>${escape(a.title)}</title><link>${url}</link><guid>${url}</guid><description>${escape(a.description)}</description><pubDate>${new Date(a.published).toUTCString()}</pubDate><category>${escape(a.category)}</category></item>`;
  });
  writeFileSync(join(out, "rss.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${brand} Articles</title><link>${SITE_ORIGIN}/articles</link><description>${description}</description><language>en-US</language><atom:link href="${SITE_ORIGIN}/rss.xml" rel="self" type="application/rss+xml"/>${items.join("\n")}</channel></rss>\n`);
  const sitemap = join(out, "sitemap.xml");
  const additions = [`<url><loc>${SITE_ORIGIN}/articles</loc></url>`, ...articles.map(a => `<url><loc>${SITE_ORIGIN + pathOf(a)}</loc><lastmod>${a.modified}</lastmod></url>`)];
  writeFileSync(sitemap, readFileSync(sitemap, "utf8").replace("</urlset>", additions.join("\n") + "</urlset>"));
}
