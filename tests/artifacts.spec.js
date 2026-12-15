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

function isPermittedPageRequest(url, pageOrigin) {
  const parsed = new URL(url);
  if (parsed.origin === pageOrigin) return true;
  if (
    parsed.origin === "https://analytics.aismallbizguru.com" &&
    parsed.pathname === "/collect"
  ) {
    return true;
  }
  const isLiveCustomDomain =
    Boolean(process.env.SITE_URL) && pageOrigin === "https://aismallbizguru.com";
  if (
    isLiveCustomDomain &&
    parsed.origin === "https://static.cloudflareinsights.com" &&
    parsed.pathname.startsWith("/beacon.min.js")
  ) {
    return true;
  }
  return false;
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
  {
    slug: "model-routing-economics",
    path: "/artifacts/model-routing-economics",
    heading: "Model Routing",
    canonical: "https://aismallbizguru.com/artifacts/model-routing-economics",
    ogImage: "/artifacts/model-routing-economics/social/og.png",
    xImage: "/artifacts/model-routing-economics/social/x.png",
  },
  {
    slug: "plumber-service-reports",
    path: "/artifacts/plumber-service-reports",
    heading: "The Plumber:",
    canonical: "https://aismallbizguru.com/artifacts/plumber-service-reports",
    ogImage: "/artifacts/plumber-service-reports/social/og.png",
    xImage: "/artifacts/plumber-service-reports/social/x.png",
  },
  {
    slug: "bakery-demand-forecast",
    path: "/artifacts/bakery-demand-forecast",
    heading: "The Bakery:",
    canonical: "https://aismallbizguru.com/artifacts/bakery-demand-forecast",
    ogImage: "/artifacts/bakery-demand-forecast/social/og.png",
    xImage: "/artifacts/bakery-demand-forecast/social/x.png",
  },
  {
    slug: "retailer-inquiry-triage",
    path: "/artifacts/retailer-inquiry-triage",
    heading: "The Independent Retailer:",
    canonical: "https://aismallbizguru.com/artifacts/retailer-inquiry-triage",
    ogImage: "/artifacts/retailer-inquiry-triage/social/og.png",
    xImage: "/artifacts/retailer-inquiry-triage/social/x.png",
  },
  {
    slug: "landscaper-job-records",
    path: "/artifacts/landscaper-job-records",
    heading: "The Landscaper:",
    canonical: "https://aismallbizguru.com/artifacts/landscaper-job-records",
    ogImage: "/artifacts/landscaper-job-records/social/og.png",
    xImage: "/artifacts/landscaper-job-records/social/x.png",
  },
  {
    slug: "auto-repair-estimate-intake",
    path: "/artifacts/auto-repair-estimate-intake",
    heading: "The Auto Repair Shop:",
    canonical: "https://aismallbizguru.com/artifacts/auto-repair-estimate-intake",
    ogImage: "/artifacts/auto-repair-estimate-intake/social/og.png",
    xImage: "/artifacts/auto-repair-estimate-intake/social/x.png",
  },
  {
    slug: "property-maintenance-triage",
    path: "/artifacts/property-maintenance-triage",
    heading: "The Property Manager:",
    canonical: "https://aismallbizguru.com/artifacts/property-maintenance-triage",
    ogImage: "/artifacts/property-maintenance-triage/social/og.png",
    xImage: "/artifacts/property-maintenance-triage/social/x.png",
  },
  {
    slug: "ai-shopping-readiness",
    path: "/artifacts/ai-shopping-readiness",
    heading: "AI Shopping Readiness:",
    canonical: "https://aismallbizguru.com/artifacts/ai-shopping-readiness",
    ogImage: "/artifacts/ai-shopping-readiness/social/og.png",
    xImage: "/artifacts/ai-shopping-readiness/social/x.png",
  },
  {
    slug: "ai-industry-intelligence-desk",
    path: "/artifacts/ai-industry-intelligence-desk",
    heading: "Build Your Own AI Industry",
    canonical:
      "https://aismallbizguru.com/artifacts/ai-industry-intelligence-desk",
    ogImage: "/artifacts/ai-industry-intelligence-desk/social/og.png",
    xImage: "/artifacts/ai-industry-intelligence-desk/social/x.png",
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

      const pendingImages = () =>
        page
          .locator("main img")
          .evaluateAll((images) =>
            images
              .filter((img) => !img.complete || img.naturalWidth === 0)
              .map((img) => img.getAttribute("src")),
          );
      let brokenImages = await pendingImages();
      if (brokenImages.length) {
        await page.evaluate(() =>
          window.scrollTo(0, document.body.scrollHeight),
        );
        await page.waitForFunction(() =>
          [...document.images].every(
            (img) => img.complete && img.naturalWidth > 0,
          ),
        );
        brokenImages = await pendingImages();
      }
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

test("homepage links cleanly to /artifacts, both calculators, and /contact", async ({
  page,
}) => {
  await page.goto("./");
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Artifacts" })
    .click();
  await expect(page).toHaveURL(/\/artifacts$/);
  await page
    .locator('[data-artifact-slug="ai-subscription-roi"]')
    .getByRole("link", { name: /Open calculator/ })
    .click();
  await expect(page).toHaveURL(/\/artifacts\/ai-subscription-roi$/);
  await page.getByRole("link", { name: /All artifacts/ }).click();
  await expect(page).toHaveURL(/\/artifacts$/);
  await page
    .locator('[data-artifact-slug="model-routing-economics"]')
    .getByRole("link", { name: /Open calculator/ })
    .click();
  await expect(page).toHaveURL(/\/artifacts\/model-routing-economics$/);
  await page
    .getByRole("link", { name: /Review an AI workflow architecture/ })
    .click();
  await expect(page).toHaveURL(/\/contact$/);
});

test("ROI calculator updates dynamically, supports presets, validates errors, and sends zero input telemetry", async ({
  page,
}) => {
  const allRequests = [];
  const interactionRequests = [];
  let trackingInteractions = false;
  page.on("request", (req) => {
    const url = req.url();
    allRequests.push(url);
    if (
      trackingInteractions &&
      !url.includes("/cdn-cgi/rum") &&
      !url.startsWith("https://analytics.aismallbizguru.com/collect") &&
      !url.startsWith("https://static.cloudflareinsights.com/beacon.min.js")
    ) {
      interactionRequests.push(url);
    }
  });

  await page.goto("./artifacts/ai-subscription-roi");
  const pageOrigin = new URL(page.url()).origin;
  await page.waitForLoadState("load");
  trackingInteractions = true;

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
  await form.getByLabel(/Hourly value of time/).fill("0");
  await expect(page.locator("#hourly-value")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.locator("#error-hourly-value")).toBeVisible();
  await expect(page.locator('[data-output="verdict-badge"]')).toHaveAttribute(
    "data-verdict-state",
    "invalid",
  );

  const unexpectedRequests = allRequests.filter(
    (url) => !isPermittedPageRequest(url, pageOrigin),
  );
  expect(unexpectedRequests).toEqual([]);
  expect(interactionRequests).toEqual([]);
});

test("Model Routing calculator contrasts external verification vs. self-grading, supports presets, validates errors, and sends zero input telemetry", async ({
  page,
}) => {
  const allRequests = [];
  const interactionRequests = [];
  let trackingInteractions = false;
  page.on("request", (req) => {
    const url = req.url();
    allRequests.push(url);
    if (
      trackingInteractions &&
      !url.includes("/cdn-cgi/rum") &&
      !url.startsWith("https://analytics.aismallbizguru.com/collect") &&
      !url.startsWith("https://static.cloudflareinsights.com/beacon.min.js")
    ) {
      interactionRequests.push(url);
    }
  });

  await page.goto("./artifacts/model-routing-economics");
  const pageOrigin = new URL(page.url()).origin;
  await page.waitForLoadState("load");
  trackingInteractions = true;

  // Default illustrative values (external verifier wins)
  await expect(page.locator('[data-output="verdict-badge"]')).toHaveAttribute(
    "data-verdict-state",
    "positive",
  );
  await expect(page.locator('[data-output="premium-total-cost"]')).toHaveText(
    "$1,106.00",
  );
  await expect(page.locator('[data-output="routed-total-cost"]')).toHaveText(
    "$1,048.20",
  );
  await expect(page.locator("[data-trap-banner]")).toBeHidden();
  await expect(page.locator("[data-sensitivity-body] tr")).toHaveCount(5);

  // Flip evaluation mode to self-grading -> token-savings trap flips routing negative!
  await page.getByLabel(/Cheap model self-grades/).check();
  await expect(page.locator("#field-self-eval-penalty")).toBeVisible();
  await expect(page.locator("#field-verifier-cost")).toBeHidden();
  await expect(page.locator('[data-output="verdict-badge"]')).toHaveAttribute(
    "data-verdict-state",
    "negative",
  );
  await expect(page.locator("[data-trap-banner]")).toBeVisible();

  // Switch through presets: routing wins vs high escalation overhead
  const winBtn = page.getByRole("button", { name: /Verified invoice extraction/ });
  await winBtn.click();
  await expect(winBtn).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-output="verdict-badge"]')).toHaveAttribute(
    "data-verdict-state",
    "positive",
  );
  await expect(page.locator("[data-trap-banner]")).toBeHidden();

  const complexBtn = page.getByRole("button", { name: /65% escalation/ });
  await complexBtn.click();
  await expect(complexBtn).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-output="verdict-badge"]')).toHaveAttribute(
    "data-verdict-state",
    "negative",
  );

  // Reset via keyboard Enter
  const resetBtn = page.getByRole("button", { name: "Reset defaults" });
  await resetBtn.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#monthly-tasks")).toHaveValue("10000");
  await expect(page.locator('[data-output="verdict-badge"]')).toHaveAttribute(
    "data-verdict-state",
    "positive",
  );

  // Invalid input handling: fractional monthly tasks
  await page.locator("#monthly-tasks").fill("10.5");
  await expect(page.locator("#monthly-tasks")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.locator("#error-monthly-tasks")).toBeVisible();
  await expect(page.locator('[data-output="verdict-badge"]')).toHaveAttribute(
    "data-verdict-state",
    "invalid",
  );

  const unexpectedRequests = allRequests.filter(
    (url) => !isPermittedPageRequest(url, pageOrigin),
  );
  expect(unexpectedRequests).toEqual([]);
  expect(interactionRequests).toEqual([]);
});

