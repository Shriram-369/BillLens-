const test = require("node:test"),
  assert = require("node:assert/strict");
const { price, sameProduct } = require("../services/catalogue/estimatorLive");
const related = require("../services/importers/related");

const web = (results) => async () => ({ ok: true, json: async () => ({ results }) });
const page = (url, title, body) => ({ url, title, raw_content: title + " " + body });

test("a web price is taken only from the written product", () => {
  const row = { name: "Urimax TR", strength: "", form: "Tab" };
  assert.equal(sameProduct(row, "Urimax TR Tablet"), true);
  assert.equal(sameProduct(row, "Urimax-TR"), true);
  assert.equal(sameProduct(row, "Urimax 0.4 Capsule MR"), false);
  assert.equal(sameProduct(row, "Urimax TR Syrup"), false);
  assert.equal(sameProduct({ name: "Dytor" }, "Dytor Plus 10 Tablet"), false);
  assert.equal(sameProduct({ name: "Dytor", strength: "10 mg" }, "Dytor 20 Tablet"), false);
  assert.equal(sameProduct({ name: "Dytor", strength: "10 mg" }, "Dytor 10 Tablet"), true);
});

test("the first matching pharmacy page gives the price and pack", async (t) => {
  t.mock.method(console, "log", () => {});
  const get = web([
    page("https://www.1mg.com/drugs/zz-plus", "Zzvit Plus Tablet", "MRP ₹999"),
    page("https://www.1mg.com/drugs/zz", "Zzvit Tablet: Buy strip of 15 tablets at best price | 1mg", "MRP ₹105"),
  ]);
  const found = await price({ name: "Zzvit", strength: "", form: "Tab" }, get);
  assert.deepEqual([found.price, found.units, found.merchant, found.url], [105, 15, "1mg", "https://www.1mg.com/drugs/zz"]);
  assert.equal(await price({ name: "Nothing Here", strength: "", form: "" }, get), null);
});

test("related products are marked and none is selected", async () => {
  const none = { key: "", type: "Medicine", choices: [] };
  const found = await related(none, "Urimax TR", async () => []);
  assert.equal(found.key, "");
  assert.ok(found.choices.length && found.choices.every((c) => c.related && /^urimax/i.test(c.name)));
  const picked = { key: "x", type: "Medicine", choices: [] };
  assert.equal(await related(picked, "Urimax TR"), picked);
});

test("a supply gets a price range across listings, in any brand", async (t) => {
  t.mock.method(console, "log", () => {});
  const get = web([
    page("https://www.1mg.com/otc/a", "Dignity Underpads 10s", "MRP ₹250"),
    page("https://pharmeasy.in/p/b", "Friends Under Pad Large", "MRP ₹420"),
    page("https://www.netmeds.com/p/c", "Adult Diaper", "MRP ₹999"),
  ]);
  const found = await price({ name: "under pad", strength: "", form: "", type: "Supply" }, get);
  assert.deepEqual([found.price, found.high, found.listings, found.units], [250, 420, 2, null]);
  // A written gauge must be on the listing.
  const gauge = web([page("https://www.1mg.com/otc/n", "Zz IV Cannula 22G", "MRP ₹40")]);
  assert.equal(await price({ name: "IV Cannula", strength: "20G", form: "", type: "Supply" }, gauge), null);
});

test("a broad supply name selects the closest priced record and says so", () => {
  const { match } = require("../services/catalogue/match");
  for (const name of ["IV Cannula", "Diaper"]) {
    const found = match({ name, strength: "", form: "", dose: "" });
    assert.ok(found.key && found.auto, name);
    assert.doesNotMatch(found.choices.find((c) => c.key === found.key).name, /fixator/i);
  }
  const medicine = match({ name: "Ery Fix", strength: "", form: "", dose: "" });
  assert.equal(medicine.key, "");
});

test("slashes from an uncertain reading are cleaned before searching", () => {
  const { cleanName } = require("../services/catalogue/estimatorLive");
  assert.equal(cleanName("Dailyshore / methylcal /"), "Dailyshore");
  assert.equal(cleanName("Dailyshore/methylcal"), "Dailyshore");
  assert.equal(cleanName("I/V Cannula"), "IV Cannula");
  assert.equal(cleanName("Thyronorm"), "Thyronorm");
});

test("a medicine with no written strength starts on the same name only", () => {
  const { match } = require("../services/catalogue/match"), { closest } = require("../services/catalogue/estimatorLive");
  const run = (row) => closest(row, match({ dose: "", form: "", strength: "", ...row }));
  const found = run({ name: "Thyronorm" });
  assert.match(found.key && found.choices.find((c) => c.key === found.key).name, /^Thyronorm /);
  assert.ok(found.auto);
  assert.equal(run({ name: "Thyronorm", unclear: true }).key, "");
  assert.equal(run({ name: "Ery Fix" }).key, "");
  const choice = (name) => ({ key: name, name, price: 10, count: 10 });
  assert.equal(closest({ name: "Dytor", strength: "", form: "" }, { type: "Medicine", key: "", choices: [choice("Dytor Plus 10 Tablet")] }).key, "");
});
