import { test, expect } from "@playwright/test";

const SITE = "as_4YsDnNOcpAQq4l1ARNY2pl";
const validInquiry = {
  name: "Alex Rivera",
  email: "alex@example.com",
  business: "Rivera Bakery",
  category: "automation",
  description:
    "We retype every wholesale order into a spreadsheet and want to stop.",
};

async function stubCollector(
  page,
  { doNotTrack = false, globalPrivacyControl = false } = {},
) {
  const posts = [];
  await page.route("https://analytics.aismallbizguru.com/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, body: "" });
    try {
      posts.push(JSON.parse(request.postData() || "{}"));
    } catch {
      posts.push({ unparsed: request.postData() });
    }
    await route.fulfill({ status: 204, body: "" });
  });
  if (doNotTrack)
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "doNotTrack", { get: () => "1" });
    });
  if (globalPrivacyControl)
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "globalPrivacyControl", {
        get: () => true,
      });
    });
  return posts;
}

function assertCflabContract(post) {
  expect(post.site).toBe(SITE);
  expect(["pageview", "event"]).toContain(post.kind);
  expect(post.name).toMatch(/^[a-zA-Z][a-zA-Z0-9_.-]{0,39}$/);
  expect(post.session).toMatch(/^s_[a-f0-9]{32}$/);
  expect(post.event_uid).toMatch(/^e_[a-f0-9]{32}$/);
  expect(post.path.startsWith("/")).toBe(true);
  expect(post.path).not.toContain("?");
  if (post.props !== undefined) {
    const entries = Object.entries(post.props);
    expect(entries.length).toBeLessThanOrEqual(10);
    for (const [key, value] of entries) {
      expect(key).toMatch(/^[a-zA-Z][a-zA-Z0-9_.-]{0,39}$/);
      expect(["string", "number", "boolean"]).toContain(typeof value);
      if (typeof value === "string") expect(value.length).toBeLessThanOrEqual(200);
      if (typeof value === "number") expect(Number.isFinite(value)).toBe(true);
    }
    expect(Buffer.byteLength(JSON.stringify(post.props), "utf8")).toBeLessThanOrEqual(2048);
  }
}

const named = (posts, name) =>
  posts.filter((post) => post.kind === "event" && post.name === name);
const pageviews = (posts, path) =>
  posts.filter((post) => post.kind === "pageview" && post.path === path);

async function prepareContact(page) {
  await page.addInitScript(() => {
    window.turnstile = {
      render(_element, options) {
        setTimeout(() => options.callback("XXXX.DUMMY.TOKEN.XXXX"), 0);
        return "test-widget";
      },
      getResponse() {
        return "XXXX.DUMMY.TOKEN.XXXX";
      },
      reset() {},
    };
  });
}

async function fillForm(page) {
  await page.getByLabel("Your name").fill(validInquiry.name);
  await page.getByLabel("Email address").fill(validInquiry.email);
  await page.getByLabel(/Business name/).fill(validInquiry.business);
  await page.getByLabel("What can we help with?").selectOption("automation");
  await page.getByLabel("Tell us about your project").fill(validInquiry.description);
}

test("each public page sends exactly one page view for the registered site", async ({
  page,
}) => {
  const posts = await stubCollector(page);
  const paths = [
    "/",
    "/getting-started",
    "/contact",
    "/work",
    "/work/worth-looking-up",
    "/work/fruiting-forecast",
    "/artifacts",
    "/artifacts/ai-subscription-roi",
    "/artifacts/model-routing-economics",
    "/artifacts/plumber-service-reports",
    "/artifacts/bakery-demand-forecast",
    "/artifacts/retailer-inquiry-triage",
    "/artifacts/landscaper-job-records",
    "/artifacts/auto-repair-estimate-intake",
    "/artifacts/property-maintenance-triage",
    "/artifacts/ai-shopping-readiness",
    "/artifacts/ai-industry-intelligence-desk",
  ];
  for (const path of paths) {
    const response = await page.goto(`.${path}`);
    expect(response.status()).toBe(200);
    await expect.poll(() => pageviews(posts, path).length).toBe(1);
    // A duplicate would arrive in the same load, so give it a chance to appear.
    await page.waitForTimeout(150);
    expect(pageviews(posts, path)).toHaveLength(1);
  }
  expect(posts.filter((post) => post.kind === "pageview")).toHaveLength(
    paths.length,
  );
  for (const post of posts) {
    expect(post.site).toBe(SITE);
    expect(post.session).toMatch(/^s_[a-f0-9]{32}$/);
    expect(post.event_uid).toMatch(/^e_[a-f0-9]{32}$/);
    expect(post.path.startsWith("/")).toBe(true);
    expect(post.path).not.toContain("?");
  }
});

