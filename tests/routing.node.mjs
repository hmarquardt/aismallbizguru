import test from "node:test";
import assert from "node:assert/strict";
import worker from "../site-worker.mjs";

test("www redirects every path to HTTPS apex without losing encoded or repeated query values", async () => {
  for (const path of [
    "/",
    "/getting-started?from=www",
    "/contact?from=www",
    "/a%20b?q=a%2Fb&q=&flag",
  ]) {
    const response = await worker.fetch(new Request(`https://www.aismallbizguru.com${path}`), {
      ASSETS: { fetch() { throw new Error("www must redirect before serving assets"); } },
    });
    assert.equal(response.status, 308);
    assert.equal(response.headers.get("location"), `https://aismallbizguru.com${path}`);
  }
});

test("www and the guide trailing slash normalize in one canonical redirect", async () => {
  const response = await worker.fetch(
    new Request("https://www.aismallbizguru.com/getting-started/?utm=a%2Fb&utm="),
    { ASSETS: { fetch() { throw new Error("redirect must not reach assets"); } } },
  );
  assert.equal(response.status, 308);
  assert.equal(
    response.headers.get("location"),
    "https://aismallbizguru.com/getting-started?utm=a%2Fb&utm=",
  );
  const slash = await worker.fetch(
    new Request("https://aismallbizguru-site.hmarquardt.workers.dev/getting-started/"),
    { ASSETS: { fetch() { throw new Error("redirect must not reach assets"); } } },
  );
  assert.equal(slash.status, 308);
  assert.equal(
    slash.headers.get("location"),
    "https://aismallbizguru-site.hmarquardt.workers.dev/getting-started",
  );
});

test("portfolio and artifact routes are served by static assets, not the Worker", async () => {
  for (const path of [
    "/work",
    "/work/worth-looking-up",
    "/work/fruiting-forecast",
    "/artifacts",
    "/artifacts/ai-subscription-roi",
    "/artifacts/social/og.png",
    "/artifacts/ai-subscription-roi/social/og.png",
    "/artifacts/ai-subscription-roi/social/x.png",
    "/artifacts/model-routing-economics",
    "/artifacts/model-routing-economics/social/og.png",
    "/artifacts/model-routing-economics/social/x.png",
    "/artifacts/plumber-service-reports",
    "/artifacts/plumber-service-reports/social/og.png",
    "/artifacts/plumber-service-reports/social/x.png",
    "/artifacts/bakery-demand-forecast",
    "/artifacts/bakery-demand-forecast/social/og.png",
    "/artifacts/bakery-demand-forecast/social/x.png",
    "/artifacts/retailer-inquiry-triage",
    "/artifacts/retailer-inquiry-triage/social/og.png",
    "/artifacts/retailer-inquiry-triage/social/x.png",
    "/artifacts/landscaper-job-records",
    "/artifacts/landscaper-job-records/social/og.png",
    "/artifacts/landscaper-job-records/social/x.png",
    "/artifacts/auto-repair-estimate-intake",
    "/artifacts/auto-repair-estimate-intake/social/og.png",
    "/artifacts/auto-repair-estimate-intake/social/x.png",
    "/artifacts/property-maintenance-triage",
    "/artifacts/property-maintenance-triage/social/og.png",
    "/artifacts/property-maintenance-triage/social/x.png",
    "/artifacts/ai-shopping-readiness",
    "/artifacts/ai-shopping-readiness/social/og.png",
    "/artifacts/ai-shopping-readiness/social/x.png",
    "/artifacts/ai-industry-intelligence-desk",
    "/artifacts/ai-industry-intelligence-desk/builder.js",
    "/artifacts/ai-industry-intelligence-desk/social/og.png",
    "/artifacts/ai-industry-intelligence-desk/social/x.png",
  ]) {
    const request = new Request(`https://aismallbizguru.com${path}`);
    const found = new Response("Work", { status: 200 });
    const response = await worker.fetch(request, {
      ASSETS: {
        fetch(received) {
          assert.equal(received, request);
          return found;
        },
      },
    });
    // Headers are injected on a copy, so identity is no longer preserved; the
    // status and body of the asset response still pass through unchanged.
    assert.equal(response.status, found.status);
    assert.equal(await response.text(), "Work");
  }
});

test("apex and workers.dev serve the guide directly and preserve real 404s", async () => {
  for (const host of ["aismallbizguru.com", "aismallbizguru-site.hmarquardt.workers.dev"]) {
    for (const path of ["/getting-started", "/getting-started?from=home"]) {
      const request = new Request(`https://${host}${path}`);
      const found = new Response("Getting started", { status: 200 });
      const response = await worker.fetch(request, {
        ASSETS: {
          fetch(received) {
            assert.equal(received, request);
            return found;
          },
        },
      });
      assert.equal(response.status, found.status);
      assert.equal(await response.text(), "Getting started");
    }
    const request = new Request(`https://${host}/not-a-real-page`);
    const notFound = new Response("Page not found", { status: 404 });
    const response = await worker.fetch(request, {
      ASSETS: { fetch(received) { assert.equal(received, request); return notFound; } },
    });
    assert.equal(response.status, notFound.status);
    assert.equal(await response.text(), "Page not found");
  }
});
