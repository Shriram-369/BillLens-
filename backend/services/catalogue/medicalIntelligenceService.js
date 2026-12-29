// Local composition matching, plus a live web lookup that is shown but never stored:
// Google's terms do not allow caching or building a database from Search-grounded results.
const cat = require("./catalogue");
const ai = require("../gemini/ai");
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

function localGroup(query) {
  const wanted = String(query).toLowerCase().trim();
  // The brand the person typed comes first; otherwise the best catalogue match.
  const first =
    (wanted.length > 2 && cat.brandsWhere((c) => c[1] === wanted || c[1].startsWith(wanted + " tablet") || c[1].startsWith(wanted + " capsule"), 3).find((p) => compositionKey(p))) ||
    cat.search(query, 10).find((p) => compositionKey(p));
  if (!first) return { primary: null, alternatives: [], needsLive: true };
  const key = compositionKey(first);
  const found = new Map();
  const [generic, strength] = key.split("|")[0].split(":");
  const squash = (s) => s.replace(/\s/g, "");
  const branded = cat.brandsWhere((c) => squash(c[4] || "").startsWith(`${generic}(${strength})`));
  for (const p of [...cat.search(generic, 200), ...branded])
    if (compositionKey(p) === key) found.set(p.key, row(p));
  const rows = [...found.values()].filter((r) => r.key !== first.key).sort((a, b) => (b.jan - a.jan) || ((a.perUnit ?? 1e9) - (b.perUnit ?? 1e9)));
  const current = [row(first), ...rows].filter((r) => r.mrp && !r.old).length;
  return { key, primary: row(first), alternatives: rows.slice(0, 8), needsLive: current < 3 };
}

const str = z.string().max(160).nullish().transform((v) => v || "");
const money = z.number().positive().max(1000000).nullish().catch(null);
const Item = z.object({ name: z.string().min(2).max(160), composition: str, form: str, pack: str, manufacturer: str, unitsPerPack: money, mrp: money });
const Reply = z.object({ primary: Item, alternatives: z.array(Item).max(10).catch([]), janAushadhi: Item.nullish().catch(null) });

const PROMPT = (q) => `Indian pharmaceutical market lookup for: ${JSON.stringify(q)}. Reply with JSON only:
{"primary":{"name","composition","form","pack","unitsPerPack","manufacturer","mrp"},"alternatives":[same shape, up to 3 popular Indian brands],"janAushadhi":same shape or null}
composition must be written as "Ingredient (650mg) + Ingredient (5mg)". Alternatives and janAushadhi (PMBJP) must have exactly the same ingredients, strengths, dosage form and release type. mrp is the Indian MRP in rupees for the pack as a number. Use null for anything your sources do not state. Never estimate a price.`;

async function liveLookup(query, local, ask = ai.ask) {
  const response = await ask(PROMPT(query), { search: true });
  const grounding = response.candidates?.[0]?.groundingMetadata;
  const sources = (grounding?.groundingChunks || []).map((c) => c.web).filter((w) => /^https:\/\//.test(w?.uri || ""));
  if (!sources.length) throw Error("No sources");
  const text = String(response.text);
  const data = Reply.parse(JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)));
  const key = compositionKey(data.primary);
  // A different strength from the local match or from the search text is rejected.
  const numbers = String(query).match(/\d+(?:\.\d+)?(?=\s*(?:mg|mcg)\b)/gi) || [];
  if (!key || (local?.key && local.key !== key) || !numbers.every((n) => key.includes(`:${n}m`))) throw Error("Uncertain match");
  const view = (x, jan = false) => ({
    ...row({ ...x, key: (jan ? "ja-live:" : "live:") + x.name, price: x.mrp, count: x.unitsPerPack }), live: true,
  });
  return {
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

module.exports = { compositionKey, localGroup, liveLookup };