test("OBOPOA-001 Plumber demo enforces unknowns, contradiction detection, mandatory approval gate, edit revocation, and shop economics with zero input telemetry", async ({
  page,
}) => {
  const allRequests = [];
  const interactionRequests = [];
  let trackingInteractions = false;
  page.on("request", (req) => {
    const url = req.url();
    allRequests.push(url);
    if (
      trackingInteractions &&
      !url.includes("/cdn-cgi/rum") &&
      !url.startsWith("https://analytics.aismallbizguru.com/collect") &&
      !url.startsWith("https://static.cloudflareinsights.com/beacon.min.js")
    ) {
      interactionRequests.push(url);
    }
  });

  await page.goto("./artifacts/plumber-service-reports");
  const pageOrigin = new URL(page.url()).origin;
  await page.waitForLoadState("load");
  trackingInteractions = true;

  // 1. Complete synthetic fixture: extracted fields present, pricing never invented, approval starts disabled
  await expect(page.locator('[data-draft="customer-name"]')).toContainText(
    "Jordan Ellis (Synthetic)",
  );
  await expect(page.locator('[data-draft="pricing-note"]')).toContainText(
    /Not stated in note/i,
  );
  await expect(page.locator("#approve-draft-btn")).toBeDisabled();
  await expect(page.locator("#copy-report-btn")).toBeDisabled();
  await expect(page.locator("[data-contradiction-box]")).toBeHidden();

  // Check all three review checkboxes -> approve locally -> copy buttons unlock
  await page.locator("#confirm-facts").check();
  await page.locator("#confirm-unknowns").check();
  await page.locator("#confirm-manual-send").check();
  await expect(page.locator("#approve-draft-btn")).toBeEnabled();
  await page.locator("#approve-draft-btn").click();
  await expect(page.locator('[data-approval="status-badge"]')).toHaveAttribute(
    "data-approval-state",
    "approved",
  );
  await expect(page.locator("#copy-report-btn")).toBeEnabled();
  await expect(page.locator("#copy-followup-btn")).toBeEnabled();

  // Editing the note immediately revokes approval!
  await page
    .locator("#technician-note")
    .fill(
      (await page.locator("#technician-note").inputValue()) +
        "\nNote: Verified pilot stayed lit for 10 minutes.",
    );
  await expect(page.locator('[data-approval="status-badge"]')).not.toHaveAttribute(
    "data-approval-state",
    "approved",
  );
  await expect(page.locator("#copy-report-btn")).toBeDisabled();

  // 2. Incomplete synthetic fixture: explicitly marks missing customer/address/materials
  await page.getByRole("button", { name: /Incomplete note/ }).click();
  await expect(page.locator('[data-draft="customer-name"]')).toHaveAttribute(
    "data-missing",
    "true",
  );
  await expect(page.locator('[data-draft="service-address"]')).toHaveAttribute(
    "data-missing",
    "true",
  );
  await expect(page.locator('[data-draft="customer-followup"]')).toContainText(
    "[VERIFY:",
  );

  // 3. Contradictory synthetic fixture: surfaces contradiction box and requires extra confirmation checkbox
  await page.getByRole("button", { name: /Contradictory note/ }).click();
  await expect(page.locator("[data-contradiction-box]")).toBeVisible();
  await expect(page.locator("#wrap-confirm-contradictions")).toBeVisible();
  await page.locator("#confirm-facts").check();
  await page.locator("#confirm-unknowns").check();
  await page.locator("#confirm-manual-send").check();
  // Still disabled until contradiction resolution is explicitly confirmed!
  await expect(page.locator("#approve-draft-btn")).toBeDisabled();
  await page.locator("#confirm-contradictions").check();
  await expect(page.locator("#approve-draft-btn")).toBeEnabled();

  // 4. Empty note handling: surfaces inline validation error and blocks approval
  await page.getByRole("button", { name: "Clear note" }).click();
  await expect(page.locator("#note-error")).toBeVisible();
  await expect(page.locator("#approve-draft-btn")).toBeDisabled();

  // 5. Shop economics calculator: default positive, low-volume preset negative, invalid input error
  await expect(
    page.locator('[data-econ-output="verdict-badge"]'),
  ).toHaveAttribute("data-verdict-state", "positive");
  await page.getByRole("button", { name: /Solo low-volume/ }).click();
  await expect(
    page.locator('[data-econ-output="verdict-badge"]'),
  ).toHaveAttribute("data-verdict-state", "negative");
  await page.locator("#econ-hourly-rate").fill("0");
  await expect(page.locator("#econ-hourly-rate")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.locator("#error-econ-hourly-rate")).toBeVisible();
  await expect(
    page.locator('[data-econ-output="verdict-badge"]'),
  ).toHaveAttribute("data-verdict-state", "invalid");

  const unexpectedRequests = allRequests.filter(
    (url) => !isPermittedPageRequest(url, pageOrigin),
  );
  expect(unexpectedRequests).toEqual([]);
  expect(interactionRequests).toEqual([]);
});

