// The estimator's automatic web price: one Tavily search for a written medicine
// that the local records do not have. Only the medicine name is sent, and
// nothing is stored or cached.
const tavily = require("./tavilyLookup");
const ai = require("../gemini/ai");

// Words after a brand name that make it a different product.
const VARIANT = /^(plus|forte|ds|d|dx|f|l|la|lc|tr|sr|er|xr|xl|mr|od|cr|md|dt|mf|sf|cv|am|at|h|m|p|sp|ls|duo|trio|gold|kid|junior|max|z|a|o|neo|nxt)$/;
const FORMS = ["tablet", "capsule", "syrup", "suspension", "injection", "drops", "cream", "ointment", "gel", "lotion", "spray", "inhaler", "powder", "sachet"];
const words = (s) => String(s || "").toLowerCase().replace(/(\d)(mg|mcg|ml)\b/g, "$1").split(/[^a-z0-9.]+/).filter(Boolean);
const formOf = (s) => FORMS.find((f) => new RegExp(`\\b${f.slice(0, 3)}`, "i").test(s || "")) || "";

// The title must name the written product itself: same brand, strength and
// form, and no extra word that marks a variant ("Dytor" is not "Dytor Plus").
function sameProduct(row, title) {
  const written = words(row.name).filter((w) => !FORMS.some((f) => w.startsWith(f.slice(0, 3))));
  const found = words(title);
  if (!written.length || !found.join("").startsWith(written[0])) return false;
  const strengths = String(row.strength || "").match(/\d+(\.\d+)?/g) || [];
  if (!strengths.every((n) => found.includes(n))) return false;
  const end = found.findIndex((w) => FORMS.some((f) => w === f || w === f + "s"));
  if (found.slice(1, end < 0 ? undefined : end).some((w) => VARIANT.test(w) && !written.includes(w))) return false;
  const asked = formOf(row.form), given = end < 0 ? "" : formOf(found[end]);
  return !asked || !given || asked === given;
}

// A photo reading can join two guesses with slashes ("Dailyshore / methylcal /").
// The first readable one is searched; "I/V" and "5 mg/ml" stay whole words.
function cleanName(name) {
  const parts = String(name || "").split(/\s+\/\s*|\s*\/\s+|\/+\s*$|(?<=[a-z]{4})\/(?=[a-z]{4})/i);
  const first = parts.find((p) => /[a-z]{3}/i.test(p)) || parts.join(" ");
  return first.replace(/\b([a-z])\/(?=[a-z]\b)/gi, "$1").replace(/\//g, " ").replace(/\s+/g, " ").trim();
}

// A medicine written without a strength starts on a priced record of the same
// name, marked for the user to check. A different or variant name is never taken.
function closest(row, found) {
  if (found.type !== "Medicine" || found.key || found.suggestion || row.unclear || row.strength || /\d/.test(row.name)) return found;
  const written = words(row.name).filter((w) => !FORMS.some((f) => w.startsWith(f.slice(0, 3))));
  const pick = found.choices.find(
    (c) =>
      !c.related &&
      (c.priced || ((c.price || c.historicalPrice) && c.count)) &&
      sameProduct(row, c.name) &&
      written.every((w) => words(c.name).includes(w)) &&
      (/inj|infus/i.test(row.form || "") || !/injection|infusion/i.test(c.name)),
  );
  return pick ? { ...found, key: pick.key, auto: true } : found;
}

// A supply is a kind of thing rather than a brand, so any listing whose title
// names it counts, provided a written size or gauge is on it too.
const sameSize = (row, title) => (String(row.strength || "").match(/\d+(\.\d+)?/g) || []).every((n) => words(title).some((w) => w === n || w === n + "g"));

const enabled = () => ai.provider() === "tavily" && !!process.env.TAVILY_API_KEY;

async function price(row, get) {
  const strengths = (String(row.strength || "").match(/\d+(\.\d+)?\s*(mg|mcg)/gi) || []).filter((s) => !row.name.includes(s.match(/[\d.]+/)[0]));
  const find = async (query) => {
    const pages = await tavily.search(query, get);
    // The same cards and page prices as Check Price.
    return tavily
      .cards(row.name, pages, tavily.mentions(row.name, pages))
      .filter((c) => c.pricePaise && (row.type === "Supply" ? sameSize(row, c.cleanTitle) : sameProduct(row, c.cleanTitle)));
  };
  const query = [row.name, ...strengths, formOf(row.form)].filter(Boolean).join(" ");
  let cards = await find(query);
  // Then the name alone, which is what Check Price searches.
  if (!cards.length && query !== row.name) cards = await find(row.name);
  if (!cards.length) return null;
  const low = cards.reduce((a, b) => (b.pricePaise < a.pricePaise ? b : a));
  const high = Math.max(...cards.map((c) => c.pricePaise)) / 100;
  const price = low.pricePaise / 100;
  // A pack count is used only when there is one price to apply it to.
  const units = price === high && /(tablet|capsule|softgel|sachet)/.test(low.packSize) ? parseInt(low.packSize, 10) : null;
  return { name: low.cleanTitle, price, high, listings: cards.length, units, merchant: low.merchantName, url: low.url, checked: new Date().toISOString().slice(0, 10) };
}

module.exports = { price, sameProduct, enabled, cleanName, closest };
