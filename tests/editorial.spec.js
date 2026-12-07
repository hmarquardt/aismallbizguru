import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const origin = "https://aismallbizguru.com";
const path = "/articles/stop-settling-for-software-that-almost-works";
const title = "Stop Settling for Software That Almost Works";

for (const width of [320, 768, 901, 1440]) {
  test(`article and index are readable and navigable at ${width}px`, async ({ page, browserName }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.route("https://analytics.aismallbizguru.com/**", route => route.fulfill({ status: 204 }));
    await page.goto("/articles/");
    await expect(page).toHaveURL(/\/articles$/);
    for (const article of [false, true]) {
      if (article) await page.getByRole("link", { name: title, exact: true }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(article ? title : "Articles");
      await page.waitForLoadState("load");
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toBeVisible();
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
    }
    await page.reload();
    // macOS WebKit uses Option-Tab to visit links with default keyboard settings.
    await page.keyboard.press(browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("main")).toBeFocused();
    if (width <= 900) {
      const menu = page.getByRole("button", { name: "Menu" });
      await menu.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(menu).toBeFocused();
    }
  });
}

test("feed, sitemap, schema and preview describe the same public article", async ({ page, request }) => {
  await page.goto(path);
  const schema = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
  expect(schema).toMatchObject({ "@type": "BlogPosting", headline: title, url: origin + path, datePublished: "2026-12-07" });
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", schema.url);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", schema.image);
  await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute("content", schema.image);
  const img = await request.get(new URL(schema.image).pathname);
  expect(img.status()).toBe(200);
  expect((await img.body()).readUInt32BE(16)).toBe(1200);
  for (const [file, selector] of [["rss.xml", "item guid"], ["sitemap.xml", "url loc"]]) {
    const response = await request.get("/" + file);
    expect(response.status()).toBe(200);
    const urls = await page.evaluate(({ xml, selector }) => {
      const doc = new DOMParser().parseFromString(xml, "application/xml");
      if (doc.querySelector("parsererror")) throw Error("Invalid XML");
      return [...doc.querySelectorAll(selector)].map(node => node.textContent);
    }, { xml: await response.text(), selector });
    expect(urls.filter(url => url === schema.url)).toHaveLength(1);
  }
});

test("reading requires elapsed visible time and depth, and article links retain their source path", async ({ page }) => {
  const events = [];
  await page.route("https://analytics.aismallbizguru.com/**", route => {
    if (route.request().method() === "POST") events.push(route.request().postDataJSON());
    return route.fulfill({ status: 204 });
  });
  await page.clock.install();
  await page.goto(path + "?utm_source=x&utm_medium=social&utm_campaign=stop-settling-for-software-that-almost-works");
  await expect.poll(() => events.find(e => e.kind === "pageview")?.utm.campaign).toBe("stop-settling-for-software-that-almost-works");
  await page.clock.fastForward(31000);
  expect(events.some(e => e.name === "article_engaged")).toBe(false);
  const cta = page.getByRole("link", { name: /whether building it makes sense/ });
  await cta.scrollIntoViewIfNeeded();
  await expect.poll(() => events.filter(e => e.name === "article_engaged").length).toBe(1);
  await cta.click();
  await expect.poll(() => events.some(e => e.name === "contact_cta_click" && e.path === path)).toBe(true);
  await page.goto(path);
  await page.getByRole("link", { name: "bakery demand simulator", exact: true }).click();
  await expect.poll(() => events.some(e => e.name === "artifact_catalog_click" && e.path === path && e.props.artifact === "bakery-demand-forecast")).toBe(true);
});

test("all published articles lead to reachable internal destinations and assets", async ({ page, request }) => {
  await page.goto("/articles");
  const articles = await page.locator(".editorial-card h2 a").evaluateAll(nodes => nodes.map(node => node.href));
  expect(articles.length).toBeGreaterThan(0);
  for (const article of articles) {
    await page.goto(article);
    const paths = await page.locator("a[href], img[src]").evaluateAll(nodes => {
      const urls = nodes.map(node => new URL(node.href || node.src));
      return [...new Set(urls.filter(url => url.origin === location.origin).map(url => url.pathname))];
    });
    for (const path of paths) expect((await request.get(path)).status(), path).toBe(200);
  }
});
