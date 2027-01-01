const fs = require("node:fs"),
  path = require("node:path"),
  zlib = require("node:zlib");
const { parse } = require("csv-parse/sync");
const { norm, round, now } = require("../../utils/lib");
const { Product, Rate } = require("../../models/models");
const knowledge = require("../../data/knowledge.json");
const read = (file) => fs.readFileSync(path.join(__dirname, "../../data", file));
const gz = (file) => JSON.parse(zlib.gunzipSync(read(file + ".json.gz")));
const directory = gz("kendras"),
  pins = gz("pinPoints"),
  us = gz("source/us_oral_products"),
  cghs = gz("source/cghs_rates_2025"),
  nppa = require("../../data/nppaCeiling2026.json").rows;
const days = ["2026-10-25", "2026-11-16", "2026-12-03", "2026-12-21"];
const history = {},
  base = [];
// Common reading and typing slips for supply words. Medicine names are never rewritten.
const SLIPS = {
  canula: "cannula", cannual: "cannula", canulla: "cannula", cannulla: "cannula",
  razer: "razor", syrange: "syringe", syrinje: "syringe", bandege: "bandage", bandaid: "bandage",
  guaze: "gauze", guage: "gauge", cathetor: "catheter", cathether: "catheter", sergical: "surgical",
  fixater: "fixator", fixtor: "fixator", strile: "sterile", sterlie: "sterile", nebulisor: "nebulizer",
};
const fixSpelling = (s) =>
  String(s)
    .replace(/[a-z]+/gi, (w) => {
      const fixed = SLIPS[w.toLowerCase()];
      if (!fixed) return w;
      return w[0] === w[0].toUpperCase() ? fixed[0].toUpperCase() + fixed.slice(1) : fixed;
    })
    .replace(/\s+/g, " ")
    .trim();