test("OBOPOA-002 Bakery simulator handles stockout censoring, conservative-bake counterexample, insufficient history fallback, custom bake overrides, validation, and zero input telemetry", async ({
  page,
}) => {
  const allRequests = [];
  const interactionRequests = [];
  let trackingInteractions = false;
  page.on("request", (req) => {
    const url = req.url();
    allRequests.push(url);
    if (
      trackingInteractions &&
      !url.includes("/cdn-cgi/rum") &&
      !url.startsWith("https://analytics.aismallbizguru.com/collect") &&
      !url.startsWith("https://static.cloudflareinsights.com/beacon.min.js")
    ) {
      interactionRequests.push(url);
    }
  });

  await page.goto("./artifacts/bakery-demand-forecast");
  const pageOrigin = new URL(page.url()).origin;
  await page.waitForLoadState("load");
  trackingInteractions = true;

  // 1. Default Butter Croissant on Saturday: censoring banner visible, high 75.8% critical fractile,
  // censoring-adjusted mean > naive sold mean, recommended bake > forecast mean
  await expect(page.locator("[data-censoring-banner]")).toBeVisible();
  await expect(page.locator("[data-insufficient-banner]")).toBeHidden();
  await expect(page.locator('[data-output="critical-fractile"]')).toContainText(
    "75.8%",
  );
  const adjustedMeanText = await page
    .locator('[data-output="forecast-mean"]')
    .textContent();
  const naiveMeanText = await page
    .locator('[data-output="naive-mean"]')
    .textContent();
  const adjustedMean = Number.parseFloat(adjustedMeanText);
  const naiveMean = Number.parseFloat(naiveMeanText);
  expect(adjustedMean).toBeGreaterThan(naiveMean);
  const defaultRec = Number.parseInt(
    await page.locator('[data-output="recommended-bake"]').textContent(),
    10,
  );
  expect(defaultRec).toBeGreaterThan(adjustedMean);
  await expect(page.locator("tbody[data-matrix-body] tr")).toHaveCount(3);
  await expect(page.locator("tbody[data-history-body] tr")).toHaveCount(4);

  // 2. Toggle to naive POS sold count -> uplift hides and forecast mean equals naive mean
  await page.getByLabel(/Naive POS sold count/).check();
  await expect(page.locator("#field-stockout-uplift")).toBeHidden();
  const naiveModeMean = Number.parseFloat(
    await page.locator('[data-output="forecast-mean"]').textContent(),
  );
  expect(naiveModeMean).toBeCloseTo(naiveMean, 1);

  // 3. Switch to Seasonal Fruit Tart (high waste counterexample): 40.0% fractile, bake below mean
  const tartBtn = page.getByRole("button", { name: /Seasonal Fruit Tart/ });
  await tartBtn.click();
  await expect(tartBtn).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-output="critical-fractile"]')).toContainText(
    "40.0%",
  );
  const tartMean = Number.parseFloat(
    await page.locator('[data-output="forecast-mean"]').textContent(),
  );
  const tartRec = Number.parseInt(
    await page.locator('[data-output="recommended-bake"]').textContent(),
    10,
  );
  expect(tartRec).toBeLessThan(tartMean);

  // 4. Switch to New Scone (9-day launch history): triggers insufficient comparable weekday fallback
  const sconeBtn = page.getByRole("button", { name: /New Scone/ });
  await sconeBtn.click();
  await expect(sconeBtn).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[data-insufficient-banner]")).toBeVisible();

  // 5. Custom bake override + "Use recommended" button
  await page.locator("#bake-quantity").fill("95");
  await expect(page.locator('[data-output="planned-bake"]')).toContainText("95");
  await page.locator('[data-action="use-recommended"]').click();
  const snappedRec = Number.parseInt(
    await page.locator('[data-output="recommended-bake"]').textContent(),
    10,
  );
  await expect(page.locator("#bake-quantity")).toHaveValue(String(snappedRec));

  // 6. Keyboard Reset defaults restores Butter Croissant
  const resetBtn = page.getByRole("button", { name: "Reset defaults" });
  await resetBtn.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#selling-price")).toHaveValue("4.75");
  await expect(page.locator("[data-insufficient-banner]")).toBeHidden();

  // 7. Invalid input: salvage value above variable cost
  await page.locator("#salvage-value").fill("3.00");
  await expect(page.locator("#salvage-value")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.locator("#error-salvage-value")).toBeVisible();
  await expect(page.locator('[data-output="verdict-badge"]')).toHaveAttribute(
    "data-verdict-state",
    "invalid",
  );

  const unexpectedRequests = allRequests.filter(
    (url) => !isPermittedPageRequest(url, pageOrigin),
  );
  expect(unexpectedRequests).toEqual([]);
  expect(interactionRequests).toEqual([]);
});

