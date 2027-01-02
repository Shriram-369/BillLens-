// Imported price datasets as choices in the Prescription Cost Estimator.
// Official records come first. A brand is never swapped for a generic: only a
// record matching the written name and every written strength is preselected.
const mongoose = require("mongoose");
const { Product, Rate } = require("../../models/models");
const cat = require("../catalogue/catalogue");
const { sameStrength } = require("../catalogue/match");
const { corrections } = require("./vocabulary");

const RANK = { verified_official: 0, secondary_compiled: 1, community_snapshot: 2 };
const LABEL = (trust) => (trust === "verified_official" ? "Verified Official" : "Catalogue snapshot");
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9.%+]+/g, " ").trim();
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ready = () => mongoose.connection.readyState === 1;
const isOld = (date) => !date || Date.now() - new Date(date).getTime() > 366 * 86400000;

const choice = (x) => ({
  key: "db:" + x.key,
  name: x.name,
  trustLevel: x.trustLevel,
  trust: LABEL(x.trustLevel),
  pack: x.pack || "",
  composition: x.composition || "",
  count: x.packQuantity || null,
  priced: !!x.pricePaise,
  source: x.sourceName,
  date: x.sourceDate ? new Date(x.sourceDate).toISOString().slice(0, 10) : "",
});
// Trust shown for the bundled catalogue: Jan Aushadhi and admin records are dated sources.
const labelled = (p) => ({ ...p, trust: /^(ja-|custom-)/.test(p.key) ? "Verified Official" : "Catalogue snapshot" });

async function records(name) {
  if (!ready()) return [];
  const first = norm(name).split(" ")[0];
  if (!first || first.length < 3) return [];
  const prefix = new RegExp("^" + escape(first) + "([^a-z]|$)");
  const filter = (trust) => ({
    trustLevel: trust,
    isDiscontinued: { $ne: true },
    $or: [{ normalizedName: prefix }, { normalizedComposition: prefix }],
  });
  const snapshots = { $in: ["secondary_compiled", "community_snapshot"] };
  const [official, named] = await Promise.all([
    Rate.find(filter("verified_official")).limit(200).lean().maxTimeMS(4000),
    Product.find(filter(snapshots)).limit(400).lean().maxTimeMS(4000),
  ]);
  return [...official, ...named];
}

// Every written word and strength must be on the record, in the same dosage form.
function fits(row, name, x) {
  const product = { name: x.name, composition: x.composition };
  const words = norm(name).split(" ").filter((w) => !/^(\d|mg$|mcg$|ml$|tab|cap)/.test(w));
  const have = norm(`${x.name} ${x.composition || ""}`).split(" ");
  if (!words.every((w) => have.includes(w))) return false;
  if (!sameStrength(row, product)) return false;
  const form = /cap/i.test(row.form) ? "capsule" : /tab/i.test(row.form) ? "tablet" : "";
  return !form || !x.form || x.form === form;
}
// The record's own name is the one written, give or take the form and unit size.
const bare = (s) => norm(s).replace(/(\d) (mg|mcg|ml|g)\b/g, "$1$2").split(" ").filter((w) => !/^(tablets?|capsules?|ip|bp|strip)$/.test(w)).join(" ").replace(/(\d)(mg|mcg)\b/g, "$1");
const exactName = (name, x) => bare(x.name) === bare(name);

async function enrich(row, found, load = records, respell = load === records ? corrections : async () => []) {
  found.choices = found.choices.map(labelled);
  if (found.type !== "Medicine" || (load === records && !ready())) return found;
  const name = cat.fixSpelling(row.name);
  const hits = (await load(name))
    .filter((x) => fits(row, name, x))
    .sort((a, b) => RANK[a.trustLevel] - RANK[b.trustLevel] || exactName(name, b) - exactName(name, a) || a.name.length - b.name.length);
  if (!hits.length) return found.key ? found : misspelt(row, found, name, load, respell);
  // Room for both kinds, so a long run of one cannot hide the other.
  const official = hits.filter((x) => x.trustLevel === "verified_official").slice(0, 4),
    others = hits.filter((x) => x.trustLevel !== "verified_official").slice(0, 4);
  const extra = [...official, ...others].map(choice);
  // The same record in the bundled catalogue is listed once, as the imported one.
  const twin = (p) => extra.find((c) => c.trust === p.trust && bare(c.name) === bare(p.name));
  const replaced = found.choices.find((p) => p.key === found.key && twin(p));
  const choices = [...extra, ...found.choices.filter((p) => !twin(p))].sort((a, b) => (a.trust !== "Verified Official") - (b.trust !== "Verified Official"));
  let key = replaced ? twin(replaced).key : found.key;
  if (!row.unclear) {
    // A strength must be written before a dataset record is picked without the user.
    const picked = row.strength || /\d/.test(name) ? [...official, ...others].find((x) => exactName(name, x)) : null;
    const current = cat.all.get(key);
    const keep = key.startsWith("ja-") || (current?.price && picked?.trustLevel !== "verified_official");
    if (picked && !keep) key = "db:" + picked.key;
  }
  return { ...found, key, choices };
}

// A misspelt name: records under the closest spellings are offered, never chosen.
async function misspelt(row, found, name, load, respell) {
  const q = norm(name);
  if (cat.search(q, 3).some((p) => cat.wordsMatch(q, p, true))) return found;
  const options = await respell(q).catch((e) => (console.error("[spelling]", e.message), []));
  const offered = [], spellings = [];
  for (const option of options) {
    const hits = (await load(option))
      .filter((x) => fits(row, option, x))
      .sort((a, b) => RANK[a.trustLevel] - RANK[b.trustLevel] || a.name.length - b.name.length);
    if (!hits.length) continue;
    offered.push(...hits.slice(0, 3).map(choice));
    spellings.push(option);
  }
  if (!offered.length) return found;
  const listed = new Set(offered.map((c) => c.key));
  return { ...found, key: "", choices: [...offered, ...found.choices.filter((c) => !listed.has(c.key))], suggestion: spellings.join(" / ") };
}

// Cost of a chosen dataset record, with the Jan Aushadhi price for the same composition.
async function estimate(id, quantity) {
  if (!ready()) return null;
  const key = id.slice(3);
  const x = (await Rate.findOne({ key, trustLevel: "verified_official" }).lean()) || (await Product.findOne({ key }).lean());
  if (!x || !x.pricePaise) return null;
  const quote = (r) => cat.quote({ price: r.pricePaise / 100, count: r.packQuantity }, quantity);
  let generic = null;
  if (x.matchKey && x.sourceName !== "PMBI_JAN_AUSHADHI") {
    const jan = await Rate.find({ trustLevel: "verified_official", sourceName: "PMBI_JAN_AUSHADHI", matchKey: x.matchKey }).limit(10).lean();
    generic = jan.map(quote).filter(Boolean).sort((a, b) => a.cost - b.cost)[0]?.cost ?? null;
  }
  return {
    ...quote(x),
    name: x.name,
    pack: x.pack || "",
    unitPack: x.packQuantity || null,
    jan: x.sourceName === "PMBI_JAN_AUSHADHI",
    generic,
    branded: null,
    brandedOld: false,
    trust: LABEL(x.trustLevel),
    date: x.sourceDate ? new Date(x.sourceDate).toISOString().slice(0, 10) : "",
    old: isOld(x.sourceDate),
    ceiling: !!x.isCeilingPrice,
    offers: [],
    purpose: "",
  };
}
module.exports = { enrich, estimate, fits, exactName, records, choice };
