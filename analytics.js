/* AI Small Business Guru analytics client.
   Collector: CFLab Analytics (`cflab-analytics` Worker). This client follows the
   Worker's canonical payload and privacy model, but is self-hosted so the site
   keeps its "scripts must be self-hosted" rule and the page never loads a
   third-party origin. The public tracking ID is safe in a browser; the collector
   checks the source origin against the domains registered for this site.

   Events sent (strictly allowlisted, flat non-content properties only):
   - `pageview`: automatic, once per load.
   - `contact_cta_click`: clicks on contact links (`method` is `form` or `email`,
     `placement`, and optional allowlisted `source_artifact` when clicked from an
     artifact page).
   - `article_engaged`: once after 30 continuous visible seconds and reaching
     halfway through the article body (no content properties).
   - `live_app_click`: clicks from a case study or portfolio card to a live app.
   - `contact_submit`: sent by contact.js only after `/api/contact` confirms
     success (`category`, plus optional session-scoped `source_artifact` if a
     published artifact was viewed within the current 30-minute session).
   - `artifact_catalog_click`: clicks on links to published artifacts
     (`artifact`, `placement`: `catalog` | `related` | `nav` | `page`).
   - `artifact_interaction`: explicit, meaningful user actions inside published
     artifacts (`artifact`, allowlisted `action`, optional allowlisted `mode`).
     Never fires on keystrokes, slider moves, blur, checkboxes, or page load.

   Privacy: no cookies, no persistent visitor identifier, no fingerprint, no raw
   User-Agent, no page content, no form input text, no synthetic fixture values.
   Both the anonymous session ID and optional last-artifact attribution live in
   sessionStorage only and expire after 30 minutes of inactivity. Do Not Track
   and Global Privacy Control suppress every request and storage access. Only the
   pathname (no query string) and UTM parameters are read from the URL; the
   referrer is reduced to a hostname by the collector. Analytics failures are
   silent. */