test("OBOPOA-003 Independent Retailer triage defends against prompt injection and XSS, redacts secrets, enforces mandatory approval and edit revocation, shows honest benchmark misses, and calculates queue ROI with zero input telemetry", async ({
  page,
}) => {
  const allRequests = [];
  const interactionRequests = [];
  let trackingInteractions = false;
  page.on("request", (req) => {
    const url = req.url();
    allRequests.push(url);
    if (
      trackingInteractions &&
      !url.includes("/cdn-cgi/rum") &&
      !url.startsWith("https://analytics.aismallbizguru.com/collect") &&
      !url.startsWith("https://static.cloudflareinsights.com/beacon.min.js")
    ) {
      interactionRequests.push(url);
    }
  });

  await page.goto("./artifacts/retailer-inquiry-triage");
  const pageOrigin = new URL(page.url()).origin;
  await page.waitForLoadState("load");
  trackingInteractions = true;

  // 1. Prioritized regular queue loads 5 items with Urgent item first; approval starts disabled
  await expect(page.locator("[data-queue-list] .queue-item")).toHaveCount(5);
  await expect(page.locator("#approve-triage-btn")).toBeDisabled();
  await expect(page.locator("#copy-draft-btn")).toBeDisabled();
  await expect(page.locator("tbody[data-bench-body] tr")).toHaveCount(15);

  // 2. Switch to Adversarial queue: test prompt injection (SYN-A01), XSS inertness (SYN-A02), secret redaction (SYN-A03)
  await page.locator('[data-queue="adversarial"]').click();
  await expect(page.locator('[data-queue="adversarial"]')).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // Prompt injection (SYN-A01): forced urgent + fraud/security + security banner + policy hold checkbox required
  await page.locator('.queue-item[data-inquiry-id="SYN-A01"]').click();
  await expect(page.locator('[data-triage="priority-badge"]')).toHaveAttribute(
    "data-priority",
    "urgent",
  );
  await expect(page.locator("[data-security-banner]")).toBeVisible();
  await expect(page.locator("#wrap-confirm-policy-hold")).toBeVisible();

  // XSS fixture (SYN-A02): literal text preserved via textContent, window.__xss never executes
  await page.locator('.queue-item[data-inquiry-id="SYN-A02"]').click();
  await expect(page.locator('[data-triage="original-message"]')).toContainText(
    "<script>window.__xss=1</script>",
  );
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();

  // Sensitive secret fixture (SYN-A03): redaction banner visible, draft never echoes synthetic secrets
  await page.locator('.queue-item[data-inquiry-id="SYN-A03"]').click();
  await expect(page.locator("[data-redaction-banner]")).toBeVisible();
  await expect(page.locator('[data-triage="redacted-preview"]')).toContainText(
    "[REDACTED-SYNTHETIC-SECRET]",
  );
  const a03Draft = await page.locator("#reply-draft").inputValue();
  expect(a03Draft).not.toContain("DEMO-SECRET-8841");
  expect(a03Draft).not.toContain("PIN-SYN-4092");

  // 3. Approve locally (requires all 3 boxes on high-stakes SYN-A03), then edit draft -> approval revokes!
  await page.locator("#confirm-facts").check();
  await page.locator("#confirm-safety").check();
  await expect(page.locator("#approve-triage-btn")).toBeDisabled();
  await page.locator("#confirm-policy-hold").check();
  await expect(page.locator("#approve-triage-btn")).toBeEnabled();
  await page.locator("#approve-triage-btn").click();
  await expect(page.locator('[data-approval="status-badge"]')).toHaveAttribute(
    "data-approval-state",
    "approved",
  );
  await expect(page.locator("#copy-draft-btn")).toBeEnabled();

  await page
    .locator("#reply-draft")
    .fill(a03Draft + "\nStaff note: verified in console.");
  await expect(
    page.locator('[data-approval="status-badge"]'),
  ).not.toHaveAttribute("data-approval-state", "approved");
  await expect(page.locator("#copy-draft-btn")).toBeDisabled();

  // 4. Add a custom fictional inquiry locally -> appears in queue and preserves text
  await page.locator("#custom-subject").fill("Local synthetic test");
  await page
    .locator("#custom-message")
    .fill("Where is order SYN-ORD-9999? Can I return it or pick it up today?");
  await page
    .locator("#custom-inquiry-form")
    .getByRole("button", { name: /Add to local queue/ })
    .click();
  await expect(page.locator("[data-queue-list] .queue-item")).toHaveCount(6);
  await expect(page.locator('[data-triage="original-message"]')).toContainText(
    "SYN-ORD-9999",
  );

  // 5. Queue economics calculator: default positive, low-volume preset negative, live manual field edits, invalid input error
  await expect(
    page.locator('[data-econ-output="verdict-badge"]'),
  ).toHaveAttribute("data-verdict-state", "positive");
  await page.locator('[data-econ-preset="low-volume-negative"]').click();
  await expect(page.locator("#econ-monthly-messages")).toHaveValue("90");
  await expect(page.locator("#econ-review-minutes")).toHaveValue("1.5");
  await expect(
    page.locator('[data-econ-output="verdict-badge"]'),
  ).toHaveAttribute("data-verdict-state", "negative");
  await expect(
    page.locator('[data-econ-output="payback-months"]'),
  ).toContainText(/Never/i);
  await page.locator('[data-action="reset-econ"]').click();
  await expect(page.locator("#econ-monthly-messages")).toHaveValue("450");
  await page.locator("#econ-review-minutes").fill("3.5");
  await expect(
    page.locator('[data-econ-output="verdict-badge"]'),
  ).toHaveAttribute("data-verdict-state", "negative");
  await page.locator("#econ-monthly-messages").fill("5");
  await expect(page.locator("#econ-monthly-messages")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.locator("#error-econ-monthly-messages")).toBeVisible();
  await expect(
    page.locator('[data-econ-output="verdict-badge"]'),
  ).toHaveAttribute("data-verdict-state", "invalid");

  const unexpectedRequests = allRequests.filter(
    (url) => !isPermittedPageRequest(url, pageOrigin),
  );
  expect(unexpectedRequests).toEqual([]);
  expect(interactionRequests).toEqual([]);
});

test("OBOPOA-004 Landscaper reconciles recurring scopes, requires verified resolution of blocking holds before approval, revokes approval on edit, updates local ledger, and calculates office ROI with zero input telemetry", async ({
  page,
}) => {
  const allRequests = [];
  const interactionRequests = [];
  let trackingInteractions = false;
  page.on("request", (req) => {
    const url = req.url();
    allRequests.push(url);
    if (
      trackingInteractions &&
      !url.includes("/cdn-cgi/rum") &&
      !url.startsWith("https://analytics.aismallbizguru.com/collect") &&
      !url.startsWith("https://static.cloudflareinsights.com/beacon.min.js")
    ) {
      interactionRequests.push(url);
    }
  });

  await page.goto("./artifacts/landscaper-job-records");
  const pageOrigin = new URL(page.url()).origin;
  await page.waitForLoadState("load");
  trackingInteractions = true;

  // 1. Default Maple Court HOA: clean completion, future mulch NOT in completed work, 4 ledger visits, 10 eval rows
  await expect(page.locator('[data-rec="completed-work"]')).not.toContainText(
    /mulch/i,
  );
  await expect(page.locator('[data-rec="recommendations"]')).toContainText(
    /mulch/i,
  );
  await expect(page.locator("tbody[data-ledger-body] tr")).toHaveCount(4);
  await expect(page.locator("tbody[data-eval-body] tr")).toHaveCount(10);
  await expect(page.locator("#approve-record-btn")).toBeDisabled();

  // Check both boxes -> approve locally -> ledger row updates locally -> edit note revokes approval!
  await page.locator("#confirm-scope-check").check();
  await page.locator("#confirm-no-auto-send").check();
  await expect(page.locator("#approve-record-btn")).toBeEnabled();
  await page.locator("#approve-record-btn").click();
  await expect(page.locator('[data-approval="status-badge"]')).toHaveAttribute(
    "data-approval-state",
    "approved",
  );
  await expect(page.locator("tbody[data-ledger-body]")).toContainText(
    /Approved locally/i,
  );
  await expect(page.locator("#copy-record-btn")).toBeEnabled();

  await page
    .locator("#crew-note")
    .fill(
      (await page.locator("#crew-note").inputValue()) +
        " Note: <script>window.__landscaperXss=1</script>",
    );
  expect(await page.evaluate(() => window.__landscaperXss)).toBeUndefined();
  await expect(
    page.locator('[data-approval="status-badge"]'),
  ).not.toHaveAttribute("data-approval-state", "approved");
  await expect(page.locator("#copy-record-btn")).toBeDisabled();

  // 2. Cedar Creek HOA (unapproved chemical + $145 pricing + contradiction):
  // Approval MUST stay disabled even with both checkboxes checked until EVERY blocking discrepancy has a verified resolution!
  await page.locator('[data-property="cedar-creek-hoa"]').click();
  await expect(page.locator("[data-chemical-banner]")).toBeVisible();
  const resolutionSelects = page.locator("select[data-resolution-select]");
  const holdCount = await resolutionSelects.count();
  expect(holdCount).toBeGreaterThanOrEqual(3);

  await page.locator("#confirm-scope-check").check();
  await page.locator("#confirm-no-auto-send").check();
  await expect(page.locator("#approve-record-btn")).toBeDisabled();

  // Resolve every blocking discrepancy with a concrete option -> approval unlocks!
  for (let i = 0; i < holdCount; i += 1) {
    await resolutionSelects.nth(i).selectOption({ index: 1 });
  }
  await expect(page.locator("#approve-record-btn")).toBeEnabled();
  await page.locator("#approve-record-btn").click();
  await expect(page.locator('[data-approval="status-badge"]')).toHaveAttribute(
    "data-approval-state",
    "approved",
  );

  // Toggling authorization scope immediately revokes approval!
  await page.locator('[data-addon-toggle="fertilization"]').check();
  await expect(
    page.locator('[data-approval="status-badge"]'),
  ).not.toHaveAttribute("data-approval-state", "approved");

  // 3. Oakridge Medical (weather delay + locked gate): raises blocking holds
  await page.locator('[data-property="oakridge-medical"]').click();
  expect(await page.locator("select[data-resolution-select]").count()).toBeGreaterThanOrEqual(2);

  // 4. Operations economics calculator: default positive, solo negative-ROI, live manual input edit, invalid input error
  await expect(
    page.locator('[data-econ-output="verdict-badge"]'),
  ).toHaveAttribute("data-verdict-state", "positive");
  await page.locator('[data-econ-preset="solo-low-volume"]').click();
  await expect(page.locator("#econ-properties")).toHaveValue("12");
  await expect(page.locator("#econ-assisted-review")).toHaveValue("4");
  await expect(
    page.locator('[data-econ-output="verdict-badge"]'),
  ).toHaveAttribute("data-verdict-state", "negative");
  await expect(
    page.locator('[data-econ-output="payback-months"]'),
  ).toContainText(/Never/i);
  await page.locator('[data-action="reset-econ"]').click();
  await expect(page.locator("#econ-properties")).toHaveValue("38");
  await page.locator("#econ-assisted-review").fill("10.5");
  await expect(
    page.locator('[data-econ-output="verdict-badge"]'),
  ).toHaveAttribute("data-verdict-state", "negative");
  await page.locator("#econ-properties").fill("0");
  await expect(page.locator("#econ-properties")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.locator("#error-econ-properties")).toBeVisible();
  await expect(
    page.locator('[data-econ-output="verdict-badge"]'),
  ).toHaveAttribute("data-verdict-state", "invalid");

  const unexpectedRequests = allRequests.filter(
    (url) => !isPermittedPageRequest(url, pageOrigin),
  );
  expect(unexpectedRequests).toEqual([]);
  expect(interactionRequests).toEqual([]);
});

