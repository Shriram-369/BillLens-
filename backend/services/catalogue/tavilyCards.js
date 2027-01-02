// Turns pharmacy search results into tidy product cards. Nothing here is stored.
const MERCHANTS = { "1mg.com": "1mg", "pharmeasy.in": "PharmEasy", "netmeds.com": "Netmeds", "apollopharmacy.in": "Apollo Pharmacy", "truemeds.in": "Truemeds", "janaushadhi.gov.in": "Jan Aushadhi" };
const TRACKING = /^(utm_.*|gclid|fbclid|srsltid|ref|source)$/i;
// Search, category and article pages are reading material, not one product.
const LISTING = /\/(search|categor(y|ies)|blogs?|articles?|news|diseases?|manufacturers?|brands?|collections?|all-medicines|salts?|generics?)(\/|$)/i;

const host = (url) => new URL(url).hostname.replace(/^www\./, "").toLowerCase();
const merchantKey = (url) => Object.keys(MERCHANTS).find((d) => host(url) === d || host(url).endsWith("." + d));

// The same page with tracking, "www", a fragment or a trailing slash is one page.
function normalizeUrl(url) {
  try {
    const u = new URL(url);
    for (const key of [...u.searchParams.keys()]) if (TRACKING.test(key)) u.searchParams.delete(key);
    u.searchParams.sort();
    return host(url) + u.pathname.replace(/\/+$/, "").toLowerCase() + u.search;
  } catch {
    return String(url);
  }
}
const isProductPage = (url) => {
  try {
    return !!merchantKey(url) && new URL(url).pathname.length > 1 && !LISTING.test(new URL(url).pathname);
  } catch {
    return false;
  }
};

const SEO = /\s*[|:–—-]?\s*\b(buy (box|strip|packet|bottle|jar|pack|tube)\b|at (the )?best prices?|online at\b|price in india|view uses|uses and\b|uses\s*[,:]|side effects|price, uses|lowest price).*$/i;
const TAIL = /\s*(\||:|–|—|\s-\s)\s*((tata\s*)?1\s?mg(\.com)?|pharmeasy|netmeds(\.com)?|apollo( pharmacy| 24\s*[x|/]\s*7)?|jan ?aushadhi|buy online|online|price|tablets?|capsules?|syrup)\s*$/i;

function cleanTitle(title) {
  let out = String(title || "").replace(/\s+/g, " ").trim().replace(SEO, "").replace(/^buy\s+/i, "");
  for (let before = ""; before !== out; ) {
    before = out;
    out = out.replace(TAIL, "").replace(/\s*[|:–—-]+\s*$/, "").replace(/\s+(online|price)$/i, "").trim();
  }
  return out.length >= 3 ? out : String(title || "").replace(/\s*[|:–—-]+\s*$/, "").trim();
}

const FORM = /\b(tablets?|capsules?|softgels?|gumm(?:y|ies)|syrup|suspension|powder|cream|ointment|gel|lotion|drops|injection|spray|inhaler|sachets?)\b/i;
// Listings write "120.0 tablets"; the ".0" is not part of the count.
// Nor is the "12" of "Vitamin B12 Tablet".
const COUNT = "(?<![a-z\\d.-])(\\d{1,4})(?:\\.0+)?\\s*(tablets?|capsules?|softgels?|gummies|sachets?|ml|g|gm|kg)\\b";
// Strengths ("500 mg") are not packs, and dosing advice ("take 2 tablets") is not either.
function pack(title, text) {
  const found =
    title.match(new RegExp(COUNT, "i")) ||
    text.match(new RegExp("\\b(?:box|strip|bottle|pack|jar|tube|packet) of " + COUNT, "i"));
  const form = title.match(FORM)?.[1] || "";
  // "100's" is a count of whatever the title says it is.
  const many = !found && title.match(/(?<![a-z\d.-])(\d{1,4})['’]s\b/i);
  const size = found
    ? found[1] + (/^(ml|g|gm|kg)$/i.test(found[2]) ? "" : " ") + found[2].toLowerCase()
    : many && /^(tablet|capsule|softgel|sachet)s?$/i.test(form) ? many[1] + " " + form.toLowerCase().replace(/s?$/, "s") : "";
  const dosageForm = form ? form[0].toUpperCase() + form.slice(1).toLowerCase() : "";
  return { packSize: size, dosageForm };
}

const NOISE = /₹|\bmrp\b|\brs\.?\s*\d|discount|% ?off|add to (cart|bag)|delivery|cashback|coupon|offers?\b|login|sign ?up|in stock|out of stock|view all|home\s*[>›/]|best price|best e[- ]?pharmacy|e[- ]?pharmacy in india|online pharmacy|india'?s (largest|trusted|leading)|tata 1mg|buy |order /i;
const BREADCRUMB = /(?:^|\s)Home(?=[A-Z>›/])/;
function details(content, title) {
  const plain = String(content || "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[*_`>]+/g, " ");
  const kept = [];
  for (let part of plain.split(/(?<=[.!?])\s+|\s*[|•·\n]\s*|#+|\s*\.\.\.\s*/)) {
    part = part.replace(/\s+/g, " ").trim();
    if (part.split(" ").length < 5 || NOISE.test(part) || BREADCRUMB.test(part) || cleanTitle(part) === title) continue;
    if (part.replace(/[^a-z]/gi, "").length < part.length * 0.6) continue;
    kept.push(part);
    if (kept.join(" ").length > 90) break;
  }
  const text = kept.join(" ");
  return text.length > 160 ? text.slice(0, 157).trimEnd() + "…" : text;
}

// `price` is the rupee figure already read from the page, or null.
function card(page, price = null) {
  const title = cleanTitle(page.title);
  const key = merchantKey(page.url);
  return {
    cleanTitle: title,
    ...pack(String(page.title || ""), String(page.text || "")),
    details: details(page.content, title),
    pricePaise: price ? Math.round(price * 100) : null,
    displayPrice: price ? "₹" + Number(price).toLocaleString("en-IN", { maximumFractionDigits: 2 }) : null,
    merchantName: key ? MERCHANTS[key] : host(page.url),
    // A government list shows prices but sells nothing.
    canBuy: !!price && key !== "janaushadhi.gov.in",
    url: page.url,
    imageUrl: page.imageUrl || null,
  };
}

module.exports = { card, cleanTitle, details, normalizeUrl, isProductPage };
