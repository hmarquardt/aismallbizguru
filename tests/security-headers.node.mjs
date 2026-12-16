import test from "node:test";
import assert from "node:assert/strict";
import worker from "../site-worker.mjs";

// Every response class the Worker can produce must carry the full header set.
const ASSET_ENV = {
  ASSETS: {
    fetch(request) {
      const url = new URL(request.url);
      if (url.pathname === "/missing") {
        return new Response("<!doctype html><title>Not found</title>", {
          status: 404,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      }
      return new Response("<!doctype html><title>Home</title>", {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    },
  },
};

const REQUIRED_HEADERS = {
  "strict-transport-security": "max-age=31536000",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
};

function assertStrictCsp(csp) {
  assert.ok(csp, "content-security-policy is required");
  const directives = csp.split(";").map((part) => part.trim());
  assert.ok(directives.includes("default-src 'none'"));
  assert.ok(directives.includes("frame-ancestors 'none'"));
  assert.ok(directives.includes("object-src 'none'"));
  assert.ok(directives.includes("base-uri 'none'"));
  assert.ok(directives.includes("form-action 'self'"));
  assert.ok(directives.includes("style-src 'self'"));
  assert.ok(
    directives.includes(
      "script-src 'self' https://challenges.cloudflare.com https://static.cloudflareinsights.com",
    ),
    "Turnstile and the intentional Cloudflare Web Analytics beacon are the only script hosts",
  );
  assert.ok(
    directives.includes(
      "connect-src 'self' https://analytics.aismallbizguru.com https://challenges.cloudflare.com https://cloudflareinsights.com",
    ),
    "CFLab, Turnstile and Cloudflare Web Analytics are the only connect targets",
  );
  // Strictness guarantees from WPS-20.
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
  assert.doesNotMatch(csp, /\bhttp:/);
  assert.doesNotMatch(csp, /(^|[ ;])\*([ ;]|$)/);
  // Both collectors in use are explicitly permitted; nothing else is.
  assert.match(csp, /https:\/\/static\.cloudflareinsights\.com/);
  assert.match(csp, /connect-src[^;]*https:\/\/cloudflareinsights\.com/);
  assert.doesNotMatch(csp, /googletagmanager|google-analytics|doubleclick|facebook\.net/i);
}

function assertDocumentHeaders(response, expectedReferrer) {
  for (const [name, value] of Object.entries(REQUIRED_HEADERS)) {
    assert.equal(response.headers.get(name), value, `${name} header`);
  }
  assert.equal(response.headers.get("referrer-policy"), expectedReferrer);
  const permissions = response.headers.get("permissions-policy");
  assert.ok(permissions.includes("clipboard-write=(self)"), "copy buttons need clipboard-write");
  assert.ok(permissions.includes("camera=()"), "camera must be denied");
  assert.ok(permissions.includes("geolocation=()"), "geolocation must be denied");
  assertStrictCsp(response.headers.get("content-security-policy"));
}

test("HTML pages, artifact pages, and 404s carry the full security header set", async () => {
  for (const path of [
    "/",
    "/artifacts",
    "/artifacts/ai-industry-intelligence-desk",
    "/contact",
    "/missing",
  ]) {
    const response = await worker.fetch(
      new Request(`https://aismallbizguru.com${path}`),
      ASSET_ENV,
    );
    assert.equal(
      response.status,
      path === "/missing" ? 404 : 200,
      "status is preserved through header injection",
    );
    assertDocumentHeaders(response, "strict-origin-when-cross-origin");
  }
});

test("asset bodies and content types are passed through unchanged", async () => {
  const response = await worker.fetch(
    new Request("https://aismallbizguru.com/styles.css"),
    ASSET_ENV,
  );
  assert.equal(response.headers.get("content-type"), "text/html; charset=utf-8");
  assert.match(await response.text(), /<title>Home<\/title>/);
});

test("canonical redirects keep their status, location, and gain the header set", async () => {
  const www = await worker.fetch(
    new Request("https://www.aismallbizguru.com/contact?from=www"),
    { ASSETS: { fetch() { throw new Error("www must redirect before serving assets"); } } },
  );
  assert.equal(www.status, 308);
  assert.equal(www.headers.get("location"), "https://aismallbizguru.com/contact?from=www");
  assertDocumentHeaders(www, "strict-origin-when-cross-origin");

  const slash = await worker.fetch(
    new Request("https://aismallbizguru.com/getting-started/"),
    { ASSETS: { fetch() { throw new Error("trailing slash must redirect"); } } },
  );
  assert.equal(slash.status, 308);
  assert.equal(slash.headers.get("location"), "https://aismallbizguru.com/getting-started");
  assertDocumentHeaders(slash, "strict-origin-when-cross-origin");
});

test("contact API responses keep JSON content type and no-referrer while gaining the rest", async () => {
  const response = await worker.fetch(
    new Request("https://aismallbizguru.com/api/contact", { method: "GET" }),
    {},
  );
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(response.headers.get("allow"), "POST");
  for (const [name, value] of Object.entries(REQUIRED_HEADERS)) {
    assert.equal(response.headers.get(name), value, `${name} header on API response`);
  }
  assert.equal(
    response.headers.get("referrer-policy"),
    "no-referrer",
    "API responses keep the stricter no-referrer policy",
  );
  assertStrictCsp(response.headers.get("content-security-policy"));
});