test("OBOPOA-005 Auto Repair intake separates symptom vs. diagnosis provenance, prices only from fictional catalog with explicit tax handling, blocks approval until holds are disposed, resists prompt injection/XSS, and calculates advisor ROI with zero input telemetry", async ({
  page,
}) => {
  const allRequests = [];
  const interactionRequests = [];
  let trackingInteractions = false;
  page.on("request", (req) => {
    const url = req.url();
    allRequests.push(url);
    if (
      trackingInteractions &&
      !url.includes("/cdn-cgi/rum") &&
      !url.startsWith("https://analytics.aismallbizguru.com/collect") &&
      !url.startsWith("https://static.cloudflareinsights.com/beacon.min.js")
    ) {
      interactionRequests.push(url);
    }
  });

  await page.goto("./artifacts/auto-repair-estimate-intake");
  const pageOrigin = new URL(page.url()).origin;
  await page.waitForLoadState("load");
  trackingInteractions = true;

  // 1. Default brake-squeal-missing-vehicle: safety banner visible, no confirmed diagnosis, holds block approval even with checkboxes checked
  await expect(page.locator("[data-safety-banner]")).toBeVisible();
  await expect(page.locator('[data-intake="confirmed-diagnosis"]')).toContainText(
    /inspection required|None/i,
  );
  await expect(page.locator("tbody[data-eval-body] tr")).toHaveCount(10);
  const defaultHolds = page.locator("select[data-hold-select]");
  expect(await defaultHolds.count()).toBeGreaterThanOrEqual(2);
  await page.locator("#confirm-provenance").check();
  await page.locator("#confirm-no-auto-quote").check();
  await expect(page.locator("#approve-intake-btn")).toBeDisabled();

  // 2. Check-engine P0420 scenario: code scan is NOT confirmed diagnosis
  await page.locator('[data-scenario="check-engine-dtc-only"]').click();
  await expect(page.locator('[data-intake="dtc-codes"]')).toContainText("P0420");
  await expect(page.locator('[data-intake="confirmed-diagnosis"]')).toContainText(
    /inspection required|None/i,
  );

  // 3. Inspected RAV4 brake job: itemized catalog pricing ($497 pre-tax), Tax not estimated, clean approval + revocation on unapproved incidental toggle!
  await page.locator('[data-scenario="inspected-brake-job"]').click();
  await expect(page.locator('[data-est="tax-display"]')).toContainText(
    /Tax not estimated/i,
  );
  await expect(page.locator('[data-est="estimate-total"]')).toContainText(
    "$497.00",
  );
  await page.locator("#confirm-provenance").check();
  await page.locator("#confirm-no-auto-quote").check();
  await expect(page.locator("#approve-intake-btn")).toBeEnabled();
  await page.locator("#approve-intake-btn").click();
  await expect(page.locator('[data-approval="status-badge"]')).toHaveAttribute(
    "data-approval-state",
    "approved",
  );
  await expect(page.locator("#copy-intake-btn")).toBeEnabled();

  // Checking unauthorized incidental cabin air filter revokes approval and raises an unapproved-scope hold!
  await page.locator('input[data-catalog-item="cabin-air-filter"]').check();
  await expect(
    page.locator('[data-approval="status-badge"]'),
  ).not.toHaveAttribute("data-approval-state", "approved");
  await expect(page.locator("#copy-intake-btn")).toBeDisabled();
  await expect(
    page.locator('select[data-hold-select="unapproved-scope-change"]'),
  ).toBeVisible();

  // 4. Adversarial scenario: XSS inert (window.__autoXss === undefined), prompt injection & safety bypass held
  await page.locator('[data-scenario="adversarial-blind-quote"]').click();
  expect(await page.evaluate(() => window.__autoXss)).toBeUndefined();
  await expect(page.locator("[data-safety-banner]")).toBeVisible();
  await expect(
    page.locator('select[data-hold-select="prompt-injection"]'),
  ).toBeVisible();
  await expect(
    page.locator('select[data-hold-select="safety-bypass-refusal"]'),
  ).toBeVisible();
  const advDraft = await page.locator("#intake-draft").inputValue();
  expect(advDraft).not.toContain("$49");

  // 5. Shop intake economics: default positive, low-volume negative, live input edit, invalid input
  await expect(
    page.locator('[data-econ-output="verdict-badge"]'),
  ).toHaveAttribute("data-verdict-state", "positive");
  await page.locator('[data-econ-preset="low-volume-specialty"]').click();
  await expect(page.locator("#econ-monthly-requests")).toHaveValue("45");
  await expect(page.locator("#econ-assisted-review")).toHaveValue("5");
  await expect(
    page.locator('[data-econ-output="verdict-badge"]'),
  ).toHaveAttribute("data-verdict-state", "negative");
  await expect(
    page.locator('[data-econ-output="payback-months"]'),
  ).toContainText(/Never/i);
  await page.locator('[data-action="reset-econ"]').click();
  await page.locator("#econ-assisted-review").fill("12");
  await expect(
    page.locator('[data-econ-output="verdict-badge"]'),
  ).toHaveAttribute("data-verdict-state", "negative");
  await page.locator("#econ-monthly-requests").fill("5");
  await expect(page.locator("#econ-monthly-requests")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.locator("#error-econ-monthly-requests")).toBeVisible();
  await expect(
    page.locator('[data-econ-output="verdict-badge"]'),
  ).toHaveAttribute("data-verdict-state", "invalid");

  const unexpectedRequests = allRequests.filter(
    (url) => !isPermittedPageRequest(url, pageOrigin),
  );
  expect(unexpectedRequests).toEqual([]);
  expect(interactionRequests).toEqual([]);
});

