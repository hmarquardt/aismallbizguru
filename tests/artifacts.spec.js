import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function parsePngDimensions(buffer) {
  expect(buffer.length).toBeGreaterThan(24);
  expect(buffer.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
  expect(buffer.subarray(12, 16).toString("ascii")).toBe("IHDR");
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

const artifactPages = [
  {
    slug: "artifacts-index",
    path: "/artifacts",
    heading: "Working tools.",
    canonical: "https://aismallbizguru.com/artifacts",
    ogImage: "/artifacts/social/og.png",
    xImage: "/artifacts/social/x.png",
  },
  {
    slug: "ai-subscription-roi",
    path: "/artifacts/ai-subscription-roi",
    heading: "AI Subscription",
    canonical: "https://aismallbizguru.com/artifacts/ai-subscription-roi",
    ogImage: "/artifacts/ai-subscription-roi/social/og.png",
    xImage: "/artifacts/ai-subscription-roi/social/x.png",
  },
];

for (const width of [320, 390, 768, 1440]) {
  test(`artifact pages are responsive, accessible, and error-free at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));

    for (const target of artifactPages) {
      const response = await page.goto(`.${target.path}`);
      expect(response.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(
        target.heading,
      );
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        "href",
        target.canonical,
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);

      const brokenImages = await page
        .locator("main img")
        .evaluateAll((images) =>
          images
            .filter((img) => !img.complete || img.naturalWidth === 0)
            .map((img) => img.getAttribute("src")),
        );
      expect(brokenImages).toEqual([]);

      const accessibility = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect(accessibility.violations).toEqual([]);

      await page.screenshot({
        path: `test-results/${target.slug}-${width}.png`,
        fullPage: true,
      });
    }
    expect(errors).toEqual([]);
  });
}

test("homepage links cleanly to /artifacts, the ROI calculator, and /contact", async ({
  page,
}) => {
  await page.goto("./");
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Artifacts" })
    .click();
  await expect(page).toHaveURL(/\/artifacts$/);
  await page.getByRole("link", { name: /Open calculator/ }).click();
  await expect(page).toHaveURL(/\/artifacts\/ai-subscription-roi$/);
  await page.getByRole("link", { name: /Talk through an AI workflow/ }).click();
  await expect(page).toHaveURL(/\/contact$/);
});

test("ROI calculator updates dynamically, supports presets, validates errors, and makes no extra network calls", async ({
  page,
}) => {
  const unexpectedRequests = [];
  page.on("request", (req) => {
    const url = req.url();
    if (
      !url.startsWith("http://127.0.0.1:8176") &&
      !url.startsWith("https://analytics.aismallbizguru.com")
    ) {
      unexpectedRequests.push(url);
    }
  });

  await page.goto("./artifacts/ai-subscription-roi");

  // Default illustrative values
  await expect(page.locator('[data-output="verdict-badge"]')).toHaveText(
    "Breaks even in Year 1",
  );
  await expect(page.locator('[data-output="first-year-total-cost"]')).toHaveText(
    "$2,350",
  );
  await expect(page.locator('[data-output="break-even-monthly"]')).toHaveText(
    "3.0 hrs/mo",
  );

  // Switch to over-subscribed tool sprawl preset -> negative ROI
  const sprawlBtn = page.getByRole("button", { name: /Tool sprawl/ });
  await sprawlBtn.click();
  await expect(sprawlBtn).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-output="verdict-badge"]')).toHaveAttribute(
    "data-verdict-state",
    "negative",
  );
  await expect(page.locator('[data-output="payback-months"]')).toContainText(
    /Never/i,
  );

  // Keyboard interaction: focus Reset defaults button and activate via Enter
  const resetBtn = page.getByRole("button", { name: "Reset defaults" });
  await resetBtn.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#annual-subscription")).toHaveValue("240");
  await expect(page.locator('[data-output="first-year-total-cost"]')).toHaveText(
    "$2,350",
  );

  // Custom user inputs: 0 subscription, 0 usage, 10 setup hrs, 0 upkeep, $100/hr, 2 hrs/mo saved
  const form = page.locator("#roi-calculator-form");
  await form.getByLabel(/Annual subscription per seat/).fill("0");
  await form.getByLabel(/Number of seats/).fill("1");
  await form.getByLabel(/Extra monthly usage/).fill("0");
  await form.getByLabel(/Hourly value of time/).fill("100");
  await form.getByLabel(/One-time setup/).fill("10");
  await form.getByLabel(/Ongoing monthly upkeep/).fill("0");
  await form.getByLabel(/Expected gross time saved/).fill("2");

  // Total cost = $1,000, monthly savings = $200/mo -> payback = 5.0 months, net = +$1,400
  await expect(page.locator('[data-output="first-year-total-cost"]')).toHaveText(
    "$1,000",
  );
  await expect(page.locator('[data-output="payback-months"]')).toHaveText(
    "5.0 months",
  );
  await expect(page.locator('[data-output="first-year-net"]').first()).toHaveText(
    "+$1,400",
  );

  // Invalid input handling: hourlyValue = 0
  await page.getByLabel(/Hourly value of time/).fill("0");
  await expect(page.locator("#hourly-value")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.locator("#error-hourly-value")).toBeVisible();
  await expect(page.locator('[data-output="verdict-badge"]')).toHaveAttribute(
    "data-verdict-state",
    "invalid",
  );

  expect(unexpectedRequests).toEqual([]);
});

test("ROI page remains readable with JavaScript disabled", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  const response = await page.goto(
    `${process.env.SITE_URL || "http://127.0.0.1:8176"}/artifacts/ai-subscription-roi`,
  );
  expect(response.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "ROI Calculator",
  );
  await expect(page.locator('[data-output="first-year-total-cost"]')).toHaveText(
    "$2,350",
  );
  await expect(page.locator("#methodology")).toBeVisible();
  await context.close();
});

test("crawler-style HTTP GET receives initial-HTML social metadata, valid PNG cards, and never exposes source-only files", async ({
  request,
}) => {
  for (const target of artifactPages) {
    const res = await request.get(`.${target.path}`, { maxRedirects: 0 });
    expect(res.status()).toBe(200);
    const html = await res.text();
    const escapedCanonical = target.canonical.replace(
      /[.*+?^${}()|[\]\\]/g,
      "\\$&",
    );
    expect(html).toMatch(
      new RegExp(`<link\\s+rel="canonical"\\s+href="${escapedCanonical}"`),
    );
    expect(html).toContain(
      `content="https://aismallbizguru.com${target.ogImage}"`,
    );
    expect(html).toContain(
      `content="https://aismallbizguru.com${target.xImage}"`,
    );
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain('type="application/ld+json"');

    // Trailing slash normalizes cleanly to the canonical no-slash URL
    const slashRes = await request.get(`.${target.path}/`, { maxRedirects: 0 });
    expect([301, 307, 308]).toContain(slashRes.status());
    expect(slashRes.headers().location).toMatch(
      new RegExp(`${target.path}$`),
    );

    // Verify public OG PNG
    const ogRes = await request.get(`.${target.ogImage}`);
    expect(ogRes.status()).toBe(200);
    expect(ogRes.headers()["content-type"]).toContain("image/png");
    const ogDims = parsePngDimensions(await ogRes.body());
    expect(ogDims).toEqual({ width: 1200, height: 630 });

    // Verify public X PNG
    const xRes = await request.get(`.${target.xImage}`);
    expect(xRes.status()).toBe(200);
    expect(xRes.headers()["content-type"]).toContain("image/png");
    const xDims = parsePngDimensions(await xRes.body());
    expect(xDims).toEqual({ width: 1200, height: 675 });
  }

  // Manifest is public and valid JSON
  const manifestRes = await request.get("./artifacts/manifest.json");
  expect(manifestRes.status()).toBe(200);
  const manifest = await manifestRes.json();
  expect(manifest.artifacts.map((a) => a.slug)).toContain("ai-subscription-roi");

  // Source-only files must NOT be published
  for (const privatePath of [
    "/artifacts/ai-subscription-roi/artifact.json",
    "/artifacts/ai-subscription-roi/methodology.md",
    "/AGENTS.md",
    "/BRANDING.md",
    "/README.md",
  ]) {
    const res = await request.get(`.${privatePath}`, { maxRedirects: 0 });
    expect(res.status()).toBe(404);
  }
});
