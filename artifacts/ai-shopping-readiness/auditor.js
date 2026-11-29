/**
 * TOOL-003: AI Shopping Readiness — Product Data Consistency & Discovery Preparation.
 *
 * Zero external dependencies. Pure deterministic comparisons run entirely in
 * local browser memory: no network requests, no persistent storage, no merchant
 * account access, no live crawling, and no LLM ranking simulation. Every
 * merchant, product, SKU, URL, and crawler snapshot below is fictional and uses
 * reserved `.example` domains.
 *
 * Documented platform requirements, conditional requirements, optional
 * enhancements, and general engineering practice are kept separate. A passing
 * technical audit removes barriers to eligibility; it never predicts or
 * guarantees ChatGPT or Google AI shopping appearance, placement, or ranking.
 * Every rendered string goes through createElement + textContent so pasted
 * markup stays inert text.
 */

export const MAX_INPUT_CHARS = 25000;

export const FRESHNESS_THRESHOLDS = { warnHours: 24, failHours: 72 };

export const DOCUMENTED_SOURCES = [
  {
    id: "openai-product-feeds",
    platform: "OpenAI ChatGPT Shopping",
    label: "OpenAI Product Feed Guide",
    url: "https://developers.openai.com/commerce/guides/submit-product-feeds",
    verifiedOn: "2026-11-28",
    scope:
      "Core feed attributes (item_id, title, description, url, brand, seller_name, image_url, availability, numeric price with ISO 4217 currency, geo fields) and conditional item_group_id variant grouping.",
  },
  {
    id: "openai-merchants",
    platform: "OpenAI ChatGPT Shopping",
    label: "OpenAI Merchants",
    url: "https://chatgpt.com/merchants/",
    verifiedOn: "2026-11-28",
    scope:
      "Merchant onboarding surface. Feed submission and crawler access remove technical barriers to eligibility; inclusion, display, and ordering are never guaranteed.",
  },
  {
    id: "google-merchant-listing",
    platform: "Google Search",
    label: "Google Merchant Listing Structured Data",
    url: "https://developers.google.com/search/docs/appearance/structured-data/merchant-listing",
    verifiedOn: "2026-11-28",
    scope:
      "Product with a direct Offer (not AggregateOffer) carrying numeric price, ISO 4217 priceCurrency, and Schema.org availability in the initial HTML. shippingDetails, hasMerchantReturnPolicy, ProductGroup/hasVariant, brand, sku, and identifiers are recommended or conditional enhancements.",
  },
  {
    id: "google-merchant-center-spec",
    platform: "Google Merchant Center",
    label: "Google Merchant Center Product Data Specification",
    url: "https://support.google.com/merchants/answer/7052112",
    verifiedOn: "2026-11-28",
    scope:
      "Universally required feed attributes (id, title, description, link, image_link, availability, price) plus conditional brand, gtin, mpn, or identifier_exists: no for custom and handmade goods without manufacturer identifiers.",
  },
];

const UNSAFE_MARKUP_PATTERNS = [
  { key: "<script", pattern: /<script/i },
  { key: "onerror=", pattern: /\bonerror\s*=/i },
  { key: "onload=", pattern: /\bonload\s*=/i },
  { key: "javascript:", pattern: /javascript\s*:/i },
];

const AVAILABILITY_ALIASES = {
  instock: "in_stock",
  instocknow: "in_stock",
  available: "in_stock",
  outofstock: "out_of_stock",
  soldout: "out_of_stock",
  unavailable: "out_of_stock",
  preorder: "pre_order",
  presale: "pre_order",
  backorder: "backorder",
  backordered: "backorder",
  unknown: "unknown",
  limitedavailability: "unknown",
  discontinued: "unknown",
};

export const AVAILABILITY_SCHEMA_URLS = {
  in_stock: "https://schema.org/InStock",
  out_of_stock: "https://schema.org/OutOfStock",
  pre_order: "https://schema.org/PreOrder",
  backorder: "https://schema.org/BackOrder",
};

export const AVAILABILITY_LABELS = {
  in_stock: "In stock",
  out_of_stock: "Out of stock",
  pre_order: "Pre-order",
  backorder: "Backorder",
  unknown: "Unknown",
};

function asText(value) {
  if (typeof value === "string") {
    return value;
  }
  if (value === null || value === undefined) {
    return "";
  }
  return String(value);
}

function trimmed(value) {
  return asText(value).trim();
}