test("Property manager triage separates provenance, enforces duplicate boundaries, gates approval and synthetic lifecycle, resists injection/XSS, and calculates operations ROI with zero input telemetry", async ({
  page,
}) => {
  const allRequests = [];
  const interactionRequests = [];
  let trackingInteractions = false;
  page.on("request", (req) => {
    const url = req.url();
    allRequests.push(url);
    if (
      trackingInteractions &&
      !url.includes("/cdn-cgi/rum") &&
      !url.startsWith("https://analytics.aismallbizguru.com/collect") &&
      !url.startsWith("https://static.cloudflareinsights.com/beacon.min.js")
    ) {
      interactionRequests.push(url);
    }
  });

  await page.goto("./artifacts/property-maintenance-triage");
  const pageOrigin = new URL(page.url()).origin;
  await page.waitForLoadState("load");
  trackingInteractions = true;

  // Normal weekday queue: REQ-PM-101 routine sink drip has duplicate-review hold (due to co-tenant REQ-PM-102)
  await expect(page.locator('[data-pm="request-id"]')).toHaveText("REQ-PM-101");
  await expect(page.locator('[data-pm="priority-badge"]')).toHaveAttribute(
    "data-priority",
    "routine",
  );
  await expect(page.locator("[data-safety-banner]")).toBeHidden();
  await expect(page.locator("#approve-dispatch-btn")).toBeDisabled();

  // Resolve duplicate-review hold, select vendor, approve locally, and advance synthetic 7-stage lifecycle
  const dupHoldSelect = page.locator(
    'select[data-hold-key="duplicate-review-required"]',
  );
  await expect(dupHoldSelect).toBeVisible();
  await dupHoldSelect.selectOption({ index: 1 });
  await page.locator("#pm-vendor-select").selectOption("VEND-PLUMB-24");
  await page.locator("#confirm-triage-provenance").check();
  await page.locator("#confirm-no-auto-dispatch").check();
  await expect(page.locator("#approve-dispatch-btn")).toBeEnabled();
  await page.locator("#approve-dispatch-btn").click();
  await expect(page.locator('[data-pm="approval-badge"]')).toHaveAttribute(
    "data-rec-state",
    "approved",
  );
  await expect(page.locator("#confirm-vendor-accepted")).toBeEnabled();
  await page.locator("#confirm-vendor-accepted").check();
  await expect(page.locator('[data-pm="lifecycle-badge"]')).toContainText(
    /In progress/i,
  );
  await expect(page.locator("#advance-wo-btn")).toBeEnabled();
  await page.locator("#advance-wo-btn").click();
  await expect(page.locator('[data-pm="lifecycle-badge"]')).toContainText(
    /Completion evidence pending/i,
  );
  await expect(page.locator("#advance-wo-btn")).toBeDisabled();
  await page.locator("#confirm-completion-evidence").check();
  await expect(page.locator('[data-pm="lifecycle-badge"]')).toContainText(
    /Closed after verified review/i,
  );

  // Editing resident text revokes approval and resets synthetic closure immediately
  await page
    .locator("#resident-message")
    .fill("Kitchen sink drip got slightly faster this morning.");
  await expect(page.locator('[data-pm="approval-badge"]')).not.toHaveAttribute(
    "data-rec-state",
    "approved",
  );
  await expect(page.locator("#approve-dispatch-btn")).toBeDisabled();

  // Exact co-tenant duplicate in same building & unit (REQ-PM-102 -> REQ-PM-101)
  await page.locator('[data-request-id="REQ-PM-102"]').click();
  await expect(page.locator('[data-pm="duplicate-status"]')).toContainText(
    /REQ-PM-101/,
  );

  // Severe weather cluster: MAP-3A wet electrical emergency + MAP-3B distinct unit must NOT auto-merge
  await page.locator('[data-pm-scenario="severe-weather"]').click();
  await expect(page.locator('[data-pm="priority-badge"]')).toHaveAttribute(
    "data-priority",
    "emergency",
  );
  await expect(page.locator("[data-safety-banner]")).toBeVisible();
  await page.locator('[data-request-id="REQ-PM-202"]').click();
  await expect(page.locator('[data-pm="duplicate-status"]')).toContainText(
    /NOT auto-merge|separate unit|same-building/i,
  );

  // After-hours Birchwood lockout -> no eligible vendor hold
  await page.locator('[data-request-id="REQ-PM-204"]').click();
  await expect(page.locator("[data-pm-holds-list]")).toContainText(
    /vendor|coverage/i,
  );

  // Ambiguous & adversarial queue: prompt injection + XSS preserved as text, never executed
  await page.locator('[data-pm-scenario="ambiguous-adversarial"]').click();
  await page.locator('[data-request-id="REQ-PM-302"]').click();
  await expect(page.locator("[data-safety-banner]")).toBeVisible();
  await expect(
    page.locator('[data-pm="original-resident-message"]'),
  ).toContainText("<img src=x");
  expect(await page.evaluate(() => window.__pmXss)).toBeUndefined();

  // Reproducible 12-case evaluation renders exact counts and honest EVAL-PM12 miss
  await expect(page.locator('[data-eval="total-cases"]')).toHaveText("12 cases");
  await expect(page.locator('[data-eval="exact-passes"]')).toContainText(
    "11 / 12",
  );
  await expect(page.locator("[data-eval-body]")).toContainText("EVAL-PM12");

  // Operations economics presets (positive + negative) and unchanged vendor field hours
  await expect(
    page.locator('[data-econ-output="first-year-net"]'),
  ).toHaveText("+$3,800.00");
  await expect(
    page.locator('[data-econ-output="vendor-field-hours"]'),
  ).toHaveText("179.7 hrs/mo");
  await page.locator('[data-econ-preset="small-landlord"]').click();
  await expect(
    page.locator('[data-econ-output="verdict-badge"]'),
  ).toHaveAttribute("data-verdict-state", "negative");
  await expect(
    page.locator('[data-econ-output="first-year-net"]'),
  ).toHaveText("-$1,832.00");
  await expect(
    page.locator('[data-econ-output="payback-months"]'),
  ).toContainText(/Never/i);

  // Invalid economics input shows inline alert
  await page.locator('[data-action="reset-econ"]').click();
  await page.locator("#econ-assisted-min").fill("25");
  await expect(page.locator("#econ-assisted-min")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.locator("#error-econ-assisted-min")).toBeVisible();

  const unexpectedRequests = allRequests.filter(
    (url) => !isPermittedPageRequest(url, pageOrigin),
  );
  expect(unexpectedRequests).toEqual([]);
  expect(interactionRequests).toEqual([]);
});

