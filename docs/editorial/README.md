# Publishing an article

## From research to draft

Use the existing daily AI Small Business Guru research workflow as the intake. At review time, take one relevant item from its output, save the original source URL and date, and add the owner's decision, the claim to check and a potential demonstration to the [backlog](backlog.md). Aim for two substantive pieces each week. A pitch can wait for evidence. Use daily X discussion and matching Facebook promotion between releases.

1. Branch from current main. Create a directory under `content/articles/` named for the intended permanent lowercase, hyphenated slug. Copy [template.md](template.md) there as `article.md`. Keep the status set to `draft` while writing. Incomplete drafts can omit the image.
2. Use the JSON front matter shown in the template. Match the slug to the directory. Set the actual author, category, tags, subtitle and search description. Both dates are ISO calendar dates. Set the publication date and initial modification date to the day of release. Changing to `published` includes a story immediately on deployment, regardless of its date.
3. Supply one compressed 1200 × 630 PNG in that directory. Use a short lowercase filename with hyphens and a meaningful image description. Include only that filename in `image`. Use the brand's paper, forest green and restrained accent, a recognizable business activity and large type. Check at 300 pixels wide. See the [launch cover](../../content/articles/stop-settling-for-software-that-almost-works/cover.png).
4. Write Markdown with headings starting at level two. Raw HTML is disabled. Use slashless canonical links. Use article and artifact slugs in the two related lists. Both lists can be empty. Only published targets are allowed. Optional `sources` entries have a descriptive `title` and an absolute HTTPS `url`.
5. Open primary sources, record the publication date, and distinguish the measured outcome from the business implication. Try every linked demo. Mark synthetic fixtures, hypothetical scenarios and estimates. Check prices, claimed savings, attributions and permissions. A reviewer should be able to reproduce the link checks and explain the strongest limitation in the piece.

## Preview and publication

Set the reviewed article to `published` on the feature branch for a full preview. Run `npm run editorial:inventory` to refresh the [editorial inventory](inventory.md), then run `npm ci`, `npm run check`, `npm run build` and `npm test`. Use `npm run preview:cloudflare` for local inspection. The build generates the latest homepage feature, date-sorted index, article, image, RSS and sitemap. A second story requires only its Markdown and cover. Source files, extra assets, notes, templates and draft directories stay outside the published set.

Inspect the narrowest layout, navigation with the keyboard, headings, image contrast and link destinations. Check the share title, image, image description, canonical, date and Article structured data in the initial HTML. Open the generated XML. Push the branch and open a PR to main. Review the diff and wait for validation, then merge under the repository's normal rules. The production workflow deploys main and verifies its commit over HTTPS.

On the apex domain, compare /version.json with the main merge commit. Retrieve /articles, the article, /rss.xml, /sitemap.xml and the image. Verify final URLs, status codes, MIME types, expected article identity and image dimensions. Check trailing-slash redirects and tagged URLs. Confirm the story appears on the homepage. Archive the PR, Actions run and verification results with the release. Static-only checks can miss routing or cache failures.

## Distribution and measurement

Use a short variant for standard X posts, a longer post where the account supports it, a separate discussion prompt and a Facebook page post. Use the verified absolute article URL with `utm_source=x` or `facebook`, `utm_medium=social`, and one lowercase hyphenated campaign for the release. An optional `utm_content` distinguishes creatives. Keep internal links clean. A human publishes the posts.

Review distinct article sessions, referrer hosts and campaign rows in the CFLab analytics dashboard or through the reusable read-only queries in [analytics.md](analytics.md) (which exclude the `editorial-launch-verification` verification campaign and its sessions while preserving those rows for audit). Source, medium and campaign are stored on the incoming pageview. The browser also supports content and term. The dashboard's campaign aggregation groups by the first three. Source “x” matches the existing Artifact Library report. That report filters artifact paths, so use the editorial queries in [analytics.md](analytics.md) for article review.

For engagement, count distinct sessions with `article_engaged` on the article path. It fires once per page load when the page has been visible continuously for 30 seconds and the viewport has reached the midpoint of the body. It is a reading opportunity. It cannot establish comprehension. Count `artifact_catalog_click` and `contact_cta_click` on that same path. The artifact slug is available on catalog clicks.

To review contact conversions, filter article pageviews by pathname and optionally campaign, then match later `contact_submit` events on the same site and anonymous session within 30 minutes. Count each submitting session once. The contact event requires a successful server response. A mailto click measures intent only. A session can touch multiple stories, so report those matches as assisted conversions. No campaign parameter is copied to an inquiry. Privacy opt-outs, blocked requests, separate tabs, expiry and cross-device visits limit coverage. Raw records have a finite retention window (currently 90 days). Do not infer customers or revenue from small samples.

## Corrections

Edit the original Markdown, retain the slug and publication date, advance the modification date and include a dated correction in the body for material changes. Recheck the primary evidence and all affected links, run the publication checks, then verify the updated public date and sitemap lastmod. Add a correction to social copy if the original promotion repeated the affected claim.