(function () {
  "use strict";

  var SITE_ID = "as_4YsDnNOcpAQq4l1ARNY2pl";
  var ENDPOINT = "https://analytics.aismallbizguru.com/collect";
  var SESSION_KEY = "aismallbizguru.analytics.session";
  var LAST_ARTIFACT_KEY = "aismallbizguru.analytics.last_artifact";
  var SESSION_IDLE_MS = 30 * 60 * 1000;
  var INTERACTION_COALESCE_MS = 300;
  var TOKEN_RE = /^[a-zA-Z][a-zA-Z0-9_.-]{0,39}$/;

  var PUBLISHED_ARTIFACTS = {
    "ai-shopping-readiness": true,
    "ai-subscription-roi": true,
    "auto-repair-estimate-intake": true,
    "bakery-demand-forecast": true,
    "landscaper-job-records": true,
    "model-routing-economics": true,
    "plumber-service-reports": true,
    "property-maintenance-triage": true,
    "retailer-inquiry-triage": true
  };

  var ALLOWED_ACTIONS = {
    calculator_run: true,
    scenario_select: true,
    demo_run: true,
    fixture_select: true,
    review_approve: true,
    validation_run: true,
    example_generate: true,
    copy_result: true
  };

  var ALLOWED_MODES = {
    calculator: true,
    simulator: true,
    workflow: true,
    economics: true,
    auditor: true,
    effort: true
  };

  var ALLOWED_CATALOG_PLACEMENTS = {
    catalog: true,
    related: true,
    nav: true,
    page: true
  };

  var ALLOWED_CONTACT_METHODS = {
    form: true,
    email: true
  };

  var ALLOWED_CONTACT_CATEGORIES = {
    website: true,
    software: true,
    automation: true,
    ai: true,
    unsure: true
  };

  var ALLOWED_LIVE_PROJECTS = {
    "worth-looking-up": true,
    "fruiting-forecast": true
  };

  var ALLOWED_LIVE_PLACEMENTS = {
    portfolio: true,
    "case-study": true
  };

  var CALCULATOR_FORMS = {
    "roi-calculator-form": "calculator",
    "routing-calculator-form": "calculator",
    "bakery-simulator-form": "simulator",
    "shop-economics-form": "economics",
    "econ-form": "economics",
    "pm-econ-form": "economics",
    "sr-effort-form": "effort"
  };

  var APPROVE_BUTTONS = {
    "approve-draft-btn": "workflow",
    "approve-triage-btn": "workflow",
    "approve-record-btn": "workflow",
    "approve-intake-btn": "workflow",
    "approve-dispatch-btn": "workflow"
  };

  var COPY_BUTTONS = {
    "copy-report-btn": "workflow",
    "copy-followup-btn": "workflow",
    "copy-draft-btn": "workflow",
    "copy-record-btn": "workflow",
    "copy-intake-btn": "workflow",
    "copy-dispatch-btn": "workflow",
    "copy-jsonld-btn": "auditor",
    "copy-csv-btn": "auditor"
  };

  var pageviewSent = false;
  var lastInteractionKey = "";
  var lastInteractionAt = 0;

  function privacyOptOut() {
    try {
      if (navigator.doNotTrack === "1" || window.doNotTrack === "1") return true;
      if (navigator.globalPrivacyControl === true) return true;
    } catch (error) {}
    return false;
  }

  function randomToken(prefix) {
    try {
      var bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      var out = "";
      for (var i = 0; i < bytes.length; i += 1) out += bytes[i].toString(16).padStart(2, "0");
      return prefix + out;
    } catch (error) {
      return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    }
  }

  function sessionId() {
    try {
      var raw = sessionStorage.getItem(SESSION_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.id && typeof parsed.at === "number" && Date.now() - parsed.at < SESSION_IDLE_MS) {
          sessionStorage.setItem(SESSION_KEY, JSON.stringify({ id: parsed.id, at: Date.now() }));
          return parsed.id;
        }
      }
      var next = randomToken("s_");
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ id: next, at: Date.now() }));
      return next;
    } catch (error) {
      return null;
    }
  }

  function artifactSlugFromPath(pathname) {
    if (typeof pathname !== "string") return null;
    var normalized = pathname.replace(/\/+$/, "");
    if (normalized.indexOf("/artifacts/") !== 0) return null;
    var slug = normalized.slice("/artifacts/".length);
    return PUBLISHED_ARTIFACTS[slug] ? slug : null;
  }

  function currentArtifactSlug() {
    return artifactSlugFromPath(window.location.pathname || "");
  }

  function recordLastArtifact(slug) {
    if (!slug || !PUBLISHED_ARTIFACTS[slug] || privacyOptOut()) return;
    try {
      sessionStorage.setItem(LAST_ARTIFACT_KEY, JSON.stringify({ slug: slug, at: Date.now() }));
    } catch (error) {}
  }

  function readLastArtifact() {
    if (privacyOptOut()) return null;
    try {
      var raw = sessionStorage.getItem(LAST_ARTIFACT_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed.slug === "string" &&
        PUBLISHED_ARTIFACTS[parsed.slug] &&
        typeof parsed.at === "number" &&
        Date.now() - parsed.at < SESSION_IDLE_MS
      ) {
        return parsed.slug;
      }
    } catch (error) {}
    return null;
  }

  // Only UTM parameters are read from the query string. No other query value is
  // sent, and the collector stores the pathname without the query.
  function utm() {
    var out = {};
    try {
      var params = new URLSearchParams(window.location.search || "");
      var keys = ["source", "medium", "campaign", "content", "term"];
      for (var i = 0; i < keys.length; i += 1) {
        var value = params.get("utm_" + keys[i]);
        if (value) out[keys[i]] = value.slice(0, 200);
      }
    } catch (error) {}
    return out;
  }

  function cleanToken(value) {
    if (typeof value !== "string") return null;
    var trimmed = value.trim();
    return trimmed && TOKEN_RE.test(trimmed) ? trimmed : null;
  }

  function sanitizeAllowedEvent(name, rawProps) {
    var props = rawProps && typeof rawProps === "object" && !Array.isArray(rawProps) ? rawProps : {};
    var out = {};

    if (name === "article_engaged" && document.querySelector("[data-editorial-body]")) return out;

    if (name === "contact_cta_click") {
      if (!ALLOWED_CONTACT_METHODS[props.method]) return null;
      var placement = cleanToken(props.placement);
      if (!placement) return null;
      out.method = props.method;
      out.placement = placement;
      if (props.source_artifact && PUBLISHED_ARTIFACTS[props.source_artifact]) {
        out.source_artifact = props.source_artifact;
      }
      return out;
    }

    if (name === "live_app_click") {
      if (!ALLOWED_LIVE_PROJECTS[props.project] || !ALLOWED_LIVE_PLACEMENTS[props.placement]) return null;
      out.project = props.project;
      out.placement = props.placement;
      return out;
    }

    if (name === "contact_submit") {
      if (!ALLOWED_CONTACT_CATEGORIES[props.category]) return null;
      out.category = props.category;
      var attributed =
        props.source_artifact && PUBLISHED_ARTIFACTS[props.source_artifact]
          ? props.source_artifact
          : readLastArtifact();
      if (attributed) out.source_artifact = attributed;
      return out;
    }

    if (name === "artifact_catalog_click") {
      if (!PUBLISHED_ARTIFACTS[props.artifact] || !ALLOWED_CATALOG_PLACEMENTS[props.placement]) return null;
      out.artifact = props.artifact;
      out.placement = props.placement;
      return out;
    }

    if (name === "artifact_interaction") {
      if (!PUBLISHED_ARTIFACTS[props.artifact] || !ALLOWED_ACTIONS[props.action]) return null;
      out.artifact = props.artifact;
      out.action = props.action;
      if (props.mode && ALLOWED_MODES[props.mode]) out.mode = props.mode;
      return out;
    }

    return null;
  }

  function send(kind, name, props) {
    try {
      if (privacyOptOut()) return false;
      var session = sessionId();
      if (!session) return false;
      var payload = {
        site: SITE_ID,
        kind: kind,
        name: name,
        path: window.location.pathname,
        session: session,
        event_uid: randomToken("e_"),
        referrer: document.referrer ? new URL(document.referrer).origin : undefined,
        utm: utm(),
        props: props || undefined
      };
      if (!window.fetch) return false;
      fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        keepalive: true,
        mode: "cors",
        credentials: "omit"
      }).catch(function () {});
      return true;
    } catch (error) {
      return false;
    }
  }

  function track(name, props) {
    try {
      if (typeof name !== "string" || !name) return false;
      var sanitized = sanitizeAllowedEvent(name, props);
      if (!sanitized) return false;
      return send("event", name, sanitized);
    } catch (error) {
      return false;
    }
  }

  function trackInteraction(artifact, action, mode) {
    var key = artifact + ":" + action + ":" + (mode || "");
    var now = Date.now();
    if (key === lastInteractionKey && now - lastInteractionAt < INTERACTION_COALESCE_MS) {
      return false;
    }
    lastInteractionKey = key;
    lastInteractionAt = now;
    return track("artifact_interaction", mode ? { artifact: artifact, action: action, mode: mode } : { artifact: artifact, action: action });
  }

  function pageview() {
    if (pageviewSent) return;
    pageviewSent = true;
    var slug = currentArtifactSlug();
    if (slug) recordLastArtifact(slug);
    send("pageview", "pageview");
    var body = document.querySelector("[data-editorial-body]");
    if (body && !privacyOptOut()) observeArticle(body);
  }

  function observeArticle(body) {
    var visibleLongEnough = false;
    var timer;
    function checkDepth() {
      if (!visibleLongEnough || document.hidden) return;
      var bounds = body.getBoundingClientRect();
      if (bounds.top + bounds.height / 2 > window.innerHeight) return;
      window.removeEventListener("scroll", checkDepth);
      document.removeEventListener("visibilitychange", startTimer);
      track("article_engaged");
    }
    function startTimer() {
      window.clearTimeout(timer);
      visibleLongEnough = false;
      if (!document.hidden) {
        timer = window.setTimeout(function () {
          visibleLongEnough = true;
          checkDepth();
        }, 30000);
      }
    }
    window.addEventListener("scroll", checkDepth, { passive: true });
    document.addEventListener("visibilitychange", startTimer);
    startTimer();
  }

  function contactPlacement(anchor) {
    if (anchor.closest("nav")) return "nav";
    if (anchor.closest("footer")) return "footer";
    var section = anchor.closest("section");
    if (section) {
      if (section.id) return section.id;
      if (section.classList.contains("artifact-cta")) return "artifact-cta";
      if (section.classList.contains("work-cta")) return "work-cta";
    }
    return "page";
  }

  function catalogPlacement(anchor) {
    if (anchor.closest("nav") || anchor.closest("footer")) return "nav";
    var path = (window.location.pathname || "").replace(/\/+$/, "");
    if (path === "/artifacts") return "catalog";
    if (currentArtifactSlug()) return "related";
    return "page";
  }

  function classifyButtonInteraction(button, artifact) {
    if (!button || button.disabled || button.getAttribute("aria-disabled") === "true") return null;

    var id = button.id || "";
    if (APPROVE_BUTTONS[id]) return { action: "review_approve", mode: APPROVE_BUTTONS[id] };
    if (COPY_BUTTONS[id]) return { action: "copy_result", mode: COPY_BUTTONS[id] };
    if (id === "apply-canonical-sync-btn") return { action: "validation_run", mode: "auditor" };
    if (id === "advance-wo-btn") return { action: "demo_run", mode: "workflow" };

    if (button.getAttribute("data-action") === "use-recommended") {
      return { action: "calculator_run", mode: "simulator" };
    }

    if (
      button.hasAttribute("data-econ-preset") ||
      button.hasAttribute("data-econ-scenario")
    ) {
      return { action: "scenario_select", mode: "economics" };
    }
    if (button.hasAttribute("data-eff-preset")) {
      return { action: "scenario_select", mode: "effort" };
    }
    if (button.hasAttribute("data-sr-scenario")) {
      return { action: "scenario_select", mode: "auditor" };
    }
    if (
      button.hasAttribute("data-scenario") ||
      button.hasAttribute("data-pm-scenario") ||
      button.hasAttribute("data-queue")
    ) {
      var mode =
        artifact === "ai-subscription-roi" || artifact === "model-routing-economics"
          ? "calculator"
          : "workflow";
      return { action: "scenario_select", mode: mode };
    }

    if (button.hasAttribute("data-product")) {
      return { action: "fixture_select", mode: "simulator" };
    }
    if (
      button.hasAttribute("data-fixture") ||
      button.hasAttribute("data-property") ||
      button.hasAttribute("data-request-id") ||
      button.hasAttribute("data-inquiry-id") ||
      button.classList.contains("queue-item")
    ) {
      return { action: "fixture_select", mode: "workflow" };
    }

    return null;
  }

  // One delegated click listener covers contact links, mailto links, marked
  // live-product links, artifact catalog clicks, and discrete artifact actions
  // without adding inline handlers or per-artifact analytics scripts.
  document.addEventListener("click", function (event) {
    try {
      var target = event.target;
      if (!target || !target.closest) return;

      var anchor = target.closest("a");
      if (anchor) {
        var project = anchor.getAttribute("data-live-project");
        if (project) {
          track("live_app_click", {
            project: project,
            placement: anchor.closest(".work-card") ? "portfolio" : "case-study"
          });
          return;
        }

        var href = anchor.getAttribute("href") || "";
        var sourceArtifact = currentArtifactSlug();
        if (href.indexOf("mailto:") === 0) {
          var mailProps = { method: "email", placement: contactPlacement(anchor) };
          if (sourceArtifact) mailProps.source_artifact = sourceArtifact;
          track("contact_cta_click", mailProps);
          return;
        }

        var url;
        try {
          url = new URL(anchor.href, window.location.href);
        } catch (error) {
          return;
        }
        if (url.origin === window.location.origin) {
          if (url.pathname === "/contact" || url.pathname === "/contact/") {
            var formProps = { method: "form", placement: contactPlacement(anchor) };
            if (sourceArtifact) formProps.source_artifact = sourceArtifact;
            track("contact_cta_click", formProps);
            return;
          }
          var targetSlug = artifactSlugFromPath(url.pathname);
          if (targetSlug && targetSlug !== sourceArtifact) {
            track("artifact_catalog_click", {
              artifact: targetSlug,
              placement: catalogPlacement(anchor)
            });
          }
        }
        return;
      }

      var artifact = currentArtifactSlug();
      if (!artifact) return;
      var button = target.closest("button");
      if (!button) return;
      var interaction = classifyButtonInteraction(button, artifact);
      if (interaction) {
        trackInteraction(artifact, interaction.action, interaction.mode);
      }
    } catch (error) {}
  }, true);

  // Explicit form submission inside artifacts counts as one completed action.
  // Live recalculation on typing/sliders is intentionally not tracked.
  document.addEventListener("submit", function (event) {
    try {
      var artifact = currentArtifactSlug();
      if (!artifact) return;
      var form = event.target;
      var id = form && typeof form.id === "string" ? form.id : "";
      if (CALCULATOR_FORMS[id]) {
        trackInteraction(artifact, "calculator_run", CALCULATOR_FORMS[id]);
      } else if (id === "custom-inquiry-form") {
        trackInteraction(artifact, "demo_run", "workflow");
      }
    } catch (error) {}
  }, true);

  window.aismallbizguruAnalytics = { track: track };

  if (document.readyState === "complete") window.setTimeout(pageview, 0);
  else window.addEventListener("load", pageview, { once: true });
}());