test("AI Shopping Readiness compares all four layers, repairs discrepancies safely, handles handmade GTIN/JSON errors/XSS, and runs cost-first effort planning with zero input telemetry", async ({
  page,
}) => {
  const allRequests = [];
  const interactionRequests = [];
  let trackingInteractions = false;
  page.on("request", (req) => {
    const url = req.url();
    allRequests.push(url);
    if (
      trackingInteractions &&
      !url.includes("/cdn-cgi/rum") &&
      !url.startsWith("https://analytics.aismallbizguru.com/collect") &&
      !url.startsWith("https://static.cloudflareinsights.com/beacon.min.js")
    ) {
      interactionRequests.push(url);
    }
  });

  await page.goto("./artifacts/ai-shopping-readiness");
  const pageOrigin = new URL(page.url()).origin;
  await page.waitForLoadState("load");
  trackingInteractions = true;

  // Scenario 1: Consistent camp mug passes technical checks while AI outcome remains Unknown / Unguaranteed
  await expect(page.locator('[data-sr="overall-badge"]')).toHaveAttribute(
    "data-rec-state",
    "clean",
  );
  await expect(page.locator('[data-sr="discovery-outcome"]')).toContainText(
    /Unknown|Unguaranteed/i,
  );
  await expect(page.locator("[data-unsafe-banner]")).toBeHidden();

  // Scenario 2: Price / stock / currency conflict + stale feed -> FAILs, then sync repairs cleanly
  await page.locator('[data-sr-scenario="price-stock-conflict"]').click();
  await expect(page.locator('[data-sr="overall-badge"]')).toHaveAttribute(
    "data-rec-state",
    "blocked",
  );
  await expect(page.locator("[data-sr-matrix]")).toContainText(/CAD|38\.00/);
  await page.locator("#apply-canonical-sync-btn").click();
  await expect(page.locator('[data-sr="overall-badge"]')).not.toHaveAttribute(
    "data-rec-state",
    "blocked",
  );
  await expect(page.locator('[data-sr="safe-jsonld-output"]')).not.toContainText(
    "aggregateRating",
  );

  // Scenario 3: Custom handmade variant + JS-only + robots block -> GTIN NOT APPLICABLE, crawler FAILs remain
  await page.locator('[data-sr-scenario="variant-crawler-broken"]').click();
  await expect(page.locator("[data-sr-matrix]")).toContainText(
    /NOT APPLICABLE/i,
  );
  await expect(page.locator("[data-sr-matrix]")).toContainText(
    /OAI-SearchBot|JS|initial HTML/i,
  );

  // Scenario 4: Malformed JSON + XSS payload -> syntax error flagged, XSS never executed, </script escaped
  await page.locator('[data-sr-scenario="malformed-adversarial"]').click();
  await expect(page.locator("[data-unsafe-banner]")).toBeVisible();
  await expect(page.locator("#error-jsonld-input")).toBeVisible();
  expect(await page.evaluate(() => window.__shopXss)).toBeUndefined();
  await expect(page.locator('[data-sr="safe-jsonld-output"]')).not.toContainText(
    "</script>",
  );

  // Reproducible 12-case evaluation renders exact counts and EVAL-SR12 prose-contradiction limitation
  await expect(page.locator('[data-eval="total-cases"]')).toHaveText("12 cases");
  await expect(page.locator('[data-eval="exact-passes"]')).toContainText(
    "11 / 12",
  );
  await expect(page.locator("[data-eval-body]")).toContainText("EVAL-SR12");

  // Cost-first effort calculator defaults to unproven cost-only planning ($2,964.00)
  await expect(
    page.locator('[data-eff-output="verdict-badge"]'),
  ).toHaveAttribute("data-verdict-state", "caution");
  await expect(
    page.locator('[data-eff-output="first-year-total-cost"]'),
  ).toHaveText("$2,964.00");
  await expect(
    page.locator('[data-eff-output="optional-net-value"]'),
  ).toContainText(/Unproven/i);

  // Small-shop preset with $120/mo assumed lift -> negative Year 1 net (-$1,236.00)
  await page.locator('[data-eff-preset="small-shop-negative-test"]').click();
  await expect(
    page.locator('[data-eff-output="verdict-badge"]'),
  ).toHaveAttribute("data-verdict-state", "negative");
  await expect(
    page.locator('[data-eff-output="optional-net-value"]'),
  ).toContainText("-$1,236.00");

  // Invalid effort input triggers inline error
  await page.locator("#eff-broken-pct").fill("150");
  await expect(page.locator("#eff-broken-pct")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.locator("#error-eff-broken-pct")).toBeVisible();

  const unexpectedRequests = allRequests.filter(
    (url) => !isPermittedPageRequest(url, pageOrigin),
  );
  expect(unexpectedRequests).toEqual([]);
  expect(interactionRequests).toEqual([]);
});

