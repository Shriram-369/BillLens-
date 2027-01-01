// Normalises each dataset into one shape. Trust level is fixed by the source,
// so a community file cannot be imported as an official price.
const fs = require("node:fs");
const crypto = require("node:crypto");
const { parse } = require("csv-parse");
const { compositionKey } = require("../catalogue/medicalIntelligenceService");

const SOURCES = {
  PMBI_JAN_AUSHADHI: "verified_official",
  NPPA_COMPENDIUM: "verified_official",
  NPPA_THERAPEUTIC: "verified_official",
  JUNIORALIVE_GITHUB: "community_snapshot",
  KAGGLE_AZ: "community_snapshot",
  KAGGLE_1MG: "community_snapshot",
  KAGGLE_ALL_INDIA: "community_snapshot",
  JANAUSHADHILIST_COMPILED: "secondary_compiled",
  DEMO: "demo",
};
const COLUMNS = {
  name: ["name", "brandname", "medicinename", "productname", "drugname", "genericname", "formulation", "medicine"],
  generic: ["genericname", "generic", "saltname"],
  composition: ["composition", "salt", "saltcomposition", "shortcomposition", "formulation"],
  price: ["ceilingprice", "price", "mrp", "priceinr", "pricers", "mrprs"],
  pack: ["packsizelabel", "packsize", "unitsize", "packaging", "pack", "unit", "units"],
  maker: ["manufacturername", "manufacturer", "company", "marketer"],
  form: ["dosageform", "form"],
  strength: ["strength"],
  category: ["category", "groupname"],
  therapeutic: ["therapeuticcategory", "therapeuticclass"],
  discontinued: ["isdiscontinued", "discontinued"],
};
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9.%+]+/g, " ").trim();
const clean = (k) => k.toLowerCase().replace(/\(.*?\)|[^a-z0-9]/g, "");

