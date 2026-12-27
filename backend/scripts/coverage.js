const cat = require("../services/catalogue/catalogue");
const all = [...cat.all.values()];
const count = (fn) => all.filter(fn).length;
console.table({
  historicalBrands: cat.brandCount,
  catalogue: all.length,
  medicines: count((x) => x.kind === "Medicine"),
  supplies: count((x) => x.kind === "Supply"),
  priced: count((x) => x.price > 0),
  pricedSupplies: count((x) => x.price > 0 && x.kind === "Supply"),
  packCountAndPrice: count((x) => x.price && x.count),
  simpleOralForm: count((x) => x.form),
  ingredientGuides: Object.keys(cat.knowledge).length,
  matchingGuide: count((x) => x.form && cat.knowledge[x.form.split("|")[0]]),
  outlets: cat.directory.rows.length,
  cghsCodes: cat.cghs.length,
  nppaRecords: cat.nppa.length,
  usRecords: cat.us.length,
});