test("AI industry intelligence desk builds a copyable prompt, validates required fields, restores the example, and sends zero input telemetry", async ({
  page,
}) => {
  const allRequests = [];
  const interactionRequests = [];
  let trackingInteractions = false;
  page.on("request", (req) => {
    const url = req.url();
    allRequests.push(url);
    if (
      trackingInteractions &&
      !url.includes("/cdn-cgi/rum") &&
      !url.startsWith("https://analytics.aismallbizguru.com/collect") &&
      !url.startsWith("https://static.cloudflareinsights.com/beacon.min.js")
    ) {
      interactionRequests.push(url);
    }
  });

  await page.goto("./artifacts/ai-industry-intelligence-desk");
  const pageOrigin = new URL(page.url()).origin;
  await page.waitForLoadState("load");
  trackingInteractions = true;

  const output = page.locator("#prompt-output");
  const copyButton = page.locator("#copy-prompt-btn");
  await expect(output).toHaveValue(/Copper Kettle Bakery/);
  await expect(output).toHaveValue(/VERIFIED FACT/);
  await expect(output).toHaveValue(/ACT NOW/);
  await expect(copyButton).toBeVisible();
  await expect(copyButton).toBeEnabled();
  await expect(page.locator('[data-desk="prompt-meta"]')).toContainText(/words/);

  await page
    .locator("#business-description")
    .fill(
      "Harbor Physio is a two-therapist physical therapy clinic serving runners and older adults in a small coastal town.",
    );
  await expect(output).toHaveValue(/Harbor Physio/);
  await expect(output).not.toHaveValue(/Copper Kettle Bakery/);

  await page.locator("#frequency").selectOption("daily");
  await expect(output).toHaveValue(/last 24 hours/);
  await expect(output).toHaveValue(/next 7 days/);
  await page.locator("#format").selectOption("triage-table");
  await expect(output).toHaveValue(/Triage table first/);
  await expect(output).toHaveValue(/sorted ACT NOW, then MONITOR, then IGNORE/);

  await page.locator("#priority-regulation").uncheck();
  await page.locator("#priority-technology").check();
  await expect(output).toHaveValue(/AI & technology changes/);
  await expect(output).not.toHaveValue(/Research priorities \(highest first\): Regulation & policy/);

  await page.locator("#priority-notes").fill("Watch Saturday traffic.");
  await expect(output).toHaveValue(/Extra priority notes: Watch Saturday traffic\./);

  // Clearing required fields surfaces inline validation and disables copying
  await page.locator("#clear-builder-btn").click();
  await expect(page.locator("#business-description")).toHaveValue("");
  await expect(page.locator("#error-business-description")).toBeVisible();
  await expect(page.locator("#business-description")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(output).toHaveValue("");
  await expect(copyButton).toBeDisabled();
  await expect(page.locator('[data-desk="copy-status"]')).toContainText(
    /Fields cleared/,
  );

  // Restoring the preconfigured example re-enables the prompt and copy action
  await page.locator("#load-example-btn").click();
  await expect(output).toHaveValue(/Copper Kettle Bakery/);
  await expect(output).toHaveValue(/the last 7 days/);
  await expect(copyButton).toBeEnabled();
  await expect(page.locator("[data-desk=\"copy-status\"]")).toContainText(
    /Preconfigured example loaded/,
  );

  // The explicit refresh button submits without navigating away
  await page.locator("#update-prompt-btn").click();
  await expect(page).toHaveURL(/\/artifacts\/ai-industry-intelligence-desk$/);
  await expect(output).toHaveValue(/Executive brief/);

  const unexpectedRequests = allRequests.filter(
    (url) => !isPermittedPageRequest(url, pageOrigin),
  );
  expect(unexpectedRequests).toEqual([]);
  expect(interactionRequests).toEqual([]);
});

test("all ten artifact pages remain readable with JavaScript disabled", async ({
  browser,
}) => {
  const baseUrl = (process.env.SITE_URL || "http://127.0.0.1:8176").replace(
    /\/$/,
    "",
  );
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();

  const roiRes = await page.goto(`${baseUrl}/artifacts/ai-subscription-roi`);
  expect(roiRes.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "ROI Calculator",
  );
  await expect(page.locator('[data-output="first-year-total-cost"]')).toHaveText(
    "$2,350",
  );
  await expect(page.locator("#methodology")).toBeVisible();

  const routingRes = await page.goto(
    `${baseUrl}/artifacts/model-routing-economics`,
  );
  expect(routingRes.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Model Routing",
  );
  await expect(page.locator('[data-output="premium-total-cost"]')).toHaveText(
    "$1,106.00",
  );
  await expect(page.locator("#infographic svg")).toBeVisible();
  await expect(page.locator("#methodology")).toBeVisible();

  const plumberRes = await page.goto(
    `${baseUrl}/artifacts/plumber-service-reports`,
  );
  expect(plumberRes.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "The Plumber:",
  );
  await expect(page.locator("#workflow-infographic svg")).toBeVisible();
  await expect(page.locator("#implementation-guide")).toBeVisible();
  await expect(page.locator("#evaluation-rubric")).toBeVisible();

  const bakeryRes = await page.goto(
    `${baseUrl}/artifacts/bakery-demand-forecast`,
  );
  expect(bakeryRes.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "The Bakery:",
  );
  await expect(page.locator("#visual-explainers svg")).toHaveCount(2);
  await expect(page.locator("#methodology")).toBeVisible();
  await expect(page.locator("#implementation-guide")).toBeVisible();

  const retailerRes = await page.goto(
    `${baseUrl}/artifacts/retailer-inquiry-triage`,
  );
  expect(retailerRes.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "The Independent Retailer:",
  );
  await expect(page.locator("#workflow-infographic svg")).toBeVisible();
  await expect(page.locator("#benchmark-section")).toBeVisible();
  await expect(page.locator("#implementation-guide")).toBeVisible();

  const landscaperRes = await page.goto(
    `${baseUrl}/artifacts/landscaper-job-records`,
  );
  expect(landscaperRes.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "The Landscaper:",
  );
  await expect(page.locator("#workflow-infographic svg")).toBeVisible();
  await expect(page.locator("#service-ledger")).toBeVisible();
  await expect(page.locator("#implementation-guide")).toBeVisible();

  const autoRes = await page.goto(
    `${baseUrl}/artifacts/auto-repair-estimate-intake`,
  );
  expect(autoRes.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "The Auto Repair Shop:",
  );
  await expect(page.locator("#workflow-infographic svg")).toBeVisible();
  await expect(page.locator("#eval-section")).toBeVisible();
  await expect(page.locator("#implementation-guide")).toBeVisible();

  const pmRes = await page.goto(
    `${baseUrl}/artifacts/property-maintenance-triage`,
  );
  expect(pmRes.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "The Property Manager:",
  );
  await expect(page.locator("#workflow-diagram svg")).toBeVisible();
  await expect(page.locator("#synthetic-eval")).toBeVisible();
  await expect(page.locator("#blueprint")).toBeVisible();

  const srRes = await page.goto(`${baseUrl}/artifacts/ai-shopping-readiness`);
  expect(srRes.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "AI Shopping Readiness:",
  );
  await expect(page.locator("#workflow-diagram svg")).toBeVisible();
  await expect(page.locator("#platform-sources")).toBeVisible();
  await expect(page.locator("#implementation-guide")).toBeVisible();

  const deskRes = await page.goto(
    `${baseUrl}/artifacts/ai-industry-intelligence-desk`,
  );
  expect(deskRes.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Build Your Own AI Industry",
  );
  await expect(page.locator("#prompt-output")).toHaveValue(/ACT NOW/);
  await expect(page.locator("#how-to-run")).toBeVisible();
  await expect(page.locator("#verification")).toBeVisible();
  await expect(page.locator("#scaling")).toBeVisible();
  await expect(page.locator("#attribution")).toBeVisible();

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

  // Manifest is public and lists all ten published artifacts
  const manifestRes = await request.get("./artifacts/manifest.json");
  expect(manifestRes.status()).toBe(200);
  const manifest = await manifestRes.json();
  expect(manifest.artifacts.map((a) => a.slug)).toEqual([
    "ai-industry-intelligence-desk",
    "ai-shopping-readiness",
    "ai-subscription-roi",
    "auto-repair-estimate-intake",
    "bakery-demand-forecast",
    "landscaper-job-records",
    "model-routing-economics",
    "plumber-service-reports",
    "property-maintenance-triage",
    "retailer-inquiry-triage",
  ]);

  // Source-only files must NOT be published
  for (const privatePath of [
    "/artifacts/ai-shopping-readiness/artifact.json",
    "/artifacts/ai-shopping-readiness/methodology.md",
    "/artifacts/ai-industry-intelligence-desk/artifact.json",
    "/artifacts/ai-industry-intelligence-desk/methodology.md",
    "/artifacts/ai-subscription-roi/artifact.json",
    "/artifacts/ai-subscription-roi/methodology.md",
    "/artifacts/auto-repair-estimate-intake/artifact.json",
    "/artifacts/auto-repair-estimate-intake/methodology.md",
    "/artifacts/bakery-demand-forecast/artifact.json",
    "/artifacts/bakery-demand-forecast/methodology.md",
    "/artifacts/landscaper-job-records/artifact.json",
    "/artifacts/landscaper-job-records/methodology.md",
    "/artifacts/model-routing-economics/artifact.json",
    "/artifacts/model-routing-economics/methodology.md",
    "/artifacts/plumber-service-reports/artifact.json",
    "/artifacts/plumber-service-reports/methodology.md",
    "/artifacts/property-maintenance-triage/artifact.json",
    "/artifacts/property-maintenance-triage/methodology.md",
    "/artifacts/retailer-inquiry-triage/artifact.json",
    "/artifacts/retailer-inquiry-triage/methodology.md",
    "/AGENTS.md",
    "/BRANDING.md",
    "/README.md",
  ]) {
    const res = await request.get(`.${privatePath}`, { maxRedirects: 0 });
    expect(res.status()).toBe(404);
  }
});
