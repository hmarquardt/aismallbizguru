import { test, expect } from "@playwright/test";

const PAGES = [
  "/",
  "/artifacts",
  "/artifacts/ai-industry-intelligence-desk",
  "/contact",
  "/404.html",
];

const REQUIRED = {
  "strict-transport-security": "max-age=31536000",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
};

test("served pages carry the strict security header set", async ({ request }) => {
  for (const path of PAGES) {
    const response = await request.get(path);
    expect(response.status(), `${path} must be served`).toBeLessThan(400);
    const headers = response.headers();
    for (const [name, value] of Object.entries(REQUIRED)) {
      expect(headers[name], `${name} on ${path}`).toBe(value);
    }
    const csp = headers["content-security-policy"];
    expect(csp, `CSP on ${path}`).toContain("default-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("connect-src 'self' https://analytics.aismallbizguru.com");
    expect(csp).toContain("https://cloudflareinsights.com");
    expect(csp).toContain("https://static.cloudflareinsights.com");
    expect(csp).toContain("https://challenges.cloudflare.com");
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).not.toContain("unsafe-eval");
    expect(headers["permissions-policy"]).toContain("clipboard-write=(self)");
  }
});

test.describe("strict CSP keeps artifact behavior intact", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("prompt generation, copying, and JSON-LD survive the policy", async ({ page }) => {
    const errors = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.goto("/artifacts/ai-industry-intelligence-desk");
    await page.click("#load-example-btn");
    await expect(page.locator("#prompt-output")).not.toHaveValue("");
    await page.click("#copy-prompt-btn");
    await expect(page.locator('[data-desk="copy-status"]')).toContainText("copied");
    const jsonLd = await page.locator('script[type="application/ld+json"]').count();
    expect(jsonLd).toBeGreaterThan(0);
    expect(errors.filter((entry) => /Content Security Policy/i.test(entry))).toEqual([]);
  });
});
