// Indexed MongoDB lookup over imported datasets. Official records come first.
const { Product, Rate } = require("../../models/models");
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9.%+]+/g, " ").trim();

async function localSearch(query) {
  const q = norm(query);
  if (q.length < 2) return { results: [], generics: [] };
  const prefix = new RegExp("^" + q.replace(/[.+]/g, "\\$&"));
  const find = (Model, trust, extra) => Model.find({ trustLevel: trust, ...extra }).limit(15).lean().maxTimeMS(4000);
  const snapshots = ["community_snapshot", "secondary_compiled"];
  const [official, named] = await Promise.all([
    find(Rate, "verified_official", { $or: [{ normalizedName: prefix }, { normalizedComposition: prefix }] }),
    find(Product, { $in: snapshots }, { normalizedName: prefix, isDiscontinued: { $ne: true } }),
  ]);
  const community = named.length ? named : await find(Product, { $in: snapshots }, { normalizedComposition: prefix, isDiscontinued: { $ne: true } });
  // Brand to salt: official generics with the identical composition, strength and form.
  const keys = [...new Set(community.slice(0, 3).map((x) => x.matchKey).filter(Boolean))];
  const generics = keys.length ? await find(Rate, "verified_official", { matchKey: { $in: keys.slice(0, 1) }, sourceName: "PMBI_JAN_AUSHADHI" }) : [];
  const view = (x) => ({ key: x.key, name: x.name, composition: x.composition, manufacturer: x.maker, pack: x.pack, mrp: x.pricePaise / 100, trustLevel: x.trustLevel, source: x.sourceName, date: x.sourceDate?.toISOString().slice(0, 10), ceiling: !!x.isCeilingPrice });
  return { results: [...official, ...community].map(view), generics: generics.map(view) };
}
module.exports = localSearch;