test("acquisition context keeps UTM values without the query string", async ({
  page,
}) => {
  const posts = await stubCollector(page);
  await page.goto(
    "./?utm_source=newsletter&utm_medium=email&utm_campaign=fall&secret=ignore",
  );
  await expect.poll(() => pageviews(posts, "/").length).toBe(1);
  const [post] = pageviews(posts, "/");
  expect(post.utm).toEqual({
    source: "newsletter",
    medium: "email",
    campaign: "fall",
  });
  expect(JSON.stringify(post)).not.toContain("secret");
});

test("contact calls to action and live-product links are tracked", async ({
  page,
}) => {
  const posts = await stubCollector(page);
  await page.route("https://worthlookingup.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "ok" }),
  );

  await page.goto("./");
  await page.getByRole("link", { name: "Let's Talk About Your Project" }).click();
  await expect(page).toHaveURL(/\/contact$/);
  await expect.poll(() => named(posts, "contact_cta_click").length).toBe(1);
  expect(named(posts, "contact_cta_click")[0].props).toEqual({
    method: "form",
    placement: "top",
  });

  await page.goto("./work");
  await page.getByRole("link", { name: /Visit the live site/ }).first().click();
  await expect.poll(() => named(posts, "live_app_click").length).toBe(1);
  expect(named(posts, "live_app_click")[0].props).toEqual({
    project: "worth-looking-up",
    placement: "portfolio",
  });

  await page.goto("./work/worth-looking-up");
  await page.getByRole("link", { name: /Visit worthlookingup\.com/ }).click();
  await expect.poll(() => named(posts, "live_app_click").length).toBe(2);
  expect(named(posts, "live_app_click")[1].props).toEqual({
    project: "worth-looking-up",
    placement: "case-study",
  });

  await page.goto("./contact");
  await page.evaluate(() => {
    document.querySelector('a[href^="mailto:contact@"]').click();
  });
  await expect.poll(() => named(posts, "contact_cta_click").length).toBe(2);
  expect(named(posts, "contact_cta_click")[1].props.method).toBe("email");
});

test("a confirmed submission is counted once and carries no inquiry data", async ({
  page,
}) => {
  const posts = await stubCollector(page);
  await prepareContact(page);
  await page.route("**/api/contact", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, id: "test" }),
    }),
  );
  await page.goto("./contact");
  await fillForm(page);
  await page.getByRole("button", { name: "Send inquiry" }).click();
  await expect(
    page.getByRole("heading", { name: "Thanks! Your message has been received." }),
  ).toBeVisible();
  await expect.poll(() => named(posts, "contact_submit").length).toBe(1);
  expect(named(posts, "contact_submit")[0].props).toEqual({
    category: "automation",
  });
  await page.waitForTimeout(250);
  expect(named(posts, "contact_submit")).toHaveLength(1);

  const sent = JSON.stringify(posts);
  for (const value of [
    validInquiry.name,
    validInquiry.email,
    validInquiry.business,
    validInquiry.description,
  ])
    expect(sent).not.toContain(value);
});

for (const status of [502, 403]) {
  test(`a ${status} submission is never counted as a conversion`, async ({
    page,
  }) => {
    const posts = await stubCollector(page);
    await prepareContact(page);
    await page.route("**/api/contact", (route) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, error: "Not accepted." }),
      }),
    );
    await page.goto("./contact");
    await fillForm(page);
    await page.getByRole("button", { name: "Send inquiry" }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await page.waitForTimeout(250);
    expect(named(posts, "contact_submit")).toHaveLength(0);
  });
}

test("Do Not Track suppresses every request", async ({ page }) => {
  const posts = await stubCollector(page, { doNotTrack: true });
  await page.goto("./");
  await page.getByRole("link", { name: "Let's Talk About Your Project" }).click();
  await expect(page).toHaveURL(/\/contact$/);
  await page.waitForTimeout(400);
  expect(posts).toHaveLength(0);
});

test("Global Privacy Control suppresses every request and avoids sessionStorage writes", async ({
  page,
}) => {
  const posts = await stubCollector(page, { globalPrivacyControl: true });
  await page.goto("./artifacts/ai-subscription-roi");
  await page.getByRole("button", { name: /Tool sprawl/ }).click();
  await page.waitForTimeout(300);
  expect(posts).toHaveLength(0);
  const storageCount = await page.evaluate(() => sessionStorage.length);
  expect(storageCount).toBe(0);
});

