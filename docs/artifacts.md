# Artifact Library Publishing Guide

The Artifact Library at `https://aismallbizguru.com/artifacts` publishes durable,
evidence-labeled small-business AI calculators, interactive demonstrations, and
*One Business. One Problem. One Automation.* (OBOPOA) case studies as static
assets on the existing Cloudflare Worker (`aismallbizguru-site`).

## Architecture & Source of Truth

- **Per-artifact source of truth:** `artifacts/<slug>/artifact.json` defines all
  validated metadata, evidence state, social card copy/dimensions, and the
  explicit `publishFiles` list for that artifact.
- **Derived public index:** `artifacts/manifest.json` is generated from all
  `status: "published"` `artifact.json` files by `scripts/artifacts-lib.mjs`.
  Never hand-edit `manifest.json`; regenerate it and let `npm run check` catch
  drift.
- **Strict allowlist publishing:** `scripts/build.mjs` copies only explicitly
  approved core site files plus the validated allowlist from
  `getPublishedArtifactAllowlist()`. Draft/archived artifacts, `artifact.json`,
  `methodology.md`, symlinks, traversal paths, hidden files, and disallowed
  extensions are never copied into `dist/`.
- **Clean URLs without Worker changes:** `wrangler.json` uses
  `assets.html_handling: "drop-trailing-slash"`, so `artifacts/index.html` and
  `artifacts/<slug>/index.html` serve directly at `/artifacts` and
  `/artifacts/<slug>` with HTTP 200 and no new Worker routes or bindings.

## Evidence Taxonomy

Every artifact must declare one of four evidence levels in `artifact.json` and
display it prominently in its initial HTML:

| `evidenceLevel` | Meaning |
| --- | --- |
| `concept` | Mathematical model or framework with illustrative example inputs; no claim of measured real-world savings. |
| `synthetic-test` | Working workflow demo run on clearly labeled synthetic inputs, showing exact input and output. |
| `measured` | Timed or benchmarked run with documented test setup, costs, and failure modes. |
| `validated-case-study` | Real small-business deployment with verified outcomes and clear scope limits. |

## Adding a New Artifact

1. **Create the artifact folder:** `artifacts/<slug>/` (lowercase kebab-case).
2. **Author `artifact.json`:** Copy `artifacts/ai-subscription-roi/artifact.json`
   and update `slug`, `title`, `series`, `seriesCode`, `status`,
   `evidenceLevel`, `evidenceLabel`, `canonicalPath`, dates, `social`, and
   `publishFiles`. Keep `status: "draft"` while working if you want it excluded
   from builds.
3. **Author `methodology.md`:** Document exact inputs, formulas or test setup,
   assumptions, and limitations. Keep source notes honest—never present
   illustrative numbers as verified outcomes.
4. **Build `index.html` (and optional client JS):**
   - Load `/styles.css`, `/artifacts/artifacts.css`, `/site.js`, and
     `/analytics.js`. Never load third-party scripts, fonts, or stylesheets.
   - Include complete initial-HTML metadata: `<title>`, `<meta name="description">`,
     `<link rel="canonical">`, `og:*` (including `og:image`, `og:image:width`,
     `og:image:height`, `og:image:alt`), `twitter:*` (`summary_large_image`),
     and JSON-LD (`<script type="application/ld+json">`).
   - Use absolute `https://aismallbizguru.com/...` URLs for canonical and social
     images.
   - Match the site-wide `AISBG_DEPLOY_FOOTER` version across all public HTML
     pages when committing changes.
   - Provide a working zero-JS fallback view with the default illustrative state.
5. **Render branded OG/X PNG cards:**
   ```sh
   npm run render:cards
   ```
   This regenerates `artifacts/social/{og,x}.png` and
   `artifacts/<slug>/social/{og,x}.png` (`1200x630` and `1200x675`) via headless
   Chromium and verifies PNG signatures and IHDR dimensions. Visually inspect
   the rendered PNGs before committing.
6. **Sync `artifacts/manifest.json`:**
   ```sh
   npm run artifacts:manifest
   ```
7. **Register discovery & validation:**
   - Add a catalog card (`<article class="artifact-card" data-artifact-slug="<slug>">`) in
     `artifacts/index.html` with a canonical link `href="/artifacts/<slug>"` and add the item
     to its JSON-LD `ItemList` with sequential `position`.
   - Add `https://aismallbizguru.com/artifacts/<slug>` to `sitemap.xml`.
   - Add `artifacts/<slug>/index.html` to the `html-validate` list in
     `package.json`.
   - `npm run check` automatically verifies that every `status: "published"` artifact
     appears **exactly once** across the catalog cards, catalog JSON-LD, and `sitemap.xml`,
     and that `draft`/`archived` artifacts never appear in public discovery.
   - Add unit tests for any calculation/workflow logic and Playwright E2E checks.
8. **Verify everything locally before opening a PR:**
   ```sh
   npm run check
   npm run build
   npm test
   ```

## Social Preview Verification

Social crawlers (X, LinkedIn, Slack, Facebook) read initial HTML without
executing JavaScript. After building, verify both HTML metadata and image assets
against the local Cloudflare runtime (`npm run preview:cloudflare`):

```sh
curl -s http://127.0.0.1:8177/artifacts/ai-subscription-roi | grep -E 'canonical|og:|twitter:|application/ld\+json'
curl -sI http://127.0.0.1:8177/artifacts/ai-subscription-roi/social/og.png
curl -sI http://127.0.0.1:8177/artifacts/ai-subscription-roi/social/x.png
```

After an approved merge to `main` and completion of `.github/workflows/production.yml`,
repeat the same `curl` checks against `https://aismallbizguru.com` to confirm
public availability. Note that X caches social cards and does not guarantee
identical rendering across clients.
