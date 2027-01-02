// Local composition matching, plus a live web lookup that is shown but never stored:
// Google's terms do not allow caching or building a database from Search-grounded results.
const cat = require("./catalogue");
const ai = require("../gemini/ai");
const tavily = require("./tavilyLookup");
const { z } = require("../../utils/lib");

const FORMS = ["tablet", "capsule", "syrup", "suspension", "injection", "cream", "ointment", "gel", "drops", "inhaler"];
const formOf = (s) => FORMS.find((f) => new RegExp(`\\b${f}s?\\b`, "i").test(s)) || "";
const release = (s) => (/\b(sr|xr|er|cr|pr|mr|od|sustained|extended|prolonged|modified)\b/i.test(s) ? "slow" : "");
const AMOUNT = /\d+(?:\.\d+)?\s*(?:mg|mcg|g|iu|%)(?:\s*\/\s*\d*(?:\.\d+)?\s*ml)?/i;

// Same ingredients, strengths, dosage form and release type, or no match at all.
function compositionKey(p) {
  const text = `${p.name} ${p.form || ""} ${p.pack || ""} ${p.composition || ""}`;
  const form = formOf(text);
  let parts = String(p.composition || "").split("+").map((x) => x.match(/^\s*([a-z][a-z0-9 .\-]*?)\s*\(([^)]+)\)\s*$/i));
  if (!parts.every(Boolean)) {
    const amount = String(p.name).match(AMOUNT)?.[0];
    const generic = String(p.composition || p.name).split(/\b(?:tablets?|capsules?|ip|bp)\b|\d/i)[0].trim();
    if (!amount || !generic || /\+| and |,/i.test(p.composition || p.name)) return null;
    parts = [[null, generic, amount]];
  }
  if (!form) return null;
  const list = parts.map((m) => `${m[1]}:${m[2]}`.toLowerCase().replace(/\s/g, "")).sort();
  return [...list, form, release(text)].join("|");
}