test("catalog clicks and explicit interactions across all ten artifacts follow the allowlisted schema without leaking user input", async ({
  page,
}) => {
  const posts = await stubCollector(page);
  const canary = "CANARY_PRIVATE_USER_TEXT_999888";

  // Catalog click: no event on load, exactly one event on card click
  await page.goto("./artifacts");
  await expect.poll(() => pageviews(posts, "/artifacts").length).toBe(1);
  expect(named(posts, "artifact_catalog_click")).toHaveLength(0);
  await page
    .locator('[data-artifact-slug="ai-subscription-roi"]')
    .getByRole("link", { name: /Open calculator/ })
    .click();
  await expect(page).toHaveURL(/\/artifacts\/ai-subscription-roi$/);
  await expect
    .poll(() => named(posts, "artifact_catalog_click").length)
    .toBe(1);
  expect(named(posts, "artifact_catalog_click")[0].props).toEqual({
    artifact: "ai-subscription-roi",
    placement: "catalog",
  });

  // 1. ai-subscription-roi: typing inputs fires 0 interaction events; preset + submit fire 1 each
  const beforeRoi = named(posts, "artifact_interaction").length;
  await page.locator("#annual-subscription").fill("360");
  await page.waitForTimeout(150);
  expect(named(posts, "artifact_interaction").length).toBe(beforeRoi);
  await page.getByRole("button", { name: /Tool sprawl/ }).click();
  await page.locator("#roi-calculator-form button[type='submit']").click();
  await expect
    .poll(() => named(posts, "artifact_interaction").length)
    .toBe(beforeRoi + 2);
  expect(named(posts, "artifact_interaction").slice(-2).map((p) => p.props)).toEqual([
    { artifact: "ai-subscription-roi", action: "scenario_select", mode: "calculator" },
    { artifact: "ai-subscription-roi", action: "calculator_run", mode: "calculator" },
  ]);

  // 2. model-routing-economics
  await page.goto("./artifacts/model-routing-economics");
  await page.getByRole("button", { name: /Self-grading/i }).click();
  await expect
    .poll(
      () =>
        named(posts, "artifact_interaction").filter(
          (p) => p.props.artifact === "model-routing-economics",
        ).length,
    )
    .toBe(1);

  // 3. plumber-service-reports: typing canary text sends 0 events; fixture select sends 1
  await page.goto("./artifacts/plumber-service-reports");
  await page.locator("#technician-note").fill(`Replaced valve for ${canary}`);
  await page.waitForTimeout(150);
  expect(
    named(posts, "artifact_interaction").filter(
      (p) => p.props.artifact === "plumber-service-reports",
    ),
  ).toHaveLength(0);
  await page.locator('[data-fixture="kitchen-drain-incomplete"]').click();
  await expect
    .poll(
      () =>
        named(posts, "artifact_interaction").filter(
          (p) => p.props.artifact === "plumber-service-reports",
        ).length,
    )
    .toBe(1);

  // 4. bakery-demand-forecast
  await page.goto("./artifacts/bakery-demand-forecast");
  await page.locator('[data-product="seasonal-fruit-tart"]').click();
  await expect
    .poll(
      () =>
        named(posts, "artifact_interaction").filter(
          (p) => p.props.artifact === "bakery-demand-forecast",
        ).length,
    )
    .toBe(1);

  // 5. retailer-inquiry-triage
  await page.goto("./artifacts/retailer-inquiry-triage");
  await page.locator('[data-queue="holiday-rush"]').click();
  await expect
    .poll(
      () =>
        named(posts, "artifact_interaction").filter(
          (p) => p.props.artifact === "retailer-inquiry-triage",
        ).length,
    )
    .toBe(1);

  // 6. landscaper-job-records
  await page.goto("./artifacts/landscaper-job-records");
  await page.locator('[data-property="oakridge-medical"]').click();
  await expect
    .poll(
      () =>
        named(posts, "artifact_interaction").filter(
          (p) => p.props.artifact === "landscaper-job-records",
        ).length,
    )
    .toBe(1);

  // 7. auto-repair-estimate-intake: disabled approve button fires 0 events; scenario click fires 1
  await page.goto("./artifacts/auto-repair-estimate-intake");
  await expect(page.locator("#approve-intake-btn")).toBeDisabled();
  await page.locator("#approve-intake-btn").click({ force: true });
  await page.waitForTimeout(150);
  expect(
    named(posts, "artifact_interaction").filter(
      (p) => p.props.artifact === "auto-repair-estimate-intake",
    ),
  ).toHaveLength(0);
  await page.locator('[data-scenario="inspected-brake-job"]').click();
  await expect
    .poll(
      () =>
        named(posts, "artifact_interaction").filter(
          (p) => p.props.artifact === "auto-repair-estimate-intake",
        ).length,
    )
    .toBe(1);

  // 8. property-maintenance-triage
  await page.goto("./artifacts/property-maintenance-triage");
  await page.locator('[data-pm-scenario="severe-weather"]').click();
  await expect
    .poll(
      () =>
        named(posts, "artifact_interaction").filter(
          (p) => p.props.artifact === "property-maintenance-triage",
        ).length,
    )
    .toBe(1);

  // 9. ai-shopping-readiness: pasting canary JSON sends 0 events; sync repair sends validation_run
  await page.goto("./artifacts/ai-shopping-readiness");
  await page.locator("#truth-title").fill(canary);
  await page.waitForTimeout(150);
  expect(
    named(posts, "artifact_interaction").filter(
      (p) => p.props.artifact === "ai-shopping-readiness",
    ),
  ).toHaveLength(0);
  await page.locator("#apply-canonical-sync-btn").click();
  await expect
    .poll(
      () =>
        named(posts, "artifact_interaction").filter(
          (p) => p.props.artifact === "ai-shopping-readiness",
        ).length,
    )
    .toBe(1);
  expect(
    named(posts, "artifact_interaction").filter(
      (p) => p.props.artifact === "ai-shopping-readiness",
    )[0].props,
  ).toEqual({
    artifact: "ai-shopping-readiness",
    action: "validation_run",
    mode: "auditor",
  });

  // 10. ai-industry-intelligence-desk: editing fields sends 0 events; loading example sends example_generate
  await page.goto("./artifacts/ai-industry-intelligence-desk");
  await page.locator("#business-description").fill(`Harbor Physio ${canary}`);
  await page.waitForTimeout(150);
  expect(
    named(posts, "artifact_interaction").filter(
      (p) => p.props.artifact === "ai-industry-intelligence-desk",
    ),
  ).toHaveLength(0);
  await page.locator("#load-example-btn").click();
  await expect
    .poll(
      () =>
        named(posts, "artifact_interaction").filter(
          (p) => p.props.artifact === "ai-industry-intelligence-desk",
        ).length,
    )
    .toBe(1);
  expect(
    named(posts, "artifact_interaction").filter(
      (p) => p.props.artifact === "ai-industry-intelligence-desk",
    )[0].props,
  ).toEqual({
    artifact: "ai-industry-intelligence-desk",
    action: "example_generate",
    mode: "prompt-builder",
  });

  // Unallowlisted custom events are rejected silently at the shared entrypoint
  const rejected = await page.evaluate(() =>
    window.aismallbizguruAnalytics.track("arbitrary_unlisted_event", {
      raw_input: "CANARY_PRIVATE_USER_TEXT_999888",
    }),
  );
  expect(rejected).toBe(false);

  for (const post of posts) {
    assertCflabContract(post);
  }
  expect(JSON.stringify(posts)).not.toContain(canary);
});

