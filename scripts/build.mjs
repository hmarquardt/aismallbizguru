import { mkdir, copyFile, writeFile, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { getPublishedArtifactAllowlist } from "./artifacts-lib.mjs";

import { publishEditorial } from "./editorial.mjs";

const CORE_FILES = [
  "index.html",
  "getting-started.html",
  "contact.html",
  "work.html",
  "work/worth-looking-up.html",
  "work/fruiting-forecast.html",
  "styles.css",
  "articles.css",
  "article.js",
  "getting-started.css",
  "contact.css",
  "work.css",
  "site.js",
  "getting-started.js",
  "analytics.js",
  "contact.js",
  "images/work/worth-looking-up-desktop.jpg",
  "images/work/worth-looking-up-mobile.jpg",
  "images/work/fruiting-forecast-desktop.jpg",
  "images/work/fruiting-forecast-results.jpg",
  "images/work/fruiting-forecast-mobile.jpg",
  "favicon.svg",
  "robots.txt",
  "sitemap.xml",
  "404.html",
];

const { artifacts, files: artifactFiles } = getPublishedArtifactAllowlist(process.cwd());
const publishFiles = [...CORE_FILES, ...artifactFiles];

await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });
for (const file of publishFiles) {
  await mkdir(dirname(`dist/${file}`), { recursive: true });
  await copyFile(file, `dist/${file}`);
}
publishEditorial(process.cwd(), "dist", artifacts);
await writeFile(
  "dist/version.json",
  JSON.stringify({
    commit: execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim(),
  }) + "\n",
);