const canonical = (s) =>
  norm(fixSpelling(s))
    .replace(/\bb\.\s*p\./g, " ")
    .replace(/(\d)\s+(mg|mcg|ml|iu|g|cm|mm)\b/g, "$1$2")
    .replace(/\b(ip|bp|usp|b\.p\.|and|hand|of)\b/g, " ")
    .replace(/\bi\.v\.?/g, "iv")
    .replace(/\b(pcm|acetaminophen)\b/g, "paracetamol")
    .replace(/\btab(s)?\b/g, "tablet")
    .replace(/\bcap(s)?\b/g, "capsule")
    .replace(/\b(tablet|glove|bandage|capsule|syringe|mask)s\b/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
const formKey = (s) => {
  const q = canonical(s);
  const m =
    q.match(/^([a-z ]+?) (tablet|capsule) (\d+(?:\.\d+)?(?:mg|mcg))$/) ||
    q.match(/^([a-z ]+?) (\d+(?:\.\d+)?(?:mg|mcg)) (tablet|capsule)$/);
  return m ? [m[1], ...[m[2], m[3]].sort()].join("|") : null;
};
const count = (s) =>
  +String(s).match(/^(\d+)\s*(?:'s|’s|tabs|caps|pcs|nos)/i)?.[1] ||
  (/^pair$/i.test(s) ? 1 : null);
for (const date of days) {
  for (const [, id, name, pack, p, group] of parse(
    read("source/janaushadhi_product_mrp_list_" + date + ".csv"),
    { bom: true, from_line: 2, skip_empty_lines: true, trim: true },
  )) {
    const price = +p > 0 ? +p : null,
      key = "ja-" + id;
    if (price) (history[key] ??= []).push({ date, price });
    if (date === days.at(-1))
      base.push({
        key,
        name,
        pack,
        count: count(pack),
        price,
        kind: group.includes("Consumables") ? "Supply" : "Medicine",
        group,
        date,
        source: "Jan Aushadhi snapshot",
        url: "https://janaushadhi.gov.in/product-portfolio/product-mrp-list",
      });
  }
}
for (const [name, ref] of [
  ["Dolo 650", "511"],
  ["Crocin 500", "23"],
  ["Pan 40", "212"],
]) {
  const generic = base.find((x) => x.key === "ja-" + ref);
  base.push({
    key: norm(name).replace(" ", "-"),
    name,
    kind: "Medicine",
    composition: generic.name,
    source: "Brand search guide · verify package",
    related: generic.key,
  });
}
const supplies = [
  ["glove", "Hand protection. Check material, size and sterile status."],
  ["bandage", "Supports a limb or secures a dressing depending on type."],
  ["syringe", "Measures and delivers fluids. Check capacity and needle type."],
  ["cannula", "A tube for medical access. Check the route and gauge."],
  ["gauze", "Wound dressing material. Check sterility and dimensions."],
  [
    "catheter",
    "Tube used to deliver or drain fluid. Check type and French size.",
  ],
  ["mask", "Protective or respiratory equipment. Match the intended use."],
  ["glucometer", "Measures blood glucose using compatible test strips."],
  ["oximeter", "Estimates blood oxygen saturation."],
  ["thermometer", "Measures temperature."],
];
for (const name of [
  "Nitrile examination gloves",
  "Latex examination gloves",
  "Surgical tape",
  "Elastic bandage",
  "Foley catheter",
  "Blood pressure monitor",
  "N95 mask",
  "Pulse oximeter",
  "Glucometer",
  "Nebulizer",
  "Knee implant",
  "Hip implant",
  "Coronary stent",
  "Intraocular lens",
  "Walker",
  "Orthopaedic support",
  "Wheelchair",
  "PPE kit",
  "IV set",
  "Urine bag",
  "Oxygen mask",
  "Surgical blade",
  "Suture",
  "Alcohol swab",
  "Glucometer test strips",
  "Digital thermometer",
  "Insulin pen needle",
  "Surgical cotton roll",
  "Razor",
])
  base.push({
    key: "guide-" + base.length,
    name,
    kind: "Supply",
    source: "Product guide · type only",
  });
const tokenMap = new Map();
for (const [k, v] of Object.entries(knowledge))
  for (const w of [
    v.chemicalName,
    ...(v.aliases || []),
    ...(v.exampleBrands || []),
  ].filter(Boolean))
    tokenMap.set(norm(w), k.replaceAll("+", " "));
// Historical brand labels stay out of both the active price index and the automatic audit rules.
const brandRows = zlib
  .gunzipSync(read("brands.tsv.gz"))
  .toString()
  .trimEnd()
  .split("\n");
const brandIds = new Map(),
  labels = [];
for (let n = 0; n < brandRows.length; n++) {
  const row = brandRows[n],
    first = row.indexOf("\t");
  brandIds.set(Number(row.slice(0, first)), n);
  labels.push(norm(row.slice(first + 1, row.indexOf("\t", first + 1))));
}
function brand(n) {
  if (n == null) return;
  const [id, name, maker, pack, composition = "", price = ""] = brandRows[n].split("\t");
  const single = composition.match(
    /^([a-z ]+)\s*\((\d+(?:\.\d+)?(?:mg|mcg))\)$/i,
  );
  const simple = name.match(/\b(tablet|capsule)$/i);
  const form =
    single &&
    simple &&
    !/\b(sr|er|cr|xr|mr|dr|od|ec|dt|md|dispersible|chewable|delayed|extended|release|retard|plus)\b/i.test(
      name,
    )
      ? formKey(single[1] + " " + single[2] + " " + simple[1])
      : null;
  const units = +pack.match(/(?:strip|bottle) of (\d+) (?:tablet|capsule)/i)?.[1] || null;
  return {
    count: units,
    key: "brand-" + id,
    kind: "Medicine",
    name,
    maker,
    pack,
    composition,
    form,
    archived: true,
    historicalPrice: price ? Number(price) : null,
    source: "Historical brand listing · check current label",
  };
}
function lowerBound(q) {
  let i = 0,
    j = labels.length;
  while (i < j) {
    const mid = (i + j) >>> 1;
    if (labels[mid] < q) i = mid + 1;
    else j = mid;
  }
  return i;
}
function brandExact(s) {
  const q = norm(s),
    i = lowerBound(q);
  return labels[i] === q && labels[i + 1] !== q ? brand(i) : undefined;
}
function brandSearch(s, limit) {
  const q = norm(s),
    out = [];
  if (q.length < 3) return out;
  for (
    let i = lowerBound(q);
    i < labels.length && labels[i].startsWith(q) && out.length < limit;
    i++
  )
    out.push(brand(i));
  if (!out.length && q.length >= 5) {
    for (let i = 0; i < labels.length && out.length < limit; i++)
      if (labels[i].includes(q)) out.push(brand(i));
  }
  return out;
}
class Catalogue extends Map {
  get(key) {
    return typeof key === "string" && /^brand-\d+$/.test(key)
      ? brand(brandIds.get(+key.slice(6)))
      : super.get(key);
  }
  has(key) {
    return !!this.get(key);
  }
}
const all = new Catalogue(),
  exact = new Map(),
  forms = new Map();
let rates = [];
function index(p) {
  const q = canonical(p.composition || p.name),
    form = formKey(q);
  const info = form && knowledge[form.split("|")[0]];
  const item = {
    ...p,
    form,
    search: canonical(
      [
        p.name,
        p.composition,
        p.maker,
        p.barcode,
        p.kind === "Medicine" && info?.aliases?.join(" "),
        info?.chemicalName,
        info?.exampleBrands?.join(" "),
      ]
        .filter(Boolean)
        .join(" "),
    ),
  };
  all.set(p.key, item);
  if (form && !p.related) {
    if (!forms.has(form)) forms.set(form, []);
    forms.get(form).push(item);
  }
  exact.set(canonical(p.name), item);
}
function reset(custom = []) {
  all.clear();
  forms.clear();
  exact.clear();
  for (const p of [...base, ...custom]) index(p);
}
reset();
async function refresh() {
  const [custom, r] = await Promise.all([
    // Imported snapshots stay in MongoDB and are searched there by index.
    Product.find({ active: true, trustLevel: { $nin: ["community_snapshot", "secondary_compiled"] } }).lean(),
    Rate.find().lean(),
  ]);
  reset(custom);
  rates = r.map((x) => x.data);
}
function resolve(s) {
  const q = canonical(s);
  return exact.get(q) || forms.get(formKey(q))?.[0] || brandExact(s);
}
function search(raw, limit = 24) {
  let q = canonical(raw)
    .replace(/^ors\b/, "oral rehydration")
    .replace(/^bp (monitor|machine)$/, "blood pressure monitor")
    .replace("venflon", "cannula");
  q = q.replace(/\bsize (?=\d)/g, "").replace(/^dolo650$/, "dolo 650");
  const exactProduct = exact.get(q);
  if (exactProduct?.related)
    return [exactProduct, all.get(exactProduct.related)].filter(Boolean);
  const alias = exactProduct ? null : tokenMap.get(norm(raw));
  const words = (alias || q).split(" ").filter(Boolean);
  if (!words.length) return [];
  const ranked = [];
  for (const p of all.values()) {
    const name = canonical(p.name);
    if (p.barcode && norm(raw) === norm(p.barcode)) return [p];
    if (
      words.some(
        (w) =>
          /^\d+(\.\d+)?(mg|mcg|g|ml|cm|mm|iu)?$/.test(w) &&
          !canonical(p.name + " " + (p.composition || ""))
            .split(" ")
            .some(
              (t) => t === w || t.replace(/(mg|mcg|g|ml|cm|mm|iu)$/, "") === w,
            ),
      )
    )
      continue;

    if (q.includes("non sterile") && !name.includes("non sterile")) continue;
    if (
      q.includes("sterile") &&
      !q.includes("non sterile") &&
      name.includes("non sterile")
    )
      continue;

    if (
      words.length === 1 &&
      words[0].length < 4 &&
      !p.search.split(" ").some((t) => t.startsWith(words[0]))
    )
      continue;
    if (!words.every((w) => p.search.includes(w)) && !p.search.includes(q))
      continue;
    const score =
      (p.form && words.every((w) => name.includes(w)) ? 450 : 0) +
      (name === q ? 1000 : name.startsWith(q) ? 300 : 0) +
      (words.every((w) => name.includes(w)) ? 100 : 0) +
      (p.price ? 10 : 0) -
      name.length / 10;
    ranked.push({ p, score });
  }
  const local = ranked
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.p);
  const more = brandSearch(raw, limit);
  const front =
    more.length &&
    norm(more[0].name).startsWith(norm(raw)) &&
    (!local[0] || !canonical(local[0].name).startsWith(q))
      ? 0
      : Math.min(4, local.length);
  return [
    ...local.slice(0, front),
    ...more.slice(0, Math.max(2, limit - local.length)),
    ...local.slice(front),
  ].slice(0, limit);
}
const tokens = (s) =>
  canonical(s)
    .replace(/^ors\b/, "oral rehydration")
    .replace(/(\d)(mg|mcg)\b/g, "$1")
    .split(" ")
    .filter(Boolean);
// Every typed word must be a whole word of the product, so "ORS" never means "Orsacot".
function wordsMatch(query, p, prefix = false) {
  const have = tokens(`${p.name} ${p.composition || ""} ${p.search || ""}`);
  return tokens(query).every((t) => have.some((h) => h === t || (prefix && t.length > 3 && h.startsWith(t))));
}
// One letter added, dropped or swapped.
function oneEdit(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (a[i] === b[i]) i++;
  return a.slice(i + (a.length >= b.length)) === b.slice(i + (b.length >= a.length));
}
// Brand names spelt almost like the one read, ignoring spaces.
function nearNames(name, limit = 4) {
  const q = norm(name).replace(/ /g, ""),
    out = [];
  if (q.length < 5) return out;
  for (let n = 0; n < labels.length && out.length < limit; n++) {
    if (labels[n][0] !== q[0]) continue;
    const words = labels[n].split(" ");
    if (oneEdit(q, words[0]) || (words[1] && oneEdit(q, words[0] + words[1]))) out.push(brand(n));
  }
  return out;
}
function guidesFor(text = "") {
  return text.split("+").map((part) => {
    const name = norm(part.replace(/\(.*?\)|\b\d+(\.\d+)?\s*(mg|mcg|g|ml|iu)\b|%/gi, " "));
    const hit = Object.entries(knowledge).find(([k, v]) =>
      [k, v.genericName, ...(v.aliases || [])].some((a) => a && norm(a) === name));
    return hit && { name: hit[1].genericName || hit[0], uses: hit[1].uses, sideEffects: hit[1].sideEffects, warnings: hit[1].warnings };
  }).filter(Boolean);
}
function profile(p) {
  const info = p.form ? knowledge[p.form.split("|")[0]] : null;
  const usa = p.form
    ? us
        .filter((r) => formKey(r[5] + " " + r[6] + " " + r[7]) === p.form)
        .slice(0, 3)
    : [];
  const ceilings = p.form
    ? nppa.filter(
        (r) =>
          !r.revised && r.verified && formKey(r.drug + " " + r.form) === p.form,
      )
    : [];
  const related = p.related
    ? [all.get(p.related)]
    : p.form
      ? forms.get(p.form)
      : [];
  const offers = rates.filter(
    (x) =>
      x.type === "offer" &&
      x.product === p.key &&
      x.date <= now() &&
      x.until >= now(),
  );
  return {
    ...p,
    info,
    ingredientGuides: info || p.kind !== "Medicine" ? [] : guidesFor(p.composition || p.name),
    usa,
    ceilings,
    purpose:
      p.details?.purpose ||
      supplies.find(([w]) => p.name.toLowerCase().includes(w))?.[1],
    history: history[p.key] || [],
    offers,
    related: (related || []).filter((x) => x && x.key !== p.key),
  };
}
const distance = (a, b) =>
  Math.round(
    1110 *
      Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((a[0] * Math.PI) / 180)),
  ) / 10;
function nearby(q, coords) {
  const pt = coords || pins[q],
    result = [];
  for (const [code, state, city, pin, address] of directory.rows) {
    const km = pt && pins[pin] ? distance(pt, pins[pin]) : null;
    if (
      q === pin ||
      (!pt && q.length > 2 && norm(city + " " + address).includes(norm(q))) ||
      (km != null && km <= 15)
    )
      result.push({ code, city, state, pin, address, km });
  }
  return {
    date: directory.asOf,
    stores: result.sort((a, b) => (a.km ?? 99) - (b.km ?? 99)).slice(0, 12),
  };
}
function quote(p, n) {
  if (!p?.price || !p.count || !Number.isInteger(n) || n <= 0) return null;
  const packs = Math.ceil(n / p.count);
  return {
    packs,
    cost: round(packs * p.price),
    unit: round(p.price / p.count),
  };
}
// Scans raw brand rows (id, name, maker, pack, composition) without building them all.
function brandsWhere(test, limit = 3000) {
  const found = [];
  for (let n = 0; n < brandRows.length && found.length < limit; n++)
    if (test(brandRows[n].toLowerCase().split("\t"))) found.push(brand(n));
  return found;
}
module.exports = {
  fixSpelling,
  tokens,
  wordsMatch,
  nearNames,
  brandsWhere,
  all,
  brandCount: brandRows.length,
  resolve,
  canonical,
  formKey,
  search,
  profile,
  nearby,
  quote,
  refresh,
  history,
  knowledge,
  directory,
  us,
  cghs,
  nppa,
  getRates: () => rates,
};
