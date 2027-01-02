// For a written name with no record of its own: products of the same brand,
// to look at. They are marked as different and are never selected.
const cat = require("../catalogue/catalogue");
const estimator = require("./estimator");

const squash = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

async function related(found, name, load = estimator.records) {
  if (found.key || found.type !== "Medicine" || found.choices.length) return found;
  const brand = String(name).toLowerCase().match(/[a-z]{4,}/)?.[0];
  if (!brand) return found;
  const same = (title) => squash(title).startsWith(brand);
  const whole = squash(name);
  // Names that differ only in spacing or hyphens come first.
  const order = (a, b) => squash(b.name).startsWith(whole) - squash(a.name).startsWith(whole) || a.name.length - b.name.length;
  const imported = (await load(brand).catch(() => [])).filter((x) => same(x.name)).map(estimator.choice);
  const listed = new Set(imported.map((c) => squash(c.name)));
  const bundled = cat
    .brandsWhere((c) => same(c[1]), 40)
    .filter((p) => !listed.has(squash(p.name)))
    .map((p) => ({ ...p, trust: "Catalogue snapshot" }));
  const choices = [...imported, ...bundled].sort(order).slice(0, 6).map((c) => ({ ...c, related: true }));
  return { ...found, choices };
}
module.exports = related;