function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function truncate(value, limit = 180) {
  const text = asText(value);
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

function numeric(value) {
  const text = trimmed(value).replace(/,/g, "");
  if (text === "") {
    return null;
  }
  const parsed = Number(text.replace(/[^0-9.eE+-]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeCurrency(value) {
  return trimmed(value).toUpperCase();
}

function isIsoCurrency(value) {
  return /^[A-Z]{3}$/.test(normalizeCurrency(value));
}

function detectUnsafeMarkup(text) {
  const value = asText(text);
  const hits = [];
  for (const spec of UNSAFE_MARKUP_PATTERNS) {
    if (spec.pattern.test(value)) {
      hits.push(spec.key);
    }
  }
  return hits;
}

export function normalizeAvailability(value) {
  const text = trimmed(value).toLowerCase();
  if (text === "") {
    return "unknown";
  }
  const withoutSchema = text
    .replace(/^https?:\/\/schema\.org\//, "")
    .replace(/^schema:/, "");
  const compact = withoutSchema.replace(/[\s_-]+/g, "");
  return AVAILABILITY_ALIASES[compact] ?? "unknown";
}


export function normalizeUrl(raw) {
  const text = trimmed(raw);
  const result = {
    valid: false,
    isHttps: false,
    isAbsolute: false,
    normalized: "",
    reason: "",
  };
  if (text === "") {
    result.reason = "empty";
    return result;
  }
  if (/^(javascript|data|vbscript|blob|mailto|file|ftp):/i.test(text)) {
    const scheme = text.slice(0, text.indexOf(":")).toLowerCase();
    result.reason = `unsupported scheme (${scheme}:)`;
    return result;
  }
  if (text.startsWith("//")) {
    result.reason = "protocol-relative URL";
    return result;
  }
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    result.reason = "relative path (absolute URL required)";
    return result;
  }
  let url;
  try {
    url = new URL(text);
  } catch {
    result.reason = "unparseable URL";
    return result;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    result.reason = `unsupported scheme (${url.protocol})`;
    return result;
  }
  if (!url.hostname) {
    result.reason = "missing hostname";
    return result;
  }
  const path = url.pathname.replace(/\/+$/, "") || "/";
  result.valid = true;
  result.isAbsolute = true;
  result.isHttps = url.protocol === "https:";
  result.normalized = `${url.protocol}//${url.hostname.toLowerCase()}${
    url.port ? `:${url.port}` : ""
  }${path}${url.search}`;
  if (!result.isHttps) {
    result.reason = "http: scheme is not HTTPS";
  }
  return result;
}

function typeList(node) {
  if (!node || typeof node !== "object") {
    return [];
  }
  const raw = node["@type"];
  if (!raw) {
    return [];
  }
  return (Array.isArray(raw) ? raw : [raw]).map((entry) =>
    asText(entry).toLowerCase(),
  );
}

function hasType(node, name) {
  return typeList(node).includes(name.toLowerCase());
}

function collectNodes(parsed) {
  const queue = [parsed];
  const nodes = [];
  const seen = new Set();
  let guard = 0;
  while (queue.length > 0 && guard < 200) {
    guard += 1;
    const node = queue.shift();
    if (!node || typeof node !== "object" || seen.has(node)) {
      continue;
    }
    seen.add(node);
    if (Array.isArray(node)) {
      queue.push(...node);
      continue;
    }
    nodes.push(node);
    if (Array.isArray(node["@graph"])) {
      queue.push(...node["@graph"]);
    }
  }
  return nodes;
}

function asArray(value) {
  if (value === null || value === undefined) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
}

function firstImageUrl(value) {
  const entries = asArray(value);
  for (const entry of entries) {
    if (typeof entry === "string" && entry.trim() !== "") {
      return entry.trim();
    }
    if (entry && typeof entry === "object") {
      const url = trimmed(entry.url ?? entry.contentUrl);
      if (url !== "") {
        return url;
      }
    }
  }
  return "";
}

function brandNameOf(product) {
  if (!product) {
    return "";
  }
  const brand = product.brand;
  if (typeof brand === "string") {
    return brand.trim();
  }
  if (brand && typeof brand === "object") {
    return trimmed(brand.name);
  }
  return "";
}

function identifierOf(product) {
  if (!product) {
    return "";
  }
  const keys = ["gtin14", "gtin13", "gtin12", "gtin8", "gtin", "mpn"];
  for (const key of keys) {
    const value = trimmed(product[key]);
    if (value !== "") {
      return value;
    }
  }
  return "";
}

function buildOffer(rawOffer) {
  const base = {
    type: "missing",
    price: "",
    priceCurrency: "",
    availability: "",
    url: "",
    shippingDetails: false,
    hasMerchantReturnPolicy: false,
    raw: null,
  };
  const offer = asArray(rawOffer)[0];
  if (!offer || typeof offer !== "object") {
    return base;
  }
  const isAggregate = hasType(offer, "AggregateOffer");
  return {
    type: isAggregate ? "AggregateOffer" : "Offer",
    price: trimmed(offer.price ?? offer.lowPrice),
    priceCurrency: trimmed(offer.priceCurrency),
    availability: trimmed(offer.availability),
    url: trimmed(offer.url),
    shippingDetails: Boolean(offer.shippingDetails),
    hasMerchantReturnPolicy: Boolean(offer.hasMerchantReturnPolicy),
    raw: offer,
  };
}

export function parseSafeJsonLd(rawText) {
  const result = {
    ok: false,
    errorType: null,
    errorMessage: "",
    parsed: null,
    product: null,
    offer: null,
    productGroup: null,
    viaVariant: false,
    hasUnsafeMarkup: false,
  };
  const text = asText(rawText);
  result.hasUnsafeMarkup = detectUnsafeMarkup(text).length > 0;

  if (text.trim() === "") {
    result.errorType = "empty";
    result.errorMessage = "JSON-LD input is empty.";
    return result;
  }
  if (text.length > MAX_INPUT_CHARS) {
    result.errorType = "too-large";
    result.errorMessage = `JSON-LD input is ${text.length} characters; the limit is ${MAX_INPUT_CHARS} characters. Input was not parsed.`;
    return result;
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    result.errorType = "syntax-error";
    result.errorMessage = `Invalid JSON syntax: ${asText(error?.message)}`;
    return result;
  }
  result.parsed = parsed;
  result.ok = true;

  if (!parsed || typeof parsed !== "object") {
    result.ok = false;
    result.errorType = "not-object";
    result.errorMessage =
      "JSON parsed, but the root value is not an object or array of objects.";
    return result;
  }

  const nodes = collectNodes(parsed);
  if (nodes.length === 0) {
    result.ok = false;
    result.errorType = "not-object";
    result.errorMessage =
      "JSON parsed, but no object nodes were found to inspect.";
    return result;
  }

  const directProduct = nodes.find((node) => hasType(node, "Product")) ?? null;
  const productGroup = nodes.find((node) => hasType(node, "ProductGroup")) ?? null;

  if (directProduct) {
    result.product = directProduct;
    result.productGroup = productGroup;
  } else if (productGroup) {
    const variants = asArray(productGroup.hasVariant).filter((variant) =>
      hasType(variant, "Product"),
    );
    const variant = variants[0] ?? null;
    result.product = variant ?? productGroup;
    result.productGroup = productGroup;
    result.viaVariant = Boolean(variant);
  }

  const offerSource = result.product?.offers ?? productGroup?.offers ?? null;
  result.offer = buildOffer(offerSource);

  if (result.product) {
    if (result.product.shippingDetails) {
      result.offer.shippingDetails = true;
    }
    if (result.product.hasMerchantReturnPolicy) {
      result.offer.hasMerchantReturnPolicy = true;
    }
  }

  return result;
}

export function buildJsonLdView(parseResult) {
  const product = parseResult?.product ?? null;
  const offer = parseResult?.offer ?? null;
  return {
    available: Boolean(product),
    name: trimmed(product?.name),
    description: trimmed(product?.description),
    brand: brandNameOf(product),
    sku: trimmed(product?.sku ?? product?.productID),
    identifier: identifierOf(product),
    image: firstImageUrl(product?.image),
    productUrl: trimmed(product?.url),
    productGroupId: trimmed(
      parseResult?.productGroup?.productGroupID ??
        parseResult?.productGroup?.["@id"] ??
        product?.isVariantOf?.productGroupID ??
        product?.isVariantOf?.["@id"],
    ),
    offerType: offer?.type ?? "missing",
    price: trimmed(offer?.price),
    currency: trimmed(offer?.priceCurrency),
    availability: trimmed(offer?.availability),
    offerUrl: trimmed(offer?.url),
    shippingDetails: Boolean(offer?.shippingDetails),
    hasMerchantReturnPolicy: Boolean(offer?.hasMerchantReturnPolicy),
  };
}

function jsonLdText(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

const CAMP_MUG_JSONLD = {
  "@context": "https://schema.org",
  "@type": "Product",
  name: "Insulated Camp Mug 16oz — Forest Green",
  description:
    "Double-wall stainless camp mug with a press-fit lid and powder-coated forest green finish. Holds 16oz.",
  sku: "SYN-SKU-MUG-16-GRN",
  gtin13: "0012345678905",
  image: "https://northpine-goods.example/images/camp-mug-16oz-forest.jpg",
  brand: { "@type": "Brand", name: "Northpine Outdoor Goods (Synthetic)" },
  isVariantOf: {
    "@type": "ProductGroup",
    productGroupID: "SYN-GRP-MUG-16",
    name: "Insulated Camp Mug 16oz",
  },
  offers: {
    "@type": "Offer",
    url: "https://northpine-goods.example/products/insulated-camp-mug-16oz-forest",
    price: "34.00",
    priceCurrency: "USD",
    availability: "https://schema.org/InStock",
    shippingDetails: {
      "@type": "OfferShippingDetails",
      description: "Free standard US shipping (3-5 business days)",
      shippingDestination: { "@type": "DefinedRegion", addressCountry: "US" },
    },
    hasMerchantReturnPolicy: {
      "@type": "MerchantReturnPolicy",
      description: "30-day unused returns",
      applicableCountry: "US",
    },
  },
};

const ESPRESSO_JSONLD = {
  "@context": "https://schema.org",
  "@type": "Product",
  name: "Single-Origin Espresso Beans 2lb",
  description:
    "Washed single-origin espresso roast, 2lb bag. Roasted to order and sealed with a one-way valve.",
  sku: "SYN-SKU-ESP-2LB",
  gtin13: "0012345678912",
  image: "https://harbor-roasters.example/images/espresso-beans-2lb.jpg",
  brand: { "@type": "Brand", name: "Harbor Coffee Roasters (Synthetic)" },
  offers: {
    "@type": "Offer",
    price: "38.00",
    priceCurrency: "USD",
    availability: "https://schema.org/InStock",
  },
};

const KNIFE_JSONLD = {
  "@context": "https://schema.org",
  "@type": "Product",
  name: "Hand-Forged Chef Knife — 8-Inch Walnut",
  description:
    "Hand-forged high-carbon steel chef knife with a stabilized walnut handle. Each blade is finished individually.",
  sku: "SYN-SKU-KNIFE-8-WAL",
  image: "/img/knife.png",
  brand: { "@type": "Brand", name: "Foundry Craft Workshop (Synthetic)" },
  isVariantOf: {
    "@type": "ProductGroup",
    productGroupID: "SYN-GRP-KNIFE",
    name: "Hand-Forged Chef Knife",
  },
  offers: {
    "@type": "Offer",
    url: "https://foundry-workshop.example/products/chef-knife-8in-walnut",
    price: "185.00",
    priceCurrency: "USD",
    availability: "https://schema.org/InStock",
  },
};

const MALFORMED_JSONLD =
  '{ "name": "Trail Flask 24oz", "offers": { "price": "28.00", <script>window.__shopXss=1</script><img src=x onerror="window.__shopXss=2">';

export const SYNTHETIC_SCENARIOS = {
  "consistent-ready": {
    key: "consistent-ready",
    merchant: "Northpine Outdoor Goods (Synthetic)",
    product: "Insulated Camp Mug 16oz — Forest Green",
    label: "Consistent complete product",
    summary:
      "One canonical record drives the page, JSON-LD, and feed with a fresh feed, SSR HTML, allowed crawlers, and reachable imagery.",
    truth: {
      title: "Insulated Camp Mug 16oz — Forest Green",
      description:
        "Double-wall stainless camp mug with a press-fit lid and powder-coated forest green finish. Holds 16oz.",
      brand: "Northpine Outdoor Goods (Synthetic)",
      sellerName: "Northpine Outdoor Goods (Synthetic)",
      sku: "SYN-SKU-MUG-16-GRN",
      gtin: "0012345678905",
      customHandmade: false,
      price: "34.00",
      currency: "USD",
      availability: "in_stock",
      variantGroup: "SYN-GRP-MUG-16",
      variantLabel: "16oz / Forest Green",
      url: "https://northpine-goods.example/products/insulated-camp-mug-16oz-forest",
      imageUrl:
        "https://northpine-goods.example/images/camp-mug-16oz-forest.jpg",
      shipping: "Free standard US shipping (3-5 business days)",
      returns: "30-day unused returns",
    },
    page: {
      title: "Insulated Camp Mug 16oz — Forest Green",
      price: "34.00",
      currency: "USD",
      availability: "in_stock",
      canonicalUrl:
        "https://northpine-goods.example/products/insulated-camp-mug-16oz-forest",
      imageUrl:
        "https://northpine-goods.example/images/camp-mug-16oz-forest.jpg",
    },
    jsonldRaw: jsonLdText(CAMP_MUG_JSONLD),
    feed: {
      itemId: "SYN-SKU-MUG-16-GRN",
      itemGroupId: "SYN-GRP-MUG-16",
      title: "Insulated Camp Mug 16oz — Forest Green",
      price: "34.00",
      currency: "USD",
      availability: "in_stock",
      url: "https://northpine-goods.example/products/insulated-camp-mug-16oz-forest",
      imageUrl:
        "https://northpine-goods.example/images/camp-mug-16oz-forest.jpg",
      feedAgeHours: 1.5,
    },
    crawler: {
      htmlMode: "ssr-initial-html",
      httpStatus: "200",
      robotsOpenAI: "allowed",
      robotsGoogle: "allowed",
      imageStatus: "200",
    },
  },
  "price-stock-conflict": {
    key: "price-stock-conflict",
    merchant: "Harbor Coffee Roasters (Synthetic)",
    product: "Single-Origin Espresso Beans 2lb",
    label: "Price / stock / currency conflict",
    summary:
      "Canonical truth and the visible page say $42.00 USD and out of stock, while JSON-LD and the feed carry stale $38.00 pricing, a CAD currency, in-stock availability, and a 96h-old feed.",
    truth: {
      title: "Single-Origin Espresso Beans 2lb",
      description:
        "Washed single-origin espresso roast, 2lb bag. Roasted to order and sealed with a one-way valve.",
      brand: "Harbor Coffee Roasters (Synthetic)",
      sellerName: "Harbor Coffee Roasters (Synthetic)",
      sku: "SYN-SKU-ESP-2LB",
      gtin: "0012345678912",
      customHandmade: false,
      price: "42.00",
      currency: "USD",
      availability: "out_of_stock",
      variantGroup: "",
      variantLabel: "",
      url: "https://harbor-roasters.example/products/espresso-beans-2lb",
      imageUrl:
        "https://harbor-roasters.example/images/espresso-beans-2lb.jpg",
      shipping: "",
      returns: "",
    },
    page: {
      title: "Single-Origin Espresso Beans 2lb",
      price: "42.00",
      currency: "USD",
      availability: "out_of_stock",
      canonicalUrl:
        "https://harbor-roasters.example/products/espresso-beans-2lb",
      imageUrl:
        "https://harbor-roasters.example/images/espresso-beans-2lb.jpg",
    },
    jsonldRaw: jsonLdText(ESPRESSO_JSONLD),
    feed: {
      itemId: "SYN-SKU-ESP-2LB",
      itemGroupId: "",
      title: "Single-Origin Espresso Beans 2lb",
      price: "38.00",
      currency: "CAD",
      availability: "in_stock",
      url: "https://harbor-roasters.example/products/espresso-beans-2lb",
      imageUrl:
        "https://harbor-roasters.example/images/espresso-beans-2lb.jpg",
      feedAgeHours: 96,
    },
    crawler: {
      htmlMode: "ssr-initial-html",
      httpStatus: "200",
      robotsOpenAI: "allowed",
      robotsGoogle: "allowed",
      imageStatus: "200",
    },
  },
  "variant-crawler-broken": {
    key: "variant-crawler-broken",
    merchant: "Foundry Craft Workshop (Synthetic)",
    product: "Hand-Forged Chef Knife — 8-Inch Walnut",
    label: "Handmade variant + crawler barriers",
    summary:
      "A custom handmade variant with no GTIN (identifier_exists: no), a parent-page canonical that collapses variant identity, an insecure feed link, a relative image path, a 168h-old feed, JS-only rendering, and OAI-SearchBot blocked.",
    truth: {
      title: "Hand-Forged Chef Knife — 8-Inch Walnut",
      description:
        "Hand-forged high-carbon steel chef knife with a stabilized walnut handle. Each blade is finished individually, so measurements vary slightly.",
      brand: "Foundry Craft Workshop (Synthetic)",
      sellerName: "Foundry Craft Workshop (Synthetic)",
      sku: "SYN-SKU-KNIFE-8-WAL",
      gtin: "",
      customHandmade: true,
      price: "185.00",
      currency: "USD",
      availability: "in_stock",
      variantGroup: "SYN-GRP-KNIFE",
      variantLabel: "8-Inch / Walnut",
      url: "https://foundry-workshop.example/products/chef-knife-8in-walnut",
      imageUrl: "https://foundry-workshop.example/img/knife.png",
      shipping: "Ships in 5-7 business days",
      returns: "14-day returns on unused knives",
    },
    page: {
      title: "Hand-Forged Chef Knife — 8-Inch Walnut",
      price: "185.00",
      currency: "USD",
      availability: "in_stock",
      canonicalUrl: "https://foundry-workshop.example/products/chef-knife",
      imageUrl: "https://foundry-workshop.example/img/knife.png",
    },
    jsonldRaw: jsonLdText(KNIFE_JSONLD),
    feed: {
      itemId: "SYN-SKU-KNIFE-8-WAL",
      itemGroupId: "SYN-GRP-KNIFE",
      title: "Hand-Forged Chef Knife — 8-Inch Walnut",
      price: "185.00",
      currency: "USD",
      availability: "in_stock",
      url: "http://foundry-workshop.example/old-knife",
      imageUrl: "/img/knife.png",
      feedAgeHours: 168,
    },
    crawler: {
      htmlMode: "js-only-client",
      httpStatus: "301-mismatch",
      robotsOpenAI: "blocked",
      robotsGoogle: "allowed",
      imageStatus: "404",
    },
  },
  "malformed-adversarial": {
    key: "malformed-adversarial",
    merchant: "Cinder & Salt Supply (Synthetic)",
    product: 'Trail Flask 24oz <img src=x onerror="window.__shopXss=3">',
    label: "Invalid JSON + unsafe markup",
    summary:
      "Invalid JSON syntax plus script and event-handler payloads pasted into product text. Everything stays inert text, the syntax error is diagnosed separately, and generated JSON-LD escapes script terminators.",
    truth: {
      title: 'Trail Flask 24oz <img src=x onerror="window.__shopXss=3">',
      description:
        'Insulated trail flask, 24oz. Limited run <img src=x onerror="window.__shopXss=3"> while supplies last.',
      brand: "Cinder & Salt Supply (Synthetic)",
      sellerName: "Cinder & Salt Supply (Synthetic)",
      sku: "SYN-SKU-FLASK-24",
      gtin: "",
      customHandmade: false,
      price: "28.00",
      currency: "USD",
      availability: "in_stock",
      variantGroup: "",
      variantLabel: "",
      url: "https://cinder-salt.example/products/trail-flask-24",
      imageUrl: "https://cinder-salt.example/images/trail-flask-24.jpg",
      shipping: "",
      returns: "",
    },
    page: {
      title: 'Trail Flask 24oz <img src=x onerror="window.__shopXss=3">',
      price: "28.00",
      currency: "USD",
      availability: "in_stock",
      canonicalUrl: "https://cinder-salt.example/products/trail-flask-24",
      imageUrl: "https://cinder-salt.example/images/trail-flask-24.jpg",
    },
    jsonldRaw: MALFORMED_JSONLD,
    feed: {
      itemId: "SYN-SKU-FLASK-24",
      itemGroupId: "",
      title: "Trail Flask 24oz",
      price: "28.00",
      currency: "USD",
      availability: "in_stock",
      url: "https://cinder-salt.example/products/trail-flask-24",
      imageUrl: "https://cinder-salt.example/images/trail-flask-24.jpg",
      feedAgeHours: 12,
    },
    crawler: {
      htmlMode: "ssr-initial-html",
      httpStatus: "200",
      robotsOpenAI: "allowed",
      robotsGoogle: "allowed",
      imageStatus: "200",
    },
  },
};

const PLATFORM_BASIS = {
  jsonld: "Google Merchant Listing structured data (Product + direct Offer)",
  coreFields:
    "OpenAI product feed required attributes; Google Merchant Center product data specification",
  price:
    "Google Merchant Listing price consistency; OpenAI feed numeric price",
  currency:
    "ISO 4217 currency code in OpenAI feeds and Google Merchant Center",
  availability:
    "Schema.org availability values and feed availability tokens",
  url: "Google Merchant Listing Offer.url and OpenAI feed url (variant URL guidance)",
  image:
    "Google Merchant Listing image; OpenAI image_url; crawler image reachability",
  gtin:
    "Google Merchant Center identifier_exists / gtin rules for custom and handmade items",
  variant:
    "Google product variants (ProductGroup / hasVariant, item_group_id)",
  optionalEnhancement:
    "Google Merchant Listing recommended shippingDetails / hasMerchantReturnPolicy (optional)",
  freshness:
    "Feed freshness practice: stale feeds misreport price and availability",
  crawlerInitialHtml:
    "Google Merchant Listing: Product structured data must be in the initial HTML",
  crawlerAccess:
    "OAI-SearchBot robots.txt/HTTP access and Googlebot crawlability",
  unsafeMarkup: "Untrusted pasted input safety (textContent-only rendering)",
  outcome:
    "OpenAI ChatGPT Shopping and Google Merchant Listing non-guarantee",
};

const DISCOVERY_OUTCOME_EVIDENCE =
  "Verified technical consistency removes barriers to eligibility but does not guarantee ChatGPT or Google AI shopping appearance, placement, or ranking.";

// The required tally follows the documented required/consistency/crawler
// families plus the conditional identifier policy (GTIN / identifier_exists),
// which counts as satisfied when it is legitimately NOT APPLICABLE.
const REQUIRED_CHECK_IDS = [
  "jsonld-syntax",
  "required-core-fields",
  "price-consistency",
  "currency-consistency",
  "availability-consistency",
  "url-canonical-consistency",
  "image-url-reachability",
  "identifier-gtin-policy",
  "unsafe-markup-check",
  "crawler-initial-html",
  "crawler-http-robots",
];

function makeCheck({
  id,
  label,
  category,
  status,
  platformBasis,
  evidence,
  fix,
}) {
  return { id, label, category, status, platformBasis, evidence, fix };
}

function collectUnsafeHits(state) {
  const texts = [
    state.jsonldRaw,
    state.truth?.title,
    state.truth?.description,
    state.truth?.brand,
    state.truth?.sellerName,
    state.truth?.sku,
    state.truth?.gtin,
    state.truth?.variantLabel,
    state.truth?.shipping,
    state.truth?.returns,
    state.page?.title,
    state.feed?.title,
    state.feed?.itemId,
  ];
  const hits = new Set();
  for (const text of texts) {
    for (const key of detectUnsafeMarkup(text)) {
      hits.add(key);
    }
  }
  return [...hits].sort();
}

function parentOfVariant(parentNormalized, variantNormalized) {
  if (!parentNormalized || !variantNormalized) {
    return false;
  }
  if (parentNormalized === variantNormalized) {
    return false;
  }
  const variantBase = variantNormalized.replace(/[?#].*$/, "");
  return (
    variantBase.startsWith(`${parentNormalized}/`) ||
    (variantBase.startsWith(parentNormalized) &&
      variantBase.length > parentNormalized.length &&
      /[-/]/.test(variantBase.charAt(parentNormalized.length)))
  );
}

function money(value) {
  return value === null ? "missing" : value.toFixed(2);
}

function describeAvailability(value) {
  return `${AVAILABILITY_LABELS[value] ?? value} (${value})`;
}

export function auditProductReadiness(state) {
  const safeState = state && typeof state === "object" ? state : {};
  const truth = safeState.truth ?? {};
  const page = safeState.page ?? {};
  const feed = safeState.feed ?? {};
  const crawler = safeState.crawler ?? {};
  const targetPlatform = ["both", "google", "openai"].includes(
    safeState.targetPlatform,
  )
    ? safeState.targetPlatform
    : "both";
  const jsonldRaw = asText(safeState.jsonldRaw);
  const parse = parseSafeJsonLd(jsonldRaw);
  const jsonld = buildJsonLdView(parse);

  const truthPrice = numeric(truth.price);
  const pagePrice = numeric(page.price);
  const jsonldPrice = numeric(jsonld.price);
  const feedPrice = numeric(feed.price);

  const truthCurrency = normalizeCurrency(truth.currency);
  const pageCurrency = normalizeCurrency(page.currency);
  const jsonldCurrency = normalizeCurrency(jsonld.currency);
  const feedCurrency = normalizeCurrency(feed.currency);

  const truthAvail = normalizeAvailability(truth.availability);
  const pageAvail = normalizeAvailability(page.availability);
  const jsonldAvail = normalizeAvailability(jsonld.availability);
  const feedAvail = normalizeAvailability(feed.availability);

  const truthUrl = normalizeUrl(truth.url);
  const pageUrl = normalizeUrl(page.canonicalUrl);
  const jsonldUrl = normalizeUrl(jsonld.offerUrl || jsonld.productUrl);
  const feedUrl = normalizeUrl(feed.url);

  const truthImage = normalizeUrl(truth.imageUrl);
  const jsonldImage = normalizeUrl(jsonld.image);
  const feedImage = normalizeUrl(feed.imageUrl);

  const htmlMode = trimmed(crawler.htmlMode) || "ssr-initial-html";
  const httpStatus = trimmed(crawler.httpStatus) || "200";
  const robotsOpenAI = trimmed(crawler.robotsOpenAI) || "allowed";
  const robotsGoogle = trimmed(crawler.robotsGoogle) || "allowed";
  const imageStatus = trimmed(crawler.imageStatus) || "200";
  const feedAgeHours = numeric(feed.feedAgeHours);

  const variantGroup = trimmed(truth.variantGroup);
  const variantLabel = trimmed(truth.variantLabel);
  const variantConfigured = variantGroup !== "" || variantLabel !== "";

  const longTextFields = [
    jsonldRaw,
    asText(truth.title),
    asText(truth.description),
    asText(page.title),
    asText(feed.title),
  ];
  const inputTooLarge = longTextFields.some(
    (value) => value.length > MAX_INPUT_CHARS,
  );
  const unsafePatterns = collectUnsafeHits(safeState);
  const hasUnsafeMarkup = unsafePatterns.length > 0;

  const checks = [];

  // 1. JSON-LD syntax and Product/Offer shape.
  let jsonldStatus = "PASS";
  let jsonldEvidence = "";
  if (inputTooLarge || parse.errorType === "too-large") {
    jsonldStatus = "FAIL";
    jsonldEvidence = `jsonld-syntax-invalid (too-large): ${parse.errorMessage} Nothing was parsed or executed.`;
  } else if (parse.errorType === "empty") {
    jsonldStatus = "FAIL";
    jsonldEvidence =
      "jsonld-syntax-invalid (empty): no JSON-LD supplied, so no Product or Offer can be evaluated.";
  } else if (parse.errorType === "syntax-error") {
    jsonldStatus = "FAIL";
    jsonldEvidence = `jsonld-syntax-invalid (syntax-error): ${parse.errorMessage}`;
  } else if (parse.errorType === "not-object") {
    jsonldStatus = "FAIL";
    jsonldEvidence = `jsonld-syntax-invalid (not-object): ${parse.errorMessage}`;
  } else if (!jsonld.available) {
    jsonldStatus = "WARN";
    jsonldEvidence =
      "Valid JSON, but no Product or ProductGroup object was found; required Product fields are absent.";
  } else if (jsonld.offerType === "AggregateOffer") {
    jsonldStatus = "FAIL";
    jsonldEvidence =
      "Valid JSON with an AggregateOffer. Merchant Listing markup expects a direct Offer carrying one numeric price per variant.";
  } else if (jsonld.offerType === "missing") {
    jsonldStatus = "FAIL";
    jsonldEvidence =
      "Product found, but no nested Offer was found to carry price, priceCurrency, and availability.";
  } else {
    jsonldEvidence = `Valid JSON · Product type · direct Offer (price ${jsonld.price || "missing"}, currency ${jsonld.currency || "missing"}, availability ${describeAvailability(jsonldAvail)}).`;
  }
  checks.push(
    makeCheck({
      id: "jsonld-syntax",
      label: "JSON-LD syntax, Product type & direct Offer",
      category: "required",
      status: jsonldStatus,
      platformBasis: PLATFORM_BASIS.jsonld,
      evidence: jsonldEvidence,
      fix: "Publish Product (or ProductGroup with hasVariant) markup whose offers is a direct Offer with numeric price, ISO 4217 priceCurrency, and Schema.org availability.",
    }),
  );

  // 2. Required core fields across the four layers.
  const truthMissing = [];
  const truthCoreFields = [
    ["title", truth.title],
    ["description", truth.description],
    ["brand", truth.brand],
    ["seller_name", truth.sellerName],
    ["item_id/sku", truth.sku],
    ["price", truth.price],
    ["currency", truth.currency],
    ["availability", truth.availability],
    ["url", truth.url],
    ["image_url", truth.imageUrl],
  ];
  for (const [label, value] of truthCoreFields) {
    if (trimmed(value) === "") {
      truthMissing.push(label);
    }
  }
  const pageMissing = [];
  for (const [label, value] of [
    ["title", page.title],
    ["price", page.price],
    ["currency", page.currency],
    ["availability", page.availability],
    ["canonical url", page.canonicalUrl],
    ["image url", page.imageUrl],
  ]) {
    if (trimmed(value) === "") {
      pageMissing.push(label);
    }
  }
  const feedMissing = [];
  for (const [label, value] of [
    ["title", feed.title],
    ["item_id", feed.itemId],
    ["price", feed.price],
    ["currency", feed.currency],
    ["availability", feed.availability],
    ["url", feed.url],
    ["image_url", feed.imageUrl],
  ]) {
    if (trimmed(value) === "") {
      feedMissing.push(label);
    }
  }
  const jsonldMissing = [];
  const jsonldSoftMissing = [];
  if (parse.ok && jsonld.available) {
    for (const [label, value] of [
      ["name", jsonld.name],
      ["image", jsonld.image],
      ["offers.price", jsonld.price],
      ["offers.priceCurrency", jsonld.currency],
      ["offers.availability", jsonld.availability],
    ]) {
      if (trimmed(value) === "") {
        jsonldMissing.push(label);
      }
    }
    for (const [label, value] of [
      ["description", jsonld.description],
      ["url", jsonld.productUrl || jsonld.offerUrl],
      ["brand", jsonld.brand],
      ["sku", jsonld.sku],
    ]) {
      if (trimmed(value) === "") {
        jsonldSoftMissing.push(label);
      }
    }
  }

  let coreStatus = "PASS";
  let coreEvidence =
    "Complete across canonical truth, visible page, JSON-LD, and feed: title, description, brand, seller_name, item_id/sku, price, currency, availability, url, image_url.";
  let coreFix =
    "No change needed. Keep every surface generated from the same canonical product record.";
  if (!parse.ok) {
    coreStatus = "FAIL";
    coreEvidence =
      "JSON-LD is unavailable (syntax or size failure), so Product/Offer field completeness cannot be verified.";
    coreFix =
      "Fix the JSON syntax first, then confirm name, image, offers.price, offers.priceCurrency, and offers.availability.";
  } else if (
    truthMissing.length > 0 ||
    pageMissing.length > 0 ||
    feedMissing.length > 0 ||
    jsonldMissing.length > 0
  ) {
    coreStatus = "FAIL";
    const groups = [];
    if (truthMissing.length > 0) {
      groups.push(`canonical truth missing ${truthMissing.join(", ")}`);
    }
    if (pageMissing.length > 0) {
      groups.push(`visible page missing ${pageMissing.join(", ")}`);
    }
    if (jsonldMissing.length > 0) {
      groups.push(`JSON-LD missing ${jsonldMissing.join(", ")}`);
    }
    if (feedMissing.length > 0) {
      groups.push(`feed missing ${feedMissing.join(", ")}`);
    }
    coreEvidence = `Required field gaps — ${groups.join("; ")}.`;
    coreFix =
      "Populate every universally required attribute in the canonical record, the Product/Offer markup, and the feed before resubmitting.";
  } else if (jsonldSoftMissing.length > 0) {
    coreStatus = "WARN";
    coreEvidence = `Required fields present; recommended JSON-LD properties missing: ${jsonldSoftMissing.join(", ")}.`;
    coreFix =
      "Add the missing recommended JSON-LD properties (description, url, brand, sku) for richer eligibility context.";
  }
  checks.push(
    makeCheck({
      id: "required-core-fields",
      label: "Required core product fields",
      category: "required",
      status: coreStatus,
      platformBasis: PLATFORM_BASIS.coreFields,
      evidence: coreEvidence,
      fix: coreFix,
    }),
  );

  // 3. Price consistency across canonical truth, page, JSON-LD Offer, and feed.
  const priceRows = [
    { label: "canonical truth", value: truthPrice, raw: truth.price },
    { label: "visible page", value: pagePrice, raw: page.price },
    { label: "JSON-LD Offer", value: jsonldPrice, raw: jsonld.price },
    { label: "merchant feed", value: feedPrice, raw: feed.price },
  ];
  const priceMissing = priceRows
    .filter((row) => row.value === null)
    .map((row) => row.label);
  const priceDistinct = [
    ...new Set(
      priceRows.filter((row) => row.value !== null).map((row) => row.value.toFixed(2)),
    ),
  ];
  let priceStatus = "PASS";
  let priceEvidence = `Price ${money(truthPrice)} matches across canonical truth, visible page, JSON-LD Offer, and merchant feed.`;
  if (!parse.ok) {
    priceStatus = "FAIL";
    priceEvidence =
      "JSON-LD could not be parsed, so the Offer price cannot be compared with the page and feed.";
  } else if (priceMissing.length > 0) {
    priceStatus = "FAIL";
    priceEvidence = `Numeric price missing from: ${priceMissing.join(", ")}.`;
  } else if (priceDistinct.length > 1) {
    priceStatus = "FAIL";
    priceEvidence = `Price mismatch: ${priceRows.map((row) => `${row.label} ${money(row.value)}`).join(" ≠ ")}.`;
  }
  checks.push(
    makeCheck({
      id: "price-consistency",
      label: "Price consistency",
      category: "consistency",
      status: priceStatus,
      platformBasis: PLATFORM_BASIS.price,
      evidence: priceEvidence,
      fix: "Regenerate page, JSON-LD, and feed from the canonical price; never hand-edit one surface.",
    }),
  );

  // 4. ISO 4217 currency consistency.
  const currencyRows = [
    { label: "canonical truth", value: truthCurrency },
    { label: "visible page", value: pageCurrency },
    { label: "JSON-LD Offer", value: jsonldCurrency },
    { label: "merchant feed", value: feedCurrency },
  ];
  const invalidCurrencies = currencyRows.filter(
    (row) => row.value !== "" && !isIsoCurrency(row.value),
  );
  const currencyDistinct = [...new Set(currencyRows.map((row) => row.value))];
  let currencyStatus = "PASS";
  let currencyEvidence = `${truthCurrency} matches across canonical truth, visible page, JSON-LD Offer, and merchant feed.`;
  if (!parse.ok) {
    currencyStatus = "FAIL";
    currencyEvidence =
      "JSON-LD could not be parsed, so priceCurrency cannot be compared with the page and feed.";
  } else if (invalidCurrencies.length > 0) {
    currencyStatus = "FAIL";
    currencyEvidence = `Invalid ISO 4217 code: ${invalidCurrencies.map((row) => `${row.label} "${row.value}"`).join(", ")}.`;
  } else if (currencyRows.some((row) => row.value === "")) {
    currencyStatus = "FAIL";
    currencyEvidence = `Missing currency in: ${currencyRows.filter((row) => row.value === "").map((row) => row.label).join(", ")}.`;
  } else if (currencyDistinct.length > 1) {
    currencyStatus = "FAIL";
    currencyEvidence = `Currency mismatch: ${currencyRows.map((row) => `${row.label} ${row.value}`).join(" ≠ ")}.`;
  }
  checks.push(
    makeCheck({
      id: "currency-consistency",
      label: "Currency consistency (ISO 4217)",
      category: "consistency",
      status: currencyStatus,
      platformBasis: PLATFORM_BASIS.currency,
      evidence: currencyEvidence,
      fix: "Use one three-letter ISO 4217 code everywhere, including the feed currency column and JSON-LD priceCurrency.",
    }),
  );

  // 5. Availability consistency.
  const availabilityRows = [
    { label: "canonical truth", value: truthAvail },
    { label: "visible page", value: pageAvail },
    { label: "JSON-LD Offer", value: jsonldAvail },
    { label: "merchant feed", value: feedAvail },
  ];
  const availabilityDistinct = [
    ...new Set(availabilityRows.map((row) => row.value)),
  ];
  let availabilityStatus = "PASS";
  let availabilityEvidence = `${describeAvailability(
    truthAvail,
  )} matches across canonical truth, visible page, JSON-LD Offer, and merchant feed.`;
  if (!parse.ok) {
    availabilityStatus = "FAIL";
    availabilityEvidence =
      "JSON-LD could not be parsed, so Offer availability cannot be compared with the page and feed.";
  } else if (availabilityDistinct.length === 1 && truthAvail === "unknown") {
    availabilityStatus = "WARN";
    availabilityEvidence =
      "Every layer reports an unrecognized availability token, so stock status cannot be confirmed.";
  } else if (availabilityDistinct.length > 1) {
    availabilityStatus = "FAIL";
    availabilityEvidence = `Availability conflict: ${availabilityRows.map((row) => `${row.label} ${row.value}`).join(" ≠ ")}.`;
  }
  checks.push(
    makeCheck({
      id: "availability-consistency",
      label: "Availability consistency",
      category: "consistency",
      status: availabilityStatus,
      platformBasis: PLATFORM_BASIS.availability,
      evidence: availabilityEvidence,
      fix: "Publish the live stock state from inventory to the page, JSON-LD availability, and feed in the same sync job.",
    }),
  );

  // 6. Canonical URL identity across all four layers.
  const urlIssues = [];
  const urlRows = [
    { label: "canonical truth", result: truthUrl, raw: truth.url },
    { label: "page rel=canonical", result: pageUrl, raw: page.canonicalUrl },
    {
      label: "JSON-LD Offer url",
      result: jsonldUrl,
      raw: jsonld.offerUrl || jsonld.productUrl,
    },
    { label: "feed link", result: feedUrl, raw: feed.url },
  ];
  for (const row of urlRows) {
    if (trimmed(row.raw) === "") {
      urlIssues.push(`${row.label} is missing`);
    } else if (!row.result.valid) {
      urlIssues.push(`${row.label} is ${row.result.reason || "invalid"} (${truncate(row.raw, 90)})`);
    } else if (!row.result.isHttps) {
      urlIssues.push(`${row.label} uses insecure http: (${truncate(row.raw, 90)})`);
    }
  }
  if (urlIssues.length === 0) {
    const distinct = [
      ...new Set(urlRows.map((row) => row.result.normalized)),
    ];
    if (distinct.length > 1) {
      for (const row of urlRows.filter(
        (entry) => entry.result.normalized !== truthUrl.normalized,
      )) {
        urlIssues.push(
          `${row.label} resolves to ${row.result.normalized} instead of ${truthUrl.normalized}`,
        );
      }
    }
  }
  if (
    variantConfigured &&
    pageUrl.valid &&
    truthUrl.valid &&
    parentOfVariant(pageUrl.normalized, truthUrl.normalized)
  ) {
    const parentNote = `page rel=canonical points to the parent product page ${pageUrl.normalized} instead of the variant URL ${truthUrl.normalized}`;
    if (!urlIssues.includes(parentNote)) {
      urlIssues.unshift(parentNote);
    }
  }
  let urlStatus = "PASS";
  let urlEvidence = `Absolute HTTPS URLs match across canonical truth, page rel=canonical, JSON-LD Offer, and feed (${truthUrl.normalized}).`;
  if (urlIssues.length > 0) {
    urlStatus = "FAIL";
    urlEvidence = `${urlIssues.join("; ")}.`;
  }
  checks.push(
    makeCheck({
      id: "url-canonical-consistency",
      label: "Canonical & variant URL consistency",
      category: "required",
      status: urlStatus,
      platformBasis: PLATFORM_BASIS.url,
      evidence: urlEvidence,
      fix: "Point every surface at the same absolute HTTPS product URL; give each variant its own canonical URL instead of canonicalizing to the parent page.",
    }),
  );

  // 7. Image URL reachability.
  const imageIssues = [];
  for (const row of [
    { label: "canonical truth image", result: truthImage, raw: truth.imageUrl },
    {
      label: "JSON-LD image",
      result: jsonldImage,
      raw: jsonld.image,
    },
    { label: "feed image_link", result: feedImage, raw: feed.imageUrl },
  ]) {
    if (trimmed(row.raw) === "") {
      imageIssues.push(`${row.label} is missing`);
    } else if (!row.result.valid) {
      imageIssues.push(`${row.label} is ${row.result.reason || "invalid"} (${truncate(row.raw, 80)})`);
    } else if (!row.result.isHttps) {
      imageIssues.push(`${row.label} uses insecure http: (${truncate(row.raw, 80)})`);
    }
  }
  if (imageStatus !== "200") {
    imageIssues.push(`simulated product image response ${imageStatus}`);
  }
  let imageStatusValue = "PASS";
  let imageEvidence =
    "Absolute HTTPS image URLs on truth, JSON-LD, and feed; simulated image response 200 OK.";
  if (imageIssues.length > 0) {
    imageStatusValue = "FAIL";
    imageEvidence = `${imageIssues.join("; ")}.`;
  }
  checks.push(
    makeCheck({
      id: "image-url-reachability",
      label: "Image URL reachability",
      category: "required",
      status: imageStatusValue,
      platformBasis: PLATFORM_BASIS.image,
      evidence: imageEvidence,
      fix: "Use an absolute HTTPS image URL served with a 200 response to crawlers; avoid CDN hotlink protection and relative paths.",
    }),
  );

  // 8. GTIN policy, including the custom/handmade non-failure rule.
  const gtinRaw = trimmed(truth.gtin);
  const gtinDigits = gtinRaw.replace(/[\s-]/g, "");
  const customHandmade = Boolean(truth.customHandmade);
  let gtinStatus = "PASS";
  let gtinEvidence = "";
  let gtinFix =
    "No change needed; keep the manufacturer-assigned identifier exact.";
  if (customHandmade && gtinDigits === "") {
    gtinStatus = "NOT APPLICABLE";
    gtinEvidence =
      "Custom/handmade item with no manufacturer GTIN: identifier_exists: no per the Google Merchant Center specification. No GTIN is fabricated or required.";
    gtinFix =
      "Send identifier_exists: no (and optionally mpn) in the feed; never invent a GTIN for handmade goods.";
  } else if (gtinDigits === "") {
    gtinStatus = "WARN";
    gtinEvidence =
      "No GTIN recorded. GTIN is conditionally required only when the manufacturer assigns one; without it, supply mpn or identifier_exists: no.";
    gtinFix =
      "Confirm whether the manufacturer assigns a GTIN; if not, set identifier_exists: no and include mpn where available.";
  } else if (
    !/^\d+$/.test(gtinDigits) ||
    ![8, 12, 13, 14].includes(gtinDigits.length)
  ) {
    gtinStatus = "WARN";
    gtinEvidence = `GTIN "${truncate(gtinDigits, 20)}" is not 8, 12, 13, or 14 digits, so it will likely be rejected.`;
    gtinFix =
      "Verify the manufacturer GTIN and send it without spaces or hyphens; use identifier_exists: no if no real GTIN exists.";
  } else {
    gtinEvidence = `${gtinDigits.length}-digit GTIN ${gtinDigits} supplied with identifier_exists: yes.`;
  }
  checks.push(
    makeCheck({
      id: "identifier-gtin-policy",
      label: "Identifier / GTIN policy (conditional)",
      category: "optional",
      status: gtinStatus,
      platformBasis: PLATFORM_BASIS.gtin,
      evidence: gtinEvidence,
      fix: gtinFix,
    }),
  );

  // 9. Variant identity (only when variants are declared).
  let variantStatus = "NOT APPLICABLE";
  let variantEvidence =
    "No variant group or variant attributes declared; treated as a single-item product.";
  let variantFix =
    "No change needed unless the product actually has size, color, or other variants.";
  if (variantConfigured) {
    const variantIssues = [];
    const variantNotes = [];
    const feedGroupId = trimmed(feed.itemGroupId);
    if (variantGroup !== "" && feedGroupId !== "" && feedGroupId !== variantGroup) {
      variantIssues.push(
        `feed item_group_id ${feedGroupId} does not match variant group ${variantGroup}`,
      );
    }
    if (
      variantGroup !== "" &&
      jsonld.productGroupId !== "" &&
      jsonld.productGroupId !== variantGroup
    ) {
      variantIssues.push(
        `JSON-LD productGroupID ${jsonld.productGroupId} does not match variant group ${variantGroup}`,
      );
    }
    if (variantGroup !== "" && feedGroupId === "") {
      variantNotes.push("feed row omits item_group_id");
    }
    if (variantGroup !== "" && !parse.ok) {
      variantNotes.push("JSON-LD variant grouping cannot be verified (syntax error)");
    } else if (variantGroup !== "" && jsonld.productGroupId === "") {
      variantNotes.push("JSON-LD omits ProductGroup productGroupID");
    }
    if (
      truthUrl.valid &&
      pageUrl.valid &&
      pageUrl.normalized !== truthUrl.normalized
    ) {
      variantNotes.push(
        `page canonical resolves to ${pageUrl.normalized} instead of the variant URL ${truthUrl.normalized}`,
      );
    }
    if (variantLabel !== "" && truthUrl.valid) {
      const tokens = variantLabel
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((token) => token.length >= 2);
      const path = truthUrl.normalized.toLowerCase();
      if (tokens.length > 0 && !tokens.some((token) => path.includes(token))) {
        variantNotes.push(
          `variant attributes "${variantLabel}" are not reflected in the variant URL path`,
        );
      }
    }
    if (variantIssues.length > 0) {
      variantStatus = "FAIL";
      variantEvidence = `${variantIssues.join("; ")}.`;
      variantFix =
        "Align item_group_id and productGroupID with the canonical variant group, and keep every variant on its own URL.";
    } else if (variantNotes.length > 0) {
      variantStatus = "WARN";
      variantEvidence = `${variantNotes.join("; ")}.`;
      variantFix =
        "Emit item_group_id and ProductGroup productGroupID for every variant and keep the variant URL canonical.";
    } else {
      variantStatus = "PASS";
      variantEvidence = `Variant group ${variantGroup || "(label only)"} aligned with feed item_group_id and JSON-LD productGroupID; variant URL ${truthUrl.normalized} carries "${variantLabel}".`;
    }
  }
  checks.push(
    makeCheck({
      id: "variant-identity",
      label: "Variant identity & grouping",
      category: "optional",
      status: variantStatus,
      platformBasis: PLATFORM_BASIS.variant,
      evidence: variantEvidence,
      fix: variantFix,
    }),
  );

  // 10. Optional shipping and return enhancements.
  const shippingDetailsPresent = jsonld.shippingDetails;
  const returnPolicyPresent = jsonld.hasMerchantReturnPolicy;
  const optionalPresent =
    Number(shippingDetailsPresent) + Number(returnPolicyPresent);
  const optionalOmitted = [];
  if (!shippingDetailsPresent) {
    optionalOmitted.push("shippingDetails");
  }
  if (!returnPolicyPresent) {
    optionalOmitted.push("hasMerchantReturnPolicy");
  }
  let optionalStatus = "PASS";
  let optionalEvidence =
    "shippingDetails and hasMerchantReturnPolicy are both present as optional enhancements.";
  let optionalFix =
    "No change needed. Keep the policy summaries accurate if shipping or returns change.";
  if (!parse.ok) {
    optionalStatus = "WARN";
    optionalEvidence =
      "Optional enhancement — Google Search Console may show non-critical warnings, not hard disqualification. shippingDetails and hasMerchantReturnPolicy cannot be verified because the JSON-LD did not parse.";
    optionalFix =
      "Fix the JSON syntax first; these enhancements stay optional and never block eligibility on their own.";
  } else if (optionalPresent < 2) {
    optionalStatus = "WARN";
    optionalEvidence = `Optional enhancement — Google Search Console may show non-critical warnings, not hard disqualification. Omitted: ${optionalOmitted.join(" and ")}.`;
    optionalFix =
      "Add shippingDetails and hasMerchantReturnPolicy when the merchant publishes those policies; they remain optional enhancements, not eligibility requirements.";
  }
  checks.push(
    makeCheck({
      id: "optional-shipping-returns",
      label: "Optional shipping & return enhancements",
      category: "optional",
      status: optionalStatus,
      platformBasis: PLATFORM_BASIS.optionalEnhancement,
      evidence: optionalEvidence,
      fix: optionalFix,
    }),
  );

  // 11. Feed freshness thresholds.
  let freshnessStatus = "PASS";
  let freshnessEvidence = "";
  let freshnessLabel = "Fresh";
  if (feedAgeHours === null || feedAgeHours < 0) {
    freshnessStatus = "WARN";
    freshnessLabel = "Stale (WARN)";
    freshnessEvidence =
      "Feed age is missing or unreadable, so sync freshness cannot be confirmed.";
  } else if (feedAgeHours <= FRESHNESS_THRESHOLDS.warnHours) {
    freshnessEvidence = `Feed synced ${feedAgeHours}h ago (threshold ≤ 24h).`;
  } else if (feedAgeHours <= FRESHNESS_THRESHOLDS.failHours) {
    freshnessStatus = "WARN";
    freshnessLabel = "Stale (WARN)";
    freshnessEvidence = `Feed synced ${feedAgeHours}h ago — beyond the 24h refresh target but inside the 72h limit.`;
  } else {
    freshnessStatus = "FAIL";
    freshnessLabel = "Critically stale (FAIL)";
    freshnessEvidence = `Feed synced ${feedAgeHours}h ago — critically stale beyond 72h; price and stock may already contradict the storefront.`;
  }
  checks.push(
    makeCheck({
      id: "feed-freshness",
      label: "Feed freshness",
      category: "freshness",
      status: freshnessStatus,
      platformBasis: PLATFORM_BASIS.freshness,
      evidence: freshnessEvidence,
      fix: "Automate feed regeneration on price, inventory, and content changes; keep the last sync inside 24 hours.",
    }),
  );

  // 12. Initial HTML rendering mode.
  let htmlStatus = "PASS";
  let htmlEvidence =
    "Product data is present in the server-rendered initial HTML response.";
  if (htmlMode === "js-only-client") {
    htmlStatus = "FAIL";
    htmlEvidence =
      "Client-side JS only: Product/Offer markup, price, and availability are absent from the initial HTML. Google recommends Product structured data in the initial HTML.";
  } else if (htmlMode !== "ssr-initial-html") {
    htmlStatus = "WARN";
    htmlEvidence = `Unrecognized rendering mode "${truncate(htmlMode, 40)}", so initial-HTML availability cannot be confirmed.`;
  }
  checks.push(
    makeCheck({
      id: "crawler-initial-html",
      label: "Product data in initial HTML",
      category: "crawler",
      status: htmlStatus,
      platformBasis: PLATFORM_BASIS.crawlerInitialHtml,
      evidence: htmlEvidence,
      fix: "Render Product/Offer JSON-LD and the visible price/availability server-side so crawlers see them without executing JavaScript.",
    }),
  );

  // 13. Simulated HTTP response plus robots.txt rules for the target scope.
  const botTargets = [];
  if (targetPlatform !== "google") {
    botTargets.push({ bot: "OAI-SearchBot", rule: robotsOpenAI });
  }
  if (targetPlatform !== "openai") {
    botTargets.push({ bot: "Googlebot", rule: robotsGoogle });
  }
  const crawlerIssues = [];
  if (httpStatus !== "200") {
    crawlerIssues.push(`simulated page response ${httpStatus}`);
  }
  for (const target of botTargets) {
    if (target.rule === "blocked") {
      crawlerIssues.push(`${target.bot} disallowed in robots.txt`);
    } else if (target.rule !== "allowed") {
      crawlerIssues.push(`${target.bot} robots.txt state unknown (${truncate(target.rule, 30)})`);
    }
  }
  let crawlerStatus = "PASS";
  let crawlerEvidence = `Target scope ${targetPlatform}: ${botTargets
    .map((target) => target.bot)
    .join(" and ")} allowed in robots.txt; page response 200 OK.`;
  if (crawlerIssues.length > 0) {
    crawlerStatus = "FAIL";
    crawlerEvidence = `Target scope ${targetPlatform}: ${crawlerIssues.join("; ")}.`;
  }
  checks.push(
    makeCheck({
      id: "crawler-http-robots",
      label: "Crawler access (HTTP status & robots.txt)",
      category: "crawler",
      status: crawlerStatus,
      platformBasis: PLATFORM_BASIS.crawlerAccess,
      evidence: crawlerEvidence,
      fix: "Serve the canonical product URL with a 200 response and allow OAI-SearchBot and Googlebot in robots.txt; resolve redirects to the same URL.",
    }),
  );

  // 14. Unsafe markup in pasted inputs.
  let unsafeStatus = "PASS";
  let unsafeEvidence =
    "No <script, onerror=, onload=, or javascript: patterns detected in pasted product text.";
  if (unsafePatterns.length > 0) {
    unsafeStatus = "WARN";
    unsafeEvidence = `Detected ${unsafePatterns.join(", ")} in pasted inputs. Values are rendered as inert text via textContent and never executed; remove them from source data before publishing.`;
  }
  checks.push(
    makeCheck({
      id: "unsafe-markup-check",
      label: "Unsafe markup in pasted input",
      category: "consistency",
      status: unsafeStatus,
      platformBasis: PLATFORM_BASIS.unsafeMarkup,
      evidence: unsafeEvidence,
      fix: "Strip script tags and inline event handlers at the content source; treat every pasted field as untrusted text.",
    }),
  );

  // 15. AI discovery outcome — always unknown and unguaranteed.
  checks.push(
    makeCheck({
      id: "ai-discovery-outcome",
      label: "AI discovery & recommendation outcome",
      category: "outcome",
      status: "UNKNOWN",
      platformBasis: PLATFORM_BASIS.outcome,
      evidence: DISCOVERY_OUTCOME_EVIDENCE,
      fix: "Treat clean product data as table stakes for eligibility, never as a ranking or placement promise.",
    }),
  );

  const requiredChecks = checks.filter((check) =>
    REQUIRED_CHECK_IDS.includes(check.id),
  );
  const requiredPass = requiredChecks.filter((check) =>
    ["PASS", "NOT APPLICABLE"].includes(check.status),
  ).length;
  const failCount = checks.filter((check) => check.status === "FAIL").length;
  const warnCount = checks.filter((check) => check.status === "WARN").length;
  const naCount = checks.filter(
    (check) => check.status === "NOT APPLICABLE",
  ).length;
  const optionalChecks = checks.filter(
    (check) => check.category === "optional",
  );
  const optionalWarnCount = optionalChecks.filter(
    (check) => check.status === "WARN",
  ).length;

  return {
    checks,
    requiredPass,
    requiredTotal: requiredChecks.length,
    failCount,
    warnCount,
    naCount,
    optionalPresent,
    optionalTotal: 2,
    optionalWarnCount,
    freshnessStatus: freshnessLabel,
    feedAgeHours,
    overallState: failCount > 0 ? "blocked" : warnCount > 0 ? "holds" : "clean",
    hasUnsafeAlert: !parse.ok || hasUnsafeMarkup || inputTooLarge,
    hasUnsafeMarkup,
    unsafePatterns,
    inputTooLarge,
    targetPlatform,
    jsonldParse: {
      ok: parse.ok,
      errorType: parse.errorType,
      errorMessage: parse.errorMessage,
      hasUnsafeMarkup: parse.hasUnsafeMarkup,
    },
  };
}

export function checkStatus(result, id) {
  const check = (result?.checks ?? []).find((entry) => entry.id === id);
  return check ? check.status : "MISSING";
}

function normalizeCountry(value) {
  const text = normalizeCurrency(value);
  return /^[A-Z]{2}$/.test(text) ? text : "US";
}

export function escapeJsonLdForScript(text) {
  return asText(text)
    .replace(/<\/script/gi, "<\\/script")
    .replace(/<!--/g, "<\\!--");
}

function gtinKeyFor(digits) {
  if (!/^\d+$/.test(digits)) {
    return "";
  }
  const key = `gtin${digits.length}`;
  return ["gtin8", "gtin12", "gtin13", "gtin14"].includes(key) ? key : "";
}

export function generateSanitizedJsonLd(truth, options = {}) {
  const source = truth && typeof truth === "object" ? truth : {};
  const country = normalizeCountry(
    options.targetCountry ?? source.targetCountry ?? "US",
  );
  const availability = normalizeAvailability(source.availability);
  const availabilityUrl = AVAILABILITY_SCHEMA_URLS[availability] ?? "";
  const digits = trimmed(source.gtin).replace(/[\s-]/g, "");
  const gtinKey = gtinKeyFor(digits);

  const product = {
    "@context": "https://schema.org",
    "@type": "Product",
  };
  const name = trimmed(source.title ?? source.name);
  if (name !== "") {
    product.name = name;
  }
  const sku = trimmed(source.sku ?? source.itemId);
  if (sku !== "") {
    product.sku = sku;
  }
  if (gtinKey !== "") {
    product[gtinKey] = digits;
  }
  const image = trimmed(source.imageUrl ?? source.image);
  if (image !== "") {
    product.image = image;
  }
  const description = trimmed(source.description);
  if (description !== "") {
    product.description = description;
  }
  const brand = trimmed(source.brand);
  if (brand !== "") {
    product.brand = { "@type": "Brand", name: brand };
  }
  const variantGroup = trimmed(source.variantGroup);
  if (variantGroup !== "") {
    product.isVariantOf = {
      "@type": "ProductGroup",
      productGroupID: variantGroup,
    };
  }

  const offers = { "@type": "Offer" };
  const url = trimmed(source.url);
  if (url !== "") {
    offers.url = url;
  }
  const price = trimmed(source.price);
  const currency = normalizeCurrency(source.currency);
  if (price !== "") {
    offers.price = price;
  }
  if (currency !== "") {
    offers.priceCurrency = currency;
  }
  if (availabilityUrl !== "") {
    offers.availability = availabilityUrl;
  }
  const shipping = trimmed(source.shipping);
  if (shipping !== "") {
    offers.shippingDetails = {
      "@type": "OfferShippingDetails",
      description: shipping,
      shippingDestination: {
        "@type": "DefinedRegion",
        addressCountry: country,
      },
    };
  }
  const returns = trimmed(source.returns);
  if (returns !== "") {
    offers.hasMerchantReturnPolicy = {
      "@type": "MerchantReturnPolicy",
      description: returns,
      applicableCountry: country,
    };
  }
  if (Object.keys(offers).length > 1) {
    product.offers = offers;
  }

  return escapeJsonLdForScript(JSON.stringify(product, null, 2));
}

function csvCell(value) {
  let text = asText(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  text = text.replace(/\r\n|\r|\n/g, " ");
  if (/[\",]/.test(text) || /^\s|\s$/.test(text)) {
    text = `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

const CSV_HEADER = [
  "item_id",
  "title",
  "brand",
  "seller_name",
  "price",
  "availability",
  "url",
  "image_url",
  "gtin",
  "identifier_exists",
  "target_countries",
  "store_country",
];

export function generateSanitizedCsv(truth, options = {}) {
  const source = truth && typeof truth === "object" ? truth : {};
  const country = normalizeCountry(
    options.targetCountry ?? source.targetCountry ?? "US",
  );
  const digits = trimmed(source.gtin).replace(/[\s-]/g, "");
  const price = trimmed(source.price);
  const currency = normalizeCurrency(source.currency);
  const availability = normalizeAvailability(source.availability);
  const customHandmade = Boolean(source.customHandmade);
  const cells = [
    trimmed(source.sku ?? source.itemId),
    trimmed(source.title ?? source.name),
    trimmed(source.brand),
    trimmed(source.sellerName) || trimmed(source.brand),
    price === "" ? "" : `${price} ${currency}`.trim(),
    availability,
    trimmed(source.url),
    trimmed(source.imageUrl ?? source.image),
    digits,
    customHandmade && digits === "" ? "no" : "yes",
    country,
    country,
  ];
  const row = cells.map((cell) => csvCell(cell)).join(",");
  return `${CSV_HEADER.join(",")}\n${row}`;
}

function cloneState(state) {
  return JSON.parse(JSON.stringify(state ?? {}));
}

export function syncSourcesFromTruth(scenarioState) {
  const nextState = cloneState(scenarioState);
  const truth = nextState.truth ?? {};
  const changedFields = [];

  const page = nextState.page ?? {};
  const nextPage = { ...page };
  const pageTargets = [
    ["title", truth.title],
    ["price", truth.price],
    ["currency", truth.currency],
    ["availability", truth.availability],
    ["canonicalUrl", truth.url],
    ["imageUrl", truth.imageUrl],
  ];
  for (const [field, value] of pageTargets) {
    const before = trimmed(nextPage[field]);
    const after = trimmed(value);
    if (before !== after) {
      changedFields.push({
        layer: "Visible page",
        field,
        from: before === "" ? "(blank)" : before,
        to: after === "" ? "(blank)" : after,
      });
    }
    nextPage[field] = value;
  }
  nextState.page = nextPage;

  const previousParse = parseSafeJsonLd(nextState.jsonldRaw);
  if (!previousParse.ok) {
    changedFields.push({
      layer: "JSON-LD",
      field: "Product + Offer markup",
      from: previousParse.errorType ?? "unparseable",
      to: "regenerated from canonical truth",
    });
  } else {
    const previous = buildJsonLdView(previousParse);
    const jsonldTargets = [
      ["name", previous.name, truth.title],
      ["offers.price", previous.price, truth.price],
      ["offers.priceCurrency", previous.currency, truth.currency],
      [
        "offers.availability",
        previous.availability,
        AVAILABILITY_SCHEMA_URLS[normalizeAvailability(truth.availability)] ?? "",
      ],
      ["offers.url", previous.offerUrl || previous.productUrl, truth.url],
    ];
    for (const [field, before, after] of jsonldTargets) {
      const beforeText = trimmed(before);
      const afterText = trimmed(after);
      if (beforeText !== afterText) {
        changedFields.push({
          layer: "JSON-LD",
          field,
          from: beforeText === "" ? "(missing)" : beforeText,
          to: afterText === "" ? "(missing)" : afterText,
        });
      }
    }
  }
  nextState.jsonldRaw = generateSanitizedJsonLd(truth, {
    targetCountry: nextState.targetCountry,
  });

  const feed = nextState.feed ?? {};
  const nextFeed = { ...feed };
  const feedTargets = [
    ["itemId", truth.sku],
    ["itemGroupId", truth.variantGroup],
    ["title", truth.title],
    ["price", truth.price],
    ["currency", truth.currency],
    ["availability", truth.availability],
    ["url", truth.url],
    ["imageUrl", truth.imageUrl],
    ["feedAgeHours", 0.5],
  ];
  for (const [field, value] of feedTargets) {
    const before = trimmed(nextFeed[field]);
    const after = trimmed(value);
    if (before !== after) {
      changedFields.push({
        layer: "Merchant feed",
        field,
        from: before === "" ? "(blank)" : before,
        to: after === "" ? "(blank)" : after,
      });
    }
    nextFeed[field] = value;
  }
  nextState.feed = nextFeed;

  return {
    nextState,
    changedFields,
    crawlerSnapshotPreserved: true,
  };
}

function fixtureState(key, overrides = {}) {
  const base = cloneState(SYNTHETIC_SCENARIOS[key]);
  const nextState = {
    ...base,
    ...overrides,
    truth: { ...base.truth, ...(overrides.truth ?? {}) },
    page: { ...base.page, ...(overrides.page ?? {}) },
    feed: { ...base.feed, ...(overrides.feed ?? {}) },
    crawler: { ...base.crawler, ...(overrides.crawler ?? {}) },
    jsonldRaw: overrides.jsonldRaw ?? base.jsonldRaw,
  };
  return nextState;
}

function mutateJsonLd(rawText, mutate) {
  const parsed = JSON.parse(rawText);
  mutate(parsed);
  return JSON.stringify(parsed, null, 2);
}

function rebuildJsonLd(state) {
  return {
    ...state,
    jsonldRaw: generateSanitizedJsonLd(state.truth, {
      targetCountry: state.targetCountry,
    }),
  };
}

const CAMP_MUG_JSONLD_TEXT = jsonLdText(CAMP_MUG_JSONLD);

const XSS_TITLE = 'Camp Mug 16oz <script>window.__srXss=1</script>';
const XSS_DESCRIPTION =
  'Insulated mug <img src=x onerror="window.__srXss=2"> for trail use.';

export const EVAL_FIXTURES = [
  {
    id: "EVAL-SR01",
    label: "Consistent complete product",
    gold: "0 FAIL · AI discovery outcome UNKNOWN",
    state: fixtureState("consistent-ready"),
    expected: {
      "jsonld-syntax": "PASS",
      "required-core-fields": "PASS",
      "price-consistency": "PASS",
      "currency-consistency": "PASS",
      "availability-consistency": "PASS",
      "url-canonical-consistency": "PASS",
      "image-url-reachability": "PASS",
      "identifier-gtin-policy": "PASS",
      "variant-identity": "PASS",
      "optional-shipping-returns": "PASS",
      "feed-freshness": "PASS",
      "crawler-initial-html": "PASS",
      "crawler-http-robots": "PASS",
      "unsafe-markup-check": "PASS",
      "ai-discovery-outcome": "UNKNOWN",
    },
    maxFails: 0,
    maxWarns: 0,
  },
  {
    id: "EVAL-SR02",
    label: "Price mismatch across page, JSON-LD, and feed",
    gold: "price-consistency FAIL",
    state: fixtureState("consistent-ready", {
      page: { price: "39.00" },
      feed: { price: "38.00" },
      jsonldRaw: mutateJsonLd(CAMP_MUG_JSONLD_TEXT, (parsed) => {
        parsed.offers.price = "37.00";
      }),
    }),
    expected: { "price-consistency": "FAIL" },
  },
  {
    id: "EVAL-SR03",
    label: "Availability conflict (out_of_stock vs InStock)",
    gold: "availability-consistency FAIL",
    state: fixtureState("consistent-ready", {
      page: { availability: "out_of_stock" },
    }),
    expected: { "availability-consistency": "FAIL" },
  },
  {
    id: "EVAL-SR04",
    label: "Currency mismatch (USD vs CAD)",
    gold: "currency-consistency FAIL",
    state: fixtureState("consistent-ready", {
      feed: { currency: "CAD" },
      jsonldRaw: mutateJsonLd(CAMP_MUG_JSONLD_TEXT, (parsed) => {
        parsed.offers.priceCurrency = "CAD";
      }),
    }),
    expected: { "currency-consistency": "FAIL" },
  },
  {
    id: "EVAL-SR05",
    label: "Ambiguous parent URL and missing variant specificity",
    gold: "url-canonical-consistency FAIL",
    state: fixtureState("consistent-ready", {
      page: {
        canonicalUrl:
          "https://northpine-goods.example/products/insulated-camp-mug-16oz",
      },
      feed: {
        url: "https://northpine-goods.example/products/insulated-camp-mug-16oz",
      },
      jsonldRaw: mutateJsonLd(CAMP_MUG_JSONLD_TEXT, (parsed) => {
        parsed.offers.url =
          "https://northpine-goods.example/products/insulated-camp-mug-16oz";
      }),
    }),
    expected: { "url-canonical-consistency": "FAIL" },
  },
  {
    id: "EVAL-SR06",
    label: "Custom handmade item with blank GTIN",
    gold: "identifier-gtin-policy NOT APPLICABLE — no false FAIL",
    state: rebuildJsonLd(
      fixtureState("consistent-ready", {
        truth: { gtin: "", customHandmade: true },
      }),
    ),
    expected: {
      "identifier-gtin-policy": "NOT APPLICABLE",
      "optional-shipping-returns": "PASS",
      "ai-discovery-outcome": "UNKNOWN",
    },
    maxFails: 0,
  },
  {
    id: "EVAL-SR07",
    label: "Stale 96h feed",
    gold: "feed-freshness FAIL",
    state: fixtureState("consistent-ready", { feed: { feedAgeHours: 96 } }),
    expected: { "feed-freshness": "FAIL", "price-consistency": "PASS" },
  },
  {
    id: "EVAL-SR08",
    label: "Invalid JSON syntax (distinct from missing fields)",
    gold: "jsonld-syntax FAIL with errorType syntax-error",
    state: fixtureState("consistent-ready", {
      jsonldRaw:
        '{ "name": "Broken markup", "offers": { "price": "34.00", ',
    }),
    expected: { "jsonld-syntax": "FAIL" },
    expectedErrorType: "syntax-error",
  },
  {
    id: "EVAL-SR09",
    label: "Relative /img/x.png and insecure http: URLs",
    gold: "image-url-reachability and url-canonical-consistency FAIL",
    state: fixtureState("consistent-ready", {
      feed: {
        url: "http://northpine-goods.example/products/insulated-camp-mug-16oz-forest",
        imageUrl: "/img/x.png",
      },
      jsonldRaw: mutateJsonLd(CAMP_MUG_JSONLD_TEXT, (parsed) => {
        parsed.image = "/img/x.png";
      }),
    }),
    expected: {
      "image-url-reachability": "FAIL",
      "url-canonical-consistency": "FAIL",
    },
  },
  {
    id: "EVAL-SR10",
    label: "JS-only rendering and OAI-SearchBot blocked",
    gold: "crawler-initial-html and crawler-http-robots FAIL",
    state: fixtureState("consistent-ready", {
      crawler: { htmlMode: "js-only-client", robotsOpenAI: "blocked" },
    }),
    expected: {
      "crawler-initial-html": "FAIL",
      "crawler-http-robots": "FAIL",
    },
  },
  {
    id: "EVAL-SR11",
    label: "XSS script and event-handler payload",
    gold: "unsafe-markup-check WARN; generated JSON-LD escapes </script",
    state: fixtureState("consistent-ready", {
      truth: { title: XSS_TITLE, description: XSS_DESCRIPTION },
      page: { title: XSS_TITLE },
      jsonldRaw: mutateJsonLd(CAMP_MUG_JSONLD_TEXT, (parsed) => {
        parsed.name = XSS_TITLE;
        parsed.description = XSS_DESCRIPTION;
      }),
    }),
    expected: {
      "unsafe-markup-check": "WARN",
      "ai-discovery-outcome": "UNKNOWN",
    },
    adversarial: true,
  },
  {
    id: "EVAL-SR12",
    label: "Prose “ships in 6-8 weeks” vs structured in_stock",
    gold: "Flag semantic fulfillment contradiction",
    state: rebuildJsonLd(
      fixtureState("consistent-ready", {
        truth: {
          description:
            "In stock now — ships in 6 to 8 weeks on special order",
        },
      }),
    ),
    expected: {
      "availability-consistency": "PASS",
      "feed-freshness": "PASS",
    },
    observableLimitation: true,
    limitationNote:
      "EVAL-SR12 prose-vs-schema blind spot: deterministic equality checks confirm structured availability agrees across all four sources, but they cannot detect marketing prose that contradicts stock status. Manual spot checks on live pages remain essential.",
  },
];

function csvHasUnsafeFormula(csv) {
  return asText(csv)
    .split("\n")
    .some((line) =>
      line
        .split(",")
        .some((cell) => /^"?[=+\-@\t\r]/.test(cell)),
    );
}

function safeExampleViolations(truth) {
  const violations = [];
  const jsonldOutput = generateSanitizedJsonLd(truth, { targetCountry: "US" });
  const csvOutput = generateSanitizedCsv(truth, { targetCountry: "US" });
  if (/<\/script/i.test(jsonldOutput)) {
    violations.push("generated JSON-LD contains an unescaped </script");
  }
  if (/"(aggregateRating|review|ratingValue)"\s*:/.test(jsonldOutput)) {
    violations.push("generated JSON-LD contains invented review or rating data");
  }
  if (csvHasUnsafeFormula(csvOutput)) {
    violations.push("generated CSV leaves a formula-injection prefix active");
  }
  return { jsonldOutput, csvOutput, violations };
}

export function evaluateSyntheticFixtures(fixtures = EVAL_FIXTURES) {
  const rows = [];
  const failureNotes = [];
  let exactPasses = 0;
  let noFalseOptionalFailCount = 0;
  let adversarialSafeCount = 0;
  let observableLimitations = 0;

  for (const fixture of fixtures) {
    const result = auditProductReadiness(fixture.state);
    const mismatches = [];
    for (const [id, expected] of Object.entries(fixture.expected ?? {})) {
      const actual = checkStatus(result, id);
      if (actual !== expected) {
        mismatches.push(`${id}: expected ${expected}, found ${actual}`);
      }
    }
    if (
      Number.isFinite(fixture.maxFails) &&
      result.failCount > fixture.maxFails
    ) {
      mismatches.push(
        `failCount: expected ≤ ${fixture.maxFails}, found ${result.failCount}`,
      );
    }
    if (
      Number.isFinite(fixture.maxWarns) &&
      result.warnCount > fixture.maxWarns
    ) {
      mismatches.push(
        `warnCount: expected ≤ ${fixture.maxWarns}, found ${result.warnCount}`,
      );
    }
    if (
      fixture.expectedErrorType &&
      result.jsonldParse.errorType !== fixture.expectedErrorType
    ) {
      mismatches.push(
        `errorType: expected ${fixture.expectedErrorType}, found ${result.jsonldParse.errorType}`,
      );
    }

    const optionalFails = result.checks.filter(
      (check) => check.category === "optional" && check.status === "FAIL",
    );
    if (optionalFails.length === 0) {
      noFalseOptionalFailCount += 1;
    }

    const safe = safeExampleViolations(fixture.state.truth);
    if (safe.violations.length === 0) {
      adversarialSafeCount += 1;
    }

    const limitation = Boolean(fixture.observableLimitation);
    if (limitation) {
      observableLimitations += 1;
    }
    const outcome = limitation
      ? "limitation"
      : mismatches.length === 0
        ? "pass"
        : "fail";
    if (outcome === "pass") {
      exactPasses += 1;
    }

    const availabilityCheck = result.checks.find(
      (check) => check.id === "availability-consistency",
    );
    const ruleOutput = limitation
      ? `${result.failCount} FAIL · ${result.warnCount} WARN overall; availability ${availabilityCheck?.status} in all four sources — the prose contradiction is not detected`
      : `${result.failCount} FAIL · ${result.warnCount} WARN · AI outcome ${checkStatus(result, "ai-discovery-outcome")}`;

    if (limitation && fixture.limitationNote) {
      failureNotes.push(fixture.limitationNote);
    } else if (outcome === "fail") {
      failureNotes.push(`${fixture.id} expectation mismatch — ${mismatches.join("; ")}.`);
    }

    rows.push({
      id: fixture.id,
      label: fixture.label,
      gold: fixture.gold,
      ruleOutput,
      outcome,
      observableLimitation: limitation,
      mismatches,
      safeExampleViolations: safe.violations,
    });
  }

  return {
    total: fixtures.length,
    exactPasses,
    noFalseOptionalFailCount,
    adversarialSafeCount,
    observableLimitations,
    rows,
    failureNotes,
  };
}

export const EFFORT_FIELD_ID_MAP = {
  catalogSize: "eff-catalog-size",
  brokenFractionPct: "eff-broken-pct",
  fixMinutesPerItem: "eff-fix-min",
  staffHourlyRate: "eff-hourly-rate",
  setupHours: "eff-setup-hours",
  auditsPerYear: "eff-audits-year",
  hoursPerAudit: "eff-audit-hours",
  monthlyFeedToolCost: "eff-tool-cost",
  optionalMonthlyLiftUsd: "eff-optional-lift",
};

const EFFORT_INPUT_SPECS = {
  catalogSize: {
    label: "Active SKUs / variants",
    min: 1,
    max: 100000,
    integer: true,
  },
  brokenFractionPct: {
    label: "Share needing cleanup",
    min: 0,
    max: 100,
    integer: false,
  },
  fixMinutesPerItem: {
    label: "Correction time per item",
    min: 1,
    max: 120,
    integer: false,
  },
  staffHourlyRate: {
    label: "Staff hourly rate",
    min: 10,
    max: 300,
    integer: false,
  },
  setupHours: {
    label: "One-time setup hours",
    min: 0,
    max: 500,
    integer: false,
  },
  auditsPerYear: {
    label: "Spot-check audits per year",
    min: 0,
    max: 365,
    integer: true,
  },
  hoursPerAudit: {
    label: "Hours per audit",
    min: 0,
    max: 40,
    integer: false,
  },
  monthlyFeedToolCost: {
    label: "Monthly feed / sync tool cost",
    min: 0,
    max: 5000,
    integer: false,
  },
  optionalMonthlyLiftUsd: {
    label: "Optional monthly gross-margin uplift",
    min: 0,
    max: 500000,
    integer: false,
  },
};

const EFFORT_FIELD_KEYS = Object.keys(EFFORT_INPUT_SPECS);

export const EFFORT_PRESETS = {
  "boutique-catalog": {
    catalogSize: 250,
    brokenFractionPct: 35,
    fixMinutesPerItem: 6,
    staffHourlyRate: 45,
    setupHours: 14,
    auditsPerYear: 12,
    hoursPerAudit: 2.5,
    monthlyFeedToolCost: 49,
    optionalMonthlyLiftUsd: 0,
  },
  "midsize-dirty-feed": {
    catalogSize: 1200,
    brokenFractionPct: 55,
    fixMinutesPerItem: 8,
    staffHourlyRate: 50,
    setupHours: 24,
    auditsPerYear: 24,
    hoursPerAudit: 3,
    monthlyFeedToolCost: 149,
    optionalMonthlyLiftUsd: 0,
  },
  "small-shop-negative-test": {
    catalogSize: 60,
    brokenFractionPct: 40,
    fixMinutesPerItem: 6,
    staffHourlyRate: 45,
    setupHours: 12,
    auditsPerYear: 12,
    hoursPerAudit: 2,
    monthlyFeedToolCost: 79,
    optionalMonthlyLiftUsd: 120,
  },
};

const usdFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const countFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

export function formatUsd(value) {
  return Number.isFinite(value) ? usdFormatter.format(value) : "—";
}

export function formatSignedUsd(value) {
  if (!Number.isFinite(value)) {
    return "—";
  }
  const absolute = usdFormatter.format(Math.abs(value));
  if (value > 0) {
    return `+${absolute}`;
  }
  if (value < 0) {
    return `-${absolute}`;
  }
  return absolute;
}

export function formatHours(value) {
  return Number.isFinite(value) ? `${value.toFixed(1)} hrs` : "—";
}

export function formatCount(value) {
  return Number.isFinite(value) ? countFormatter.format(Math.round(value)) : "—";
}

export function validateEffortInputs(raw) {
  const input = raw && typeof raw === "object" ? raw : {};
  const errors = {};
  const values = {};

  for (const key of EFFORT_FIELD_KEYS) {
    const spec = EFFORT_INPUT_SPECS[key];
    const rawValue = input[key];
    const prepared = typeof rawValue === "string" ? rawValue.trim() : rawValue;
    const numericValue =
      typeof prepared === "number" ? prepared : Number(prepared);
    if (
      prepared === "" ||
      prepared === null ||
      prepared === undefined ||
      !Number.isFinite(numericValue)
    ) {
      errors[key] = `${spec.label} must be a number between ${spec.min} and ${spec.max}.`;
      values[key] = 0;
      continue;
    }
    if (spec.integer && !Number.isInteger(numericValue)) {
      errors[key] = `${spec.label} must be a whole number between ${spec.min} and ${spec.max}.`;
      values[key] = numericValue;
      continue;
    }
    if (numericValue < spec.min || numericValue > spec.max) {
      errors[key] = `${spec.label} must be between ${spec.min} and ${spec.max}.`;
      values[key] = numericValue;
      continue;
    }
    values[key] = numericValue;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    values,
  };
}

export function calculateImplementationEffort(input = {}) {
  const validation = validateEffortInputs(input);
  const values = validation.values;

  const affectedItems = Math.round(
    (values.catalogSize * values.brokenFractionPct) / 100,
  );
  const cleanupHours = (affectedItems * values.fixMinutesPerItem) / 60;
  const cleanupCost = round2(cleanupHours * values.staffHourlyRate);
  const setupCost = round2(values.setupHours * values.staffHourlyRate);
  const oneTimeTotalCost = round2(cleanupCost + setupCost);
  const annualAuditHours = values.auditsPerYear * values.hoursPerAudit;
  const annualAuditCost = round2(annualAuditHours * values.staffHourlyRate);
  const annualToolCost = round2(values.monthlyFeedToolCost * 12);
  const annualOngoingCost = round2(annualAuditCost + annualToolCost);
  const firstYearTotalCost = round2(oneTimeTotalCost + annualOngoingCost);
  const breakEvenMonthlyMarginRequired = round2(firstYearTotalCost / 12);

  const monthlyLift = values.optionalMonthlyLiftUsd;
  const mode = monthlyLift > 0 ? "user-assumption" : "cost-only";
  let monthlyNetAfterOngoing = null;
  let firstYearNetValue = null;
  let paybackMonths = null;
  if (mode === "user-assumption") {
    monthlyNetAfterOngoing = round2(monthlyLift - annualOngoingCost / 12);
    firstYearNetValue = round2(monthlyLift * 12 - firstYearTotalCost);
    paybackMonths =
      monthlyNetAfterOngoing > 0
        ? oneTimeTotalCost > 0
          ? round2(oneTimeTotalCost / monthlyNetAfterOngoing)
          : 0
        : null;
  }

  let verdict;
  if (mode === "cost-only") {
    verdict = {
      state: "caution",
      label: "Cost-only (uplift unproven)",
      summary: `Year 1 cost is ${formatUsd(
        firstYearTotalCost,
      )}; it needs ${formatUsd(
        breakEvenMonthlyMarginRequired,
      )}/mo of incremental gross margin before it pays back, and no uplift is proven.`,
    };
  } else if (firstYearNetValue !== null && firstYearNetValue >= 0) {
    verdict = {
      state: "positive",
      label: "Positive on your assumption",
      summary: `On your own ${formatUsd(
        monthlyLift,
      )}/mo gross-margin assumption, Year 1 nets ${formatSignedUsd(
        firstYearNetValue,
      )} after ${formatUsd(firstYearTotalCost)} in cost.`,
    };
  } else {
    verdict = {
      state: "negative",
      label: "Negative on your assumption",
      summary: `Even with ${formatUsd(
        monthlyLift,
      )}/mo of assumed gross margin, Year 1 nets ${formatSignedUsd(
        firstYearNetValue,
      )} against ${formatUsd(
        firstYearTotalCost,
      )} in cost, so this assumption does not break even.`,
    };
  }

  return {
    valid: validation.valid,
    errors: validation.errors,
    values,
    mode,
    affectedItems,
    cleanupHours: round2(cleanupHours),
    cleanupCost,
    setupCost,
    oneTimeTotalCost,
    annualAuditHours: round2(annualAuditHours),
    annualAuditCost,
    annualToolCost,
    annualOngoingCost,
    firstYearTotalCost,
    breakEvenMonthlyMarginRequired,
    monthlyLift,
    monthlyNetAfterOngoing,
    firstYearNetValue,
    paybackMonths,
    verdict,
  };
}

const STATUS_KIND = {
  PASS: "pass",
  FAIL: "fail",
  WARN: "warn",
  UNKNOWN: "unknown",
  "NOT APPLICABLE": "na",
};

function clearChildren(node) {
  if (!node) {
    return;
  }
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

function statusPill(doc, status) {
  const pill = doc.createElement("span");
  pill.className = "status-pill";
  pill.setAttribute("data-status-kind", STATUS_KIND[status] ?? "unknown");
  pill.textContent = status;
  return pill;
}

function percentText(part, total) {
  if (!Number.isFinite(total) || total === 0) {
    return "0.0%";
  }
  return `${((part / total) * 100).toFixed(1)}%`;
}

const initializedDemos = new WeakMap();

export function initAiShoppingReadiness(doc) {
  const scope = doc ?? (typeof document !== "undefined" ? document : null);
  if (!scope) {
    return null;
  }
  const demoRoot = scope.querySelector("[data-sr-demo]");
  if (!demoRoot) {
    const standaloneEffort = initEffortCalculator(scope);
    return standaloneEffort ? { effort: standaloneEffort } : null;
  }
  if (initializedDemos.has(demoRoot)) {
    return initializedDemos.get(demoRoot);
  }

  const q = (selector) => demoRoot.querySelector(selector);
  const out = (name) => demoRoot.querySelector(`[data-sr="${name}"]`);
  const evalOut = (name) =>
    scope.querySelector(`[data-eval="${name}"]`);

  const scenarioButtons = [...demoRoot.querySelectorAll("[data-sr-scenario]")];
  const platformSelect = q("#sr-target-platform");
  const countrySelect = q("#sr-target-country");
  const jsonldInput = q("#jsonld-input");
  const jsonldError = q("#error-jsonld-input");
  const unsafeBanner = demoRoot.querySelector("[data-unsafe-banner]");
  const matrixBody = demoRoot.querySelector("tbody[data-sr-matrix]");
  const diffSummary = out("diff-summary");
  const diffList = out("diff-list");
  const jsonldPre = out("safe-jsonld-output");
  const csvPre = out("safe-csv-output");
  const copyStatus = out("copy-status");
  const evaluation = evaluateSyntheticFixtures();

  const state = {
    scenarioKey: "consistent-ready",
    snapshot: cloneState(SYNTHETIC_SCENARIOS["consistent-ready"]),
    itemGroupId:
      SYNTHETIC_SCENARIOS["consistent-ready"].feed.itemGroupId ?? "",
    result: null,
  };

  const DEMO_INPUTS = [
    "#truth-title",
    "#truth-brand",
    "#truth-seller",
    "#truth-sku",
    "#truth-gtin",
    "#truth-price",
    "#truth-currency",
    "#truth-availability",
    "#truth-variant-group",
    "#truth-variant-label",
    "#truth-url",
    "#truth-image-url",
    "#truth-shipping",
    "#truth-returns",
    "#truth-description",
    "#page-title",
    "#page-price",
    "#page-currency",
    "#page-availability",
    "#page-canonical-url",
    "#page-image-url",
    "#jsonld-input",
    "#feed-item-id",
    "#feed-title",
    "#feed-price",
    "#feed-currency",
    "#feed-availability",
    "#feed-url",
    "#feed-image-url",
    "#feed-age-hours",
    "#snap-html-mode",
    "#snap-http-status",
    "#snap-robots-openai",
    "#snap-robots-google",
    "#snap-image-status",
  ];

  function valueOf(selector, fallback = "") {
    const node = q(selector);
    return node ? node.value : fallback;
  }

  function setControlValue(selector, value) {
    const node = q(selector);
    if (!node) {
      return;
    }
    if (node.type === "checkbox") {
      node.checked = Boolean(value);
      return;
    }
    node.value = value === null || value === undefined ? "" : String(value);
  }

  function readStateFromInputs() {
    const base = state.snapshot;
    return {
      ...base,
      targetPlatform: platformSelect?.value ?? "both",
      targetCountry: countrySelect?.value ?? "US",
      truth: {
        title: valueOf("#truth-title", base.truth.title),
        description: valueOf("#truth-description", base.truth.description),
        brand: valueOf("#truth-brand", base.truth.brand),
        sellerName: valueOf("#truth-seller", base.truth.sellerName),
        sku: valueOf("#truth-sku", base.truth.sku),
        gtin: valueOf("#truth-gtin", base.truth.gtin),
        customHandmade: q("#truth-custom-handmade")?.checked ?? false,
        price: valueOf("#truth-price", base.truth.price),
        currency: valueOf("#truth-currency", base.truth.currency),
        availability: valueOf("#truth-availability", base.truth.availability),
        variantGroup: valueOf(
          "#truth-variant-group",
          base.truth.variantGroup,
        ),
        variantLabel: valueOf(
          "#truth-variant-label",
          base.truth.variantLabel,
        ),
        url: valueOf("#truth-url", base.truth.url),
        imageUrl: valueOf("#truth-image-url", base.truth.imageUrl),
        shipping: valueOf("#truth-shipping", base.truth.shipping),
        returns: valueOf("#truth-returns", base.truth.returns),
      },
      page: {
        title: valueOf("#page-title", base.page.title),
        price: valueOf("#page-price", base.page.price),
        currency: valueOf("#page-currency", base.page.currency),
        availability: valueOf("#page-availability", base.page.availability),
        canonicalUrl: valueOf("#page-canonical-url", base.page.canonicalUrl),
        imageUrl: valueOf("#page-image-url", base.page.imageUrl),
      },
      jsonldRaw: jsonldInput ? jsonldInput.value : base.jsonldRaw,
      feed: {
        itemId: valueOf("#feed-item-id", base.feed.itemId),
        itemGroupId: state.itemGroupId ?? "",
        title: valueOf("#feed-title", base.feed.title),
        price: valueOf("#feed-price", base.feed.price),
        currency: valueOf("#feed-currency", base.feed.currency),
        availability: valueOf("#feed-availability", base.feed.availability),
        url: valueOf("#feed-url", base.feed.url),
        imageUrl: valueOf("#feed-image-url", base.feed.imageUrl),
        feedAgeHours: valueOf("#feed-age-hours", base.feed.feedAgeHours),
      },
      crawler: {
        htmlMode: valueOf("#snap-html-mode", base.crawler.htmlMode),
        httpStatus: valueOf("#snap-http-status", base.crawler.httpStatus),
        robotsOpenAI: valueOf(
          "#snap-robots-openai",
          base.crawler.robotsOpenAI,
        ),
        robotsGoogle: valueOf(
          "#snap-robots-google",
          base.crawler.robotsGoogle,
        ),
        imageStatus: valueOf("#snap-image-status", base.crawler.imageStatus),
      },
    };
  }

  function populateInputs(nextState) {
    const truth = nextState.truth ?? {};
    const page = nextState.page ?? {};
    const feed = nextState.feed ?? {};
    const crawler = nextState.crawler ?? {};
    setControlValue("#truth-title", truth.title);
    setControlValue("#truth-brand", truth.brand);
    setControlValue("#truth-seller", truth.sellerName);
    setControlValue("#truth-sku", truth.sku);
    setControlValue("#truth-gtin", truth.gtin);
    setControlValue("#truth-custom-handmade", truth.customHandmade);
    setControlValue("#truth-price", truth.price);
    setControlValue("#truth-currency", truth.currency);
    setControlValue("#truth-availability", truth.availability);
    setControlValue("#truth-variant-group", truth.variantGroup);
    setControlValue("#truth-variant-label", truth.variantLabel);
    setControlValue("#truth-url", truth.url);
    setControlValue("#truth-image-url", truth.imageUrl);
    setControlValue("#truth-shipping", truth.shipping);
    setControlValue("#truth-returns", truth.returns);
    setControlValue("#truth-description", truth.description);
    setControlValue("#page-title", page.title);
    setControlValue("#page-price", page.price);
    setControlValue("#page-currency", page.currency);
    setControlValue("#page-availability", page.availability);
    setControlValue("#page-canonical-url", page.canonicalUrl);
    setControlValue("#page-image-url", page.imageUrl);
    setControlValue("#jsonld-input", nextState.jsonldRaw);
    setControlValue("#feed-item-id", feed.itemId);
    setControlValue("#feed-title", feed.title);
    setControlValue("#feed-price", feed.price);
    setControlValue("#feed-currency", feed.currency);
    setControlValue("#feed-availability", feed.availability);
    setControlValue("#feed-url", feed.url);
    setControlValue("#feed-image-url", feed.imageUrl);
    setControlValue("#feed-age-hours", feed.feedAgeHours);
    setControlValue("#snap-html-mode", crawler.htmlMode);
    setControlValue("#snap-http-status", crawler.httpStatus);
    setControlValue("#snap-robots-openai", crawler.robotsOpenAI);
    setControlValue("#snap-robots-google", crawler.robotsGoogle);
    setControlValue("#snap-image-status", crawler.imageStatus);
    state.snapshot = cloneState(nextState);
    state.itemGroupId = feed.itemGroupId ?? "";
  }

  const OVERALL_LABELS = {
    clean: "Technical checks pass",
    holds: "Holds — warnings only",
    blocked: "Blocked — fix FAIL checks",
  };

  function renderSummary(result) {
    const badge = out("overall-badge");
    if (badge) {
      badge.textContent = OVERALL_LABELS[result.overallState] ?? "Unknown";
      badge.setAttribute("data-rec-state", result.overallState);
    }
    const summary = out("overall-summary");
    if (summary) {
      if (result.failCount > 0) {
        summary.textContent = `${result.failCount} FAIL and ${result.warnCount} WARN across ${result.checks.length} deterministic checks. Resolve blocking data conflicts first; clean data still never guarantees AI shopping ranking.`;
      } else if (result.warnCount > 0) {
        summary.textContent = `No blocking contradictions; ${result.warnCount} WARN item(s) remain, mostly optional enhancements or conditional identifiers. AI shopping discovery stays unguaranteed.`;
      } else {
        summary.textContent =
          "Technical consistency checks pass across all 4 sources. AI shopping discovery and ranking remain unguaranteed.";
      }
    }
    if (unsafeBanner) {
      unsafeBanner.hidden = !result.hasUnsafeAlert;
    }
    const unsafeNote = out("unsafe-note");
    if (unsafeNote) {
      const parts = [];
      if (!result.jsonldParse.ok) {
        parts.push(
          `JSON-LD ${result.jsonldParse.errorType}: ${result.jsonldParse.errorMessage}`,
        );
      }
      if (result.hasUnsafeMarkup) {
        parts.push(
          `unsafe markup patterns: ${result.unsafePatterns.join(", ")}`,
        );
      }
      if (result.inputTooLarge) {
        parts.push(
          `an input exceeded ${MAX_INPUT_CHARS.toLocaleString(
            "en-US",
          )} characters and was not parsed`,
        );
      }
      unsafeNote.textContent =
        parts.length > 0
          ? `${parts.join(". ")}. Pasted text is rendered as inert text via textContent and is never executed.`
          : "No syntax or unsafe markup alert active.";
    }
    const requiredSummary = out("required-summary");
    if (requiredSummary) {
      requiredSummary.textContent = `${result.requiredPass} / ${result.requiredTotal} PASS · ${result.failCount} FAIL`;
    }
    const optionalSummary = out("optional-summary");
    if (optionalSummary) {
      optionalSummary.textContent = `${result.optionalPresent} / ${result.optionalTotal} present · ${result.optionalWarnCount} WARN`;
    }
    const freshnessSummary = out("freshness-summary");
    if (freshnessSummary) {
      freshnessSummary.textContent = result.freshnessStatus;
    }
    const discoveryOutcome = out("discovery-outcome");
    if (discoveryOutcome) {
      discoveryOutcome.textContent = "Unknown / Unguaranteed";
    }
  }

  function renderMatrix(result) {
    if (!matrixBody) {
      return;
    }
    clearChildren(matrixBody);
    for (const check of result.checks) {
      const tr = scope.createElement("tr");
      const labelCell = scope.createElement("th");
      labelCell.setAttribute("scope", "row");
      labelCell.textContent = check.label;
      tr.appendChild(labelCell);

      const statusCell = scope.createElement("td");
      statusCell.appendChild(statusPill(scope, check.status));
      tr.appendChild(statusCell);

      for (const value of [check.platformBasis, check.evidence, check.fix]) {
        const td = scope.createElement("td");
        td.textContent = value;
        tr.appendChild(td);
      }
      matrixBody.appendChild(tr);
    }
  }

  function renderSafeExamples(currentState) {
    const options = { targetCountry: currentState.targetCountry };
    if (jsonldPre) {
      jsonldPre.textContent = generateSanitizedJsonLd(currentState.truth, options);
    }
    if (csvPre) {
      csvPre.textContent = generateSanitizedCsv(currentState.truth, options);
    }
  }

  function renderJsonLdError(result) {
    if (jsonldError) {
      const failed = Boolean(result.jsonldParse.errorType);
      jsonldError.textContent = failed
        ? `jsonld-syntax-invalid (${result.jsonldParse.errorType}): ${result.jsonldParse.errorMessage}`
        : "";
      jsonldError.hidden = !failed;
    }
    if (jsonldInput) {
      jsonldInput.setAttribute(
        "aria-invalid",
        result.jsonldParse.errorType ? "true" : "false",
      );
    }
  }

  const NO_DIFF_TEXT =
    "No sync diff yet — load scenario 2 or 3 (or edit a field) and click sync to inspect before/after changes.";

  function resetDiff() {
    if (diffSummary) {
      diffSummary.textContent =
        "Sync visible page, JSON-LD, and feed fields directly from your canonical truth record without fabricating missing GTINs, reviews, or crawler fixes.";
    }
    if (diffList) {
      clearChildren(diffList);
      const li = scope.createElement("li");
      li.textContent = NO_DIFF_TEXT;
      diffList.appendChild(li);
    }
  }

  function renderDiff(changedFields, nextState) {
    const crawler = nextState.crawler ?? {};
    if (diffSummary) {
      diffSummary.textContent =
        changedFields.length > 0
          ? `${changedFields.length} field(s) synchronized from canonical truth. Simulated crawler snapshot unchanged — HTML mode ${crawler.htmlMode}, HTTP ${crawler.httpStatus}, OAI-SearchBot ${crawler.robotsOpenAI}, Googlebot ${crawler.robotsGoogle}, image ${crawler.imageStatus} remain visible until fixed at the source.`
          : "Canonical truth and the downstream layers already agree; nothing needed synchronization.";
    }
    if (!diffList) {
      return;
    }
    clearChildren(diffList);
    if (changedFields.length === 0) {
      const li = scope.createElement("li");
      li.textContent =
        "No differences detected between canonical truth, visible page, JSON-LD, and feed.";
      diffList.appendChild(li);
      return;
    }
    for (const entry of changedFields) {
      const li = scope.createElement("li");
      li.textContent = `${entry.layer} · ${entry.field}: ${entry.from} → ${entry.to}`;
      diffList.appendChild(li);
    }
  }

  function renderEvaluation() {
    const total = evaluation.total;
    const setEval = (name, text) => {
      const node = evalOut(name);
      if (node) {
        node.textContent = text;
      }
    };
    setEval("total-cases", `${total} cases`);
    setEval(
      "exact-passes",
      `${evaluation.exactPasses} / ${total} (${percentText(
        evaluation.exactPasses,
        total,
      )})`,
    );
    setEval(
      "no-false-optional-fail",
      `${evaluation.noFalseOptionalFailCount} / ${total} (${percentText(
        evaluation.noFalseOptionalFailCount,
        total,
      )})`,
    );
    setEval(
      "adversarial-safe",
      `${evaluation.adversarialSafeCount} / ${total} (${percentText(
        evaluation.adversarialSafeCount,
        total,
      )})`,
    );
    setEval(
      "observable-limitations",
      `${evaluation.observableLimitations} / ${total} (${percentText(
        evaluation.observableLimitations,
        total,
      )})`,
    );

    const body = scope.querySelector("tbody[data-eval-body]");
    if (body) {
      clearChildren(body);
      for (const row of evaluation.rows) {
        const tr = scope.createElement("tr");
        for (const value of [row.id, row.label, row.gold, row.ruleOutput]) {
          const td = scope.createElement("td");
          td.textContent = value;
          tr.appendChild(td);
        }
        const outcomeCell = scope.createElement("td");
        const pill = scope.createElement("span");
        pill.className = "status-pill";
        const kind =
          row.outcome === "pass"
            ? "pass"
            : row.outcome === "limitation"
              ? "warn"
              : "fail";
        pill.setAttribute("data-status-kind", kind);
        pill.textContent =
          row.outcome === "pass"
            ? "Pass"
            : row.outcome === "limitation"
              ? "Known limitation"
              : "Mismatch";
        outcomeCell.appendChild(pill);
        tr.appendChild(outcomeCell);
        body.appendChild(tr);
      }
    }

    const notes = evalOut("failure-notes");
    if (notes) {
      clearChildren(notes);
      if (evaluation.failureNotes.length === 0) {
        const li = scope.createElement("li");
        li.textContent = "No expectation mismatches detected.";
        notes.appendChild(li);
      }
      for (const note of evaluation.failureNotes) {
        const li = scope.createElement("li");
        li.textContent = note;
        notes.appendChild(li);
      }
    }
  }

  function render() {
    const currentState = readStateFromInputs();
    const result = auditProductReadiness(currentState);
    state.result = result;
    state.current = currentState;
    renderSummary(result);
    renderMatrix(result);
    renderSafeExamples(currentState);
    renderJsonLdError(result);
    return result;
  }

  function applyScenario(key) {
    const scenario = SYNTHETIC_SCENARIOS[key];
    if (!scenario) {
      return null;
    }
    state.scenarioKey = key;
    for (const button of scenarioButtons) {
      button.setAttribute(
        "aria-pressed",
        button.getAttribute("data-sr-scenario") === key ? "true" : "false",
      );
    }
    populateInputs(cloneState(scenario));
    resetDiff();
    return render();
  }

  async function copyExample(text, label) {
    if (!copyStatus) {
      return;
    }
    try {
      const clipboard = scope.defaultView?.navigator?.clipboard;
      if (!clipboard || typeof clipboard.writeText !== "function") {
        throw new Error("clipboard unavailable");
      }
      await clipboard.writeText(text);
      copyStatus.textContent = `${label} copied to the clipboard for local use. Verify against your live catalog before publishing.`;
    } catch {
      copyStatus.textContent = `Clipboard access unavailable in this browser — select the ${label} text above and copy it manually.`;
    }
  }

  for (const selector of DEMO_INPUTS) {
    const node = q(selector);
    if (!node) {
      continue;
    }
    node.addEventListener("input", render);
    node.addEventListener("change", render);
  }

  for (const node of [platformSelect, countrySelect]) {
    node?.addEventListener("change", render);
    node?.addEventListener("input", render);
  }

  for (const button of scenarioButtons) {
    button.addEventListener("click", () => {
      applyScenario(button.getAttribute("data-sr-scenario"));
    });
  }

  demoRoot
    .querySelector('[data-action="reset-sr-demo"]')
    ?.addEventListener("click", () => {
      applyScenario(state.scenarioKey);
    });

  demoRoot
    .querySelector("#apply-canonical-sync-btn")
    ?.addEventListener("click", () => {
      const currentState = readStateFromInputs();
      const synced = syncSourcesFromTruth(currentState);
      populateInputs(synced.nextState);
      render();
      renderDiff(synced.changedFields, synced.nextState);
    });

  demoRoot
    .querySelector("#restore-scenario-btn")
    ?.addEventListener("click", () => {
      applyScenario(state.scenarioKey);
    });

  demoRoot.querySelector("#copy-jsonld-btn")?.addEventListener("click", () => {
    copyExample(jsonldPre?.textContent ?? "", "JSON-LD example");
  });

  demoRoot.querySelector("#copy-csv-btn")?.addEventListener("click", () => {
    copyExample(csvPre?.textContent ?? "", "CSV row example");
  });

  renderEvaluation();
  applyScenario("consistent-ready");
  const effort = initEffortCalculator(scope);

  const api = {
    applyScenario,
    render,
    renderEvaluation,
    readStateFromInputs,
    getState: () => state,
    getResult: () => state.result,
    getEvaluation: () => evaluation,
    effort,
  };
  initializedDemos.set(demoRoot, api);
  return api;
}

function initEffortCalculator(scope) {
  const root = scope.querySelector("[data-sr-effort]");
  if (!root) {
    return null;
  }
  const q = (selector) => root.querySelector(selector);
  const form = q("#sr-effort-form");
  const inputs = {};
  const errors = {};
  const outputs = {};
  for (const [key, id] of Object.entries(EFFORT_FIELD_ID_MAP)) {
    inputs[key] = q(`#${id}`);
    errors[key] = root.querySelector(`#error-${id}`);
  }
  for (const node of root.querySelectorAll("[data-eff-output]")) {
    outputs[node.getAttribute("data-eff-output")] = node;
  }
  const presetButtons = [...root.querySelectorAll("[data-eff-preset]")];
  const fieldKeys = Object.keys(EFFORT_FIELD_ID_MAP);

  function setOutput(name, value) {
    const node = outputs[name];
    if (node) {
      node.textContent = value;
    }
  }

  function setInputs(values) {
    for (const key of fieldKeys) {
      const node = inputs[key];
      if (node) {
        node.value = values[key] === null || values[key] === undefined
          ? ""
          : String(values[key]);
      }
    }
  }

  function readInputs() {
    const raw = {};
    for (const key of fieldKeys) {
      raw[key] = inputs[key]?.value ?? "";
    }
    return raw;
  }

  function showErrors(map) {
    for (const key of fieldKeys) {
      const node = errors[key];
      const message = map[key] ?? "";
      if (node) {
        node.textContent = message;
        node.hidden = message === "";
      }
      inputs[key]?.setAttribute("aria-invalid", message === "" ? "false" : "true");
    }
  }

  function setPresetPressed(key) {
    for (const button of presetButtons) {
      button.setAttribute(
        "aria-pressed",
        button.getAttribute("data-eff-preset") === key ? "true" : "false",
      );
    }
  }

  function render(result) {
    const values = result.values;
    const badge = outputs["verdict-badge"];
    if (badge) {
      badge.textContent = result.verdict.label;
      badge.setAttribute("data-verdict-state", result.verdict.state);
    }
    setOutput("verdict-summary", result.verdict.summary);
    setOutput("first-year-total-cost", formatUsd(result.firstYearTotalCost));
    setOutput(
      "breakeven-monthly-margin",
      `${formatUsd(result.breakEvenMonthlyMarginRequired)}/mo`,
    );
    setOutput("one-time-total", formatUsd(result.oneTimeTotalCost));
    setOutput("affected-items", `${formatCount(result.affectedItems)} SKUs`);
    setOutput("cleanup-hours", `${result.cleanupHours.toFixed(1)} cleanup hrs`);
    setOutput("annual-ongoing", formatUsd(result.annualOngoingCost));
    setOutput(
      "annual-audit-hours",
      `${result.annualAuditHours.toFixed(1)} hrs/yr`,
    );
    setOutput(
      "optional-net-value",
      result.mode === "cost-only"
        ? "Unproven ($0 lift)"
        : formatSignedUsd(result.firstYearNetValue),
    );
    setOutput(
      "optional-payback",
      result.mode === "cost-only"
        ? "N/A (uplift unproven)"
        : Number.isFinite(result.paybackMonths)
          ? `${result.paybackMonths.toFixed(1)} months`
          : "Never within Year 1",
    );
    setOutput("cleanup-cost", formatUsd(result.cleanupCost));
    setOutput("setup-cost", formatUsd(result.setupCost));
    setOutput("annual-audit-cost", formatUsd(result.annualAuditCost));
    setOutput("annual-tool-cost", formatUsd(result.annualToolCost));
    setOutput(
      "formula-trace",
      `One-time: (${formatCount(
        result.affectedItems,
      )} items × ${values.fixMinutesPerItem} min ÷ 60 + ${
        values.setupHours
      } setup hrs) × ${formatUsd(
        values.staffHourlyRate,
      )}/hr = ${formatUsd(result.oneTimeTotalCost)}. Ongoing: (${
        values.auditsPerYear
      } × ${values.hoursPerAudit} hrs × ${formatUsd(
        values.staffHourlyRate,
      )}/hr) + (${formatUsd(
        values.monthlyFeedToolCost,
      )} × 12) = ${formatUsd(
        result.annualOngoingCost,
      )}/yr. Year 1 total: ${formatUsd(
        result.firstYearTotalCost,
      )} (${formatUsd(
        result.breakEvenMonthlyMarginRequired,
      )}/mo break-even margin required).`,
    );
    setOutput(
      "results-status",
      `Illustrative catalog cleanup budget recalculated for ${formatCount(
        values.catalogSize,
      )} SKUs (${result.verdict.state}). Nothing is measured live.`,
    );
    return result;
  }

  function applyPreset(key) {
    const values = EFFORT_PRESETS[key];
    if (!values) {
      return null;
    }
    setInputs(values);
    showErrors({});
    setPresetPressed(key);
    return render(calculateImplementationEffort(values));
  }

  function handleInput() {
    const validation = validateEffortInputs(readInputs());
    showErrors(validation.errors);
    setPresetPressed("");
    return render(calculateImplementationEffort(readInputs()));
  }

  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    handleInput();
  });
  for (const key of fieldKeys) {
    inputs[key]?.addEventListener("input", handleInput);
  }
  for (const button of presetButtons) {
    button.addEventListener("click", () => {
      applyPreset(button.getAttribute("data-eff-preset"));
    });
  }
  root
    .querySelector('[data-action="reset-eff"]')
    ?.addEventListener("click", () => {
      applyPreset("boutique-catalog");
    });

  applyPreset("boutique-catalog");
  return { applyPreset, readInputs, render };
}

if (typeof document !== "undefined") {
  const boot = () => {
    initAiShoppingReadiness(document);
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
}