function normalise(raw, source, date) {
  const trustLevel = SOURCES[source];
  const r = Object.fromEntries(Object.entries(raw).map(([k, v]) => [clean(k), String(v ?? "").trim()]));
  const get = (f) => COLUMNS[f].map((k) => r[k]).find(Boolean) || "";
  const name = get("name");
  const rupees = Number(get("price").replace(/[₹,]|rs\.?|inr/gi, "").trim());
  const pricePaise = Math.round(rupees * 100);
  if (!name || !(pricePaise > 0 && pricePaise < 1e10)) return null;
  const composition = [r.shortcomposition1, r.shortcomposition2].filter(Boolean).join(" + ") || get("composition");
  const pack = get("pack");
  const form = (get("form") || `${name} ${pack}`).match(/tablet|capsule|syrup|suspension|injection|cream|ointment|gel|drops|inhaler|glove|syringe|cannula|bandage/i)?.[0].toLowerCase() || "";
  // "10's", "strip of 15 tablets" and "1 Tablet" are countable; "60 ml bottle" is one bottle.
  const count = +pack.match(/(\d+)\s*(?:'s|’s|tablets?|capsules?|tabs?|caps?\b|pairs?|pieces?)/i)?.[1] || (/\b(ml|g|gm)\b/i.test(pack) ? 1 : 0);
  const strength = get("strength") || (`${name} ${composition}`.match(/\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)/i)?.[0] ?? "");
  const ceiling = source.startsWith("NPPA");
  const identity = [source, norm(name), norm(composition), norm(strength), form, norm(pack), norm(get("maker"))].join("|");
  const matchKey = compositionKey({ name: `${name} ${form}`, composition, pack }) || "";
  return {
    key: source.toLowerCase() + ":" + crypto.createHash("sha1").update(identity).digest("hex").slice(0, 20),
    name, genericName: get("generic"), composition, maker: get("maker"), pack, strength, form,
    category: get("category"), therapeuticCategory: get("therapeutic"),
    pricePaise, packQuantity: count, packUnit: form, matchKey,
    normalizedName: norm(name), normalizedComposition: norm(composition), manufacturer: get("maker"),
    searchKeywords: [...new Set(norm(`${name} ${composition}`).split(" "))],
    trustLevel, sourceName: source, sourceDate: new Date(date), effectiveDate: date,
    isCeilingPrice: ceiling,
    isDiscontinued: /^(true|yes|1)$/i.test(get("discontinued")),
    needsReview: !count,
  };
}

// Official rows become per-unit audit references; other rows become search snapshots.
function toWrite(d) {
  const { needsReview, effectiveDate, ...doc } = d;
  if (d.trustLevel !== "verified_official")
    return { model: "Product", filter: { key: d.key }, set: { ...doc, price: d.pricePaise / 100, count: d.packQuantity || null, kind: "Medicine", source: d.sourceName, date: effectiveDate, active: !d.isDiscontinued } };
  if (needsReview || !d.packUnit) return null;
  const until = new Date(d.sourceDate);
  until.setUTCFullYear(until.getUTCFullYear() + 1);
  const data = { key: d.key, type: "reference", name: d.name, unit: d.packUnit, scope: "", date: effectiveDate, until: until.toISOString().slice(0, 10), source: d.sourceName, price: Math.round(d.pricePaise / d.packQuantity) / 100, matchKey: d.matchKey, trustLevel: d.trustLevel, isCeilingPrice: d.isCeilingPrice };
  return { model: "Rate", filter: { key: d.key }, set: { ...doc, effectiveDate: d.sourceDate, data } };
}

// Streams a JSON array of objects without loading the whole file.
async function* jsonArray(stream) {
  let depth = 0, inString = false, escaped = false, buffer = "";
  for await (const chunk of stream.setEncoding("utf8"))
    for (const c of chunk) {
      if (depth) buffer += c;
      if (inString) {
        if (escaped) escaped = false;
        else if (c === "\\") escaped = true;
        else if (c === '"') inString = false;
      } else if (c === '"') inString = true;
      else if (c === "{") { if (!depth++) buffer = c; }
      else if (c === "}" && !--depth) yield JSON.parse(buffer);
    }
}
const readRows = (file) =>
  /\.json$/i.test(file)
    ? jsonArray(fs.createReadStream(file))
    : fs.createReadStream(file).pipe(parse({ columns: true, bom: true, skip_empty_lines: true, relax_column_count: true }));

async function importRows(rows, { source, date, dryRun = false, batch = 1000, onReview }) {
  if (!SOURCES[source]) throw Error("Unknown source. Use one of: " + Object.keys(SOURCES).join(", "));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "") || Number.isNaN(Date.parse(date))) throw Error("Give the dataset date as YYYY-MM-DD.");
  const db = require("../../models/models");
  const summary = { read: 0, valid: 0, inserted: 0, updated: 0, skipped: 0, needsReview: 0, errors: 0, preview: [] };
  let ops = { Product: [], Rate: [] };
  const flush = async (model) => {
    const list = ops[model];
    ops[model] = [];
    if (!list.length) return;
    let result;
    try {
      result = await db[model].bulkWrite(list, { ordered: false });
    } catch (e) {
      if (!e.result) throw e;
      result = e.result;
      summary.errors += e.writeErrors?.length || 1;
    }
    summary.inserted += result.upsertedCount || 0;
    summary.updated += result.matchedCount || 0;
  };
  for await (const raw of rows) {
    summary.read++;
    const d = normalise(raw, source, date);
    if (!d) { summary.skipped++; continue; }
    const write = toWrite(d);
    if (!write) { summary.needsReview++; onReview?.(raw); continue; }
    summary.valid++;
    if (summary.preview.length < 5) summary.preview.push(d);
    if (dryRun) continue;
    ops[write.model].push({ updateOne: { filter: write.filter, update: { $set: write.set }, upsert: true } });
    if (ops[write.model].length >= batch) await flush(write.model);
  }
  await flush("Product");
  await flush("Rate");
  return summary;
}
module.exports = { SOURCES, normalise, toWrite, readRows, jsonArray, importRows };