test("artifact contact CTA and confirmed submission attribute source_artifact within the current session only", async ({
  page,
  browser,
}) => {
  const posts = await stubCollector(page);
  await prepareContact(page);
  await page.route("**/api/contact", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, id: "test-attr" }),
    }),
  );

  await page.goto("./artifacts/ai-shopping-readiness");
  await expect
    .poll(() => pageviews(posts, "/artifacts/ai-shopping-readiness").length)
    .toBe(1);
  await page
    .locator(".artifact-cta a[href='/contact']")
    .click();
  await expect(page).toHaveURL(/\/contact$/);
  await expect.poll(() => named(posts, "contact_cta_click").length).toBe(1);
  expect(named(posts, "contact_cta_click")[0].props).toEqual({
    method: "form",
    placement: "artifact-cta",
    source_artifact: "ai-shopping-readiness",
  });

  await fillForm(page);
  await page.getByRole("button", { name: "Send inquiry" }).click();
  await expect(
    page.getByRole("heading", { name: "Thanks! Your message has been received." }),
  ).toBeVisible();
  await expect.poll(() => named(posts, "contact_submit").length).toBe(1);
  expect(named(posts, "contact_submit")[0].props).toEqual({
    category: "automation",
    source_artifact: "ai-shopping-readiness",
  });

  // A fresh browser context/session has no carried-over artifact attribution
  const freshContext = await browser.newContext();
  const freshPage = await freshContext.newPage();
  const freshPosts = await stubCollector(freshPage);
  await prepareContact(freshPage);
  await freshPage.route("**/api/contact", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, id: "test-fresh" }),
    }),
  );
  await freshPage.goto(page.url());
  await fillForm(freshPage);
  await freshPage.getByRole("button", { name: "Send inquiry" }).click();
  await expect(
    freshPage.getByRole("heading", {
      name: "Thanks! Your message has been received.",
    }),
  ).toBeVisible();
  await expect.poll(() => named(freshPosts, "contact_submit").length).toBe(1);
  expect(named(freshPosts, "contact_submit")[0].props).toEqual({
    category: "automation",
  });
  await freshContext.close();
});

