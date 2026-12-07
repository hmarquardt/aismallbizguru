# Editorial launch baseline · December 7, 2026

The clean main branch and the public version.json both identified eb3789f3f99f10daf280e2c44bc829d518052a5f. Public HTTPS GETs returned 200 for the homepage, /getting-started, /contact, /artifacts, /robots.txt and /sitemap.xml. Both /articles/ and /rss.xml returned 404. The homepage led with “Better Tools. Less Busywork. All Yours.” and contained service and ownership sections. Nine published Artifact Library entries had metadata, evidence labels, rendered pages and social cards. No article source, index or feed existed.

The static build copies an explicit file list and the validated artifact allowlist. The production workflow validates pull requests, then validates main again before deploying the site Worker and checking the served commit. Static Assets drops trailing slashes. Keep that canonical convention for articles, including links, RSS and sitemap. The existing getting-started guide is implemented and remains linked.

## Decisions and release criteria

- Generate static pages from Markdown with JSON front matter. Use a maintained Markdown parser at build time. Keep the published set as the sole input for cards, article pages, images, sitemap additions and RSS. Reuse the artifact metadata and existing navigation, mobile menu, colors, contact form and organization identity.
- Use the publication as the byline for the inaugural institutional editorial. Source the economic argument and qualify what the studies measured. Link three existing interactive demos with synthetic inputs.
- CFLab's current collector reads body.utm and stores source, medium, campaign, content and term. Its reporting code groups by source, medium and campaign. The existing browser client sends exactly those optional UTM fields and the pathname. Preserve click, submission, opt-out and session behavior. Use one bounded event for reading engagement. Keep CFLab read-only.
- Publish through a checked PR and the existing main workflow. Success requires the exact deployed revision, successful public GETs, valid discovery metadata, usable article and artifact links, accessible layouts and a repeatable second-article build. A local preview alone cannot establish publication.

A read-only launch-day query of production analytics found an existing campaign using source `x`, medium `social` and an artifact's slug as the campaign. The flagship uses that convention with its article slug. The production read returned seven historical site pageviews with a populated UTM source. These are baseline records, not editorial launch results.