function row(p) {
  const units = p.count || +String(p.pack || "").match(/(\d+)\s*(?:'s|’s|tablets?|capsules?|tabs?|caps?)/i)?.[1] || null;
  const mrp = p.price || p.historicalPrice || null;
  return {
    key: p.key, name: p.name, manufacturer: p.manufacturer || "", composition: p.composition || "", pack: p.pack || "",
    mrp, perUnit: mrp && units ? +(mrp / units).toFixed(2) : null,
    old: !p.price && !!p.historicalPrice, jan: String(p.key).startsWith("ja-"),
  };
}

// A likely correct spelling of a name the catalogue does not know at all. It is
// returned only when one near spelling clearly dominates, and is always shown.
function spelling(query) {
  let changed = false;
  const fixed = String(query).split(/\s+/).map((word) => {
    if (!/^[a-z]{6,}$/i.test(word) || cat.search(word, 1).length) return word;
    const count = new Map();
    for (const p of cat.nearNames(word, 60)) {
      const first = p.name.split(/[\s-]+/)[0];
      count.set(first, (count.get(first) || 0) + 1);
    }
    const [best, next] = [...count].sort((a, b) => b[1] - a[1]);
    if (!best || (next && best[1] < 3 * next[1])) return word;
    changed = true;
    return best[0];
  });
  return changed ? fixed.join(" ") : "";
}

function localGroup(query) {
  // "PCM" is shorthand for paracetamol, not a brand to group by.
  query = String(query).replace(/\bpcm\b/gi, "Paracetamol");
  const wanted = String(query).toLowerCase().trim();
  // The brand the person typed comes first; otherwise the best catalogue match.
  const first =
    (wanted.length > 2 && cat.brandsWhere((c) => c[1] === wanted || c[1].startsWith(wanted + " tablet") || c[1].startsWith(wanted + " capsule"), 3).find((p) => compositionKey(p))) ||
    cat.search(query, 10).find((p) => compositionKey(p) && cat.wordsMatch(query, p));
  // Local first: a current catalogue price for what was typed needs no web call.
  const stocked = cat.search(query, 10).some((p) => p.price && cat.wordsMatch(query, p));
  if (!first) return { primary: null, alternatives: [], needsLive: !stocked, suggestion: stocked ? "" : spelling(query) };
  const key = compositionKey(first);
  const found = new Map();
  const [generic, strength] = key.split("|")[0].split(":");
  const squash = (s) => s.replace(/\s/g, "");
  const branded = cat.brandsWhere((c) => squash(c[4] || "").startsWith(`${generic}(${strength})`));
  for (const p of [...cat.search(generic, 200), ...branded])
    if (compositionKey(p) === key) found.set(p.key, row(p));
  const rows = [...found.values()].filter((r) => r.key !== first.key).sort((a, b) => (b.jan - a.jan) || ((a.perUnit ?? 1e9) - (b.perUnit ?? 1e9)));
  const current = [row(first), ...rows].filter((r) => r.mrp && !r.old).length;
  return { key, primary: row(first), alternatives: rows.slice(0, 8), needsLive: !current && !stocked };
}

const str = z.string().max(160).nullish().transform((v) => v || "");
const money = z.number().positive().max(1000000).nullish().catch(null);
const Item = z.object({ name: z.string().min(2).max(160), composition: str, form: str, pack: str, manufacturer: str, unitsPerPack: money, mrp: money });
const Reply = z.object({ primary: Item, alternatives: z.array(Item).max(10).catch([]), janAushadhi: Item.nullish().catch(null) });

const PROMPT = (q) => `Indian pharmaceutical market lookup for: ${JSON.stringify(q)}. Reply with JSON only:
{"primary":{"name","composition","form","pack","unitsPerPack","manufacturer","mrp"},"alternatives":[same shape, up to 3 popular Indian brands],"janAushadhi":same shape or null}
composition must be written as "Ingredient (650mg) + Ingredient (5mg)". Alternatives and janAushadhi (PMBJP) must have exactly the same ingredients, strengths, dosage form and release type. mrp is the Indian MRP in rupees for the pack as a number. Use null for anything your sources do not state. Never estimate a price.`;

// Marks a response as display-only. Nothing carrying this tag may be saved.
const EPHEMERAL = Object.freeze({ ephemeral: true, source: "live_web_lookup" });

const noMatch = (why) => Object.assign(Error(why), { code: "NO_MATCH" });
const view = (x, jan = false) => ({
  ...row({ ...x, key: (jan ? "ja-live:" : "live:") + x.name, price: x.mrp, count: x.unitsPerPack }), live: true,
});
// A different strength from the local match or from the search text is rejected.
function matching(primary, query, local) {
  const key = compositionKey(primary);
  const numbers = String(query).match(/\d+(?:\.\d+)?(?=\s*(?:mg|mcg)\b)/gi) || [];
  if (!key || (local?.key && local.key !== key) || !numbers.every((n) => key.includes(`:${n}m`)))
    throw noMatch("Uncertain match");
  return key;
}

async function liveLookup(query, local, ask = ai.ask) {
  const response = await ask(PROMPT(query), { search: true });
  const grounding = response.candidates?.[0]?.groundingMetadata;
  const sources = (grounding?.groundingChunks || []).map((c) => c.web).filter((w) => /^https:\/\//.test(w?.uri || ""));
  if (!sources.length) throw noMatch("No sources");
  const text = String(response.text);
  const data = Reply.parse(JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)));
  const key = matching(data.primary, query, local);
  return {
    ...EPHEMERAL,
    primary: view(data.primary),
    alternatives: [
      ...(data.janAushadhi && compositionKey(data.janAushadhi) === key ? [view(data.janAushadhi, true)] : []),
      ...data.alternatives.filter((x) => compositionKey(x) === key).slice(0, 3).map((x) => view(x)),
    ],
    sources: sources.slice(0, 8).map((w) => ({ title: w.title || "Source", url: w.uri })),
    suggestions: grounding.searchEntryPoint?.renderedContent || "",
    checkedAt: new Date().toISOString(),
  };
}

async function tavilyLookup(typed, local, ask = ai.ask, get) {
  const corrected = spelling(typed),
    query = corrected || typed;
  const { items, pages, seen } = await tavily.read(query, ask, get);
  const note = corrected ? { corrected, typed } : {};
  try {
    return { ...confirmed(query, local, items, pages), ...note };
  } catch (e) {
    if (e.code !== "NO_MATCH") throw e;
    var none = e;
  }
  // Nothing passed the checks: show the product pages themselves, unconfirmed.
  const cards = tavily.cards(query, pages, seen);
  if (!cards.length) throw none;
  const prices = cards.filter((c) => c.pricePaise).map((c) => c.pricePaise / 100);
  return {
    ...EPHEMERAL,
    ...note,
    unconfirmed: true,
    cards,
    range: prices.length ? { low: Math.min(...prices), high: Math.max(...prices) } : null,
    sources: cards.filter((c) => c.pricePaise).map((c) => ({ title: c.cleanTitle, url: c.url })),
    checkedAt: new Date().toISOString(),
  };
}

function confirmed(query, local, items, pages) {
  const primary = items[0];
  const word = String(query).toLowerCase().split(/[^a-z]+/).find((w) => w.length > 2);
  if (!primary || (word && !`${primary.name} ${primary.composition}`.toLowerCase().includes(word)))
    throw noMatch("No confirmed price");
  const key = matching(primary, query, local);
  const others = items.slice(1).filter((x) => compositionKey(x) === key && x.name !== primary.name).slice(0, 4);
  const used = [...new Set([primary, ...others].map((x) => x.source))];
  return {
    ...EPHEMERAL,
    primary: view(primary),
    // Jan Aushadhi is labelled only when its own site is the source.
    alternatives: others.map((x) => view(x, new URL(pages[x.source].url).hostname.endsWith("janaushadhi.gov.in"))),
    sources: used.map((i) => ({ title: pages[i].title, url: pages[i].url })),
    suggestions: "",
    checkedAt: new Date().toISOString(),
  };
}

function enabled() {
  if (ai.provider() === "tavily") return !!(process.env.TAVILY_API_KEY && process.env.GEMINI_API_KEY);
  return ai.web();
}
const lookup = (query, local) => (ai.provider() === "tavily" ? tavilyLookup : liveLookup)(query, local);
// What to tell the user when a lookup fails. Details stay in the server log.
// Tavily, the page reader (Gemini) and Google Search grounding are reported separately.
function failure(e) {
  if (e.code === "NO_MATCH") return "No confirmed live price was found.";
  if (e.service === "tavily") {
    if (e.status === 401 || e.status === 403) return "Live price search is not set up correctly (the Tavily key was rejected).";
    if (e.status === 429) return "Live price search is receiving too many requests. Try again in a minute.";
    if (e.status === 432 || e.status === 433) return "Live price search has reached its Tavily plan usage limit.";
    if (e.status === 434) return "Live price search is at capacity. Try again shortly.";
    if (e.name === "TimeoutError") return "Live price search timed out.";
    return "Live price search is temporarily unavailable.";
  }
  if (e.service === "reader") return "Pharmacy pages were found but could not be read just now. Try again shortly.";
  if (e.status === 429 || /RESOURCE_EXHAUSTED/.test(e.message)) return "Google live search has reached its usage limit.";
  return "Live price lookup is temporarily unavailable.";
}

module.exports = { spelling, compositionKey, localGroup, liveLookup, tavilyLookup, lookup, enabled, failure, EPHEMERAL };
