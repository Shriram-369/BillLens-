const test = require("node:test");
const assert = require("node:assert/strict");
const { enrich } = require("../services/importers/estimator");
const { match } = require("../services/catalogue/match");
const { sources } = require("../services/catalogue/tavilyLookup");
const translate = require("../services/gemini/translate");
const consent = require("../utils/consent");

const record = (key, name, trustLevel, extra = {}) => ({ key, name, trustLevel, composition: "", sourceName: "X", sourceDate: new Date(), ...extra });
const load = (list) => async () => list;
const row = (name, strength) => ({ name, strength, form: "Tab", dose: "1-0-1", unclear: false });

test("dataset choices are labelled, official first", async () => {
  const list = [
    record("c1", "Zerodol 100 Tablet", "community_snapshot", { composition: "Aceclofenac (100mg)" }),
    record("o1", "Aceclofenac Tablets IP 100 mg", "verified_official"),
  ];
  const generic = row("Aceclofenac 100mg", "100mg");
  const found = await enrich(generic, match(generic), load(list));
  assert.equal(found.choices[0].trust, "Verified Official");
  assert.ok(found.choices.some((c) => c.key === "db:c1" && c.trust === "Catalogue snapshot"));
  assert.equal(found.choices.every((c) => c.trust), true);
});

test("a written brand is never swapped for the official generic", async () => {
  const list = [
    record("o2", "Paracetamol Tablets IP 650 mg", "verified_official", { composition: "Paracetamol (650mg)" }),
    record("c2", "Zzpara 650 Tablet", "community_snapshot", { composition: "Paracetamol (650mg)" }),
  ];
  const brand = row("Zzpara 650mg", "650mg");
  const found = await enrich(brand, match(brand), load(list));
  assert.equal(found.key, "db:c2");
  // A different strength, or a hard-to-read row, preselects nothing.
  const other = row("Zzpara 500mg", "500mg");
  assert.equal((await enrich(other, match(other), load(list))).key, "");
  const unclear = { ...brand, unclear: true };
  assert.equal((await enrich(unclear, match(unclear), load(list))).key, "");
});

test("Additional sources lists Tavily results with the domain and a short snippet", async (t) => {
  t.mock.method(console, "log", () => {});
  const get = async () => ({ ok: true, json: async () => ({ results: [
    { title: "Pan-D", url: "https://www.1mg.com/drugs/pan-d", content: "## [Pan-D](https://x) " + "capsule ".repeat(60) },
    { title: "Unsafe", url: "javascript:alert(1)", content: "" },
  ] }) });
  const list = await sources("Pan-D", get);
  assert.equal(list.length, 1);
  assert.equal(list[0].domain, "1mg.com");
  assert.ok(list[0].snippet.length <= 220 && list[0].snippet.startsWith("Pan-D"));
});

test("names are removed before translation and restored afterwards", async () => {
  let sent = "";
  const ask = async (prompt) => {
    sent = prompt;
    return { translations: JSON.parse(prompt.slice(prompt.indexOf("\n") + 1)).map((t) => "अनुवाद " + t) };
  };
  const text = "To: Sunrise Hospital\nPatient: Asha Patil\nAsha was billed ₹650 twice. Call 9876543210.";
  const [out] = await translate([text], "mr", ask, ["Asha Patil", "Sunrise Hospital"]);
  assert.doesNotMatch(sent, /Asha|Patil|Sunrise|9876543210/);
  assert.match(out, /Asha Patil/);
  assert.match(out, /9876543210/);
});

test("the consent gate applies only when switched on", () => {
  const req = (v) => ({ get: () => v });
  delete process.env.REQUIRE_AI_CONSENT;
  assert.equal(consent(req()), true);
  process.env.REQUIRE_AI_CONSENT = "true";
  assert.equal(consent(req()), false);
  assert.equal(consent(req("yes")), true);
  delete process.env.REQUIRE_AI_CONSENT;
});

test("a record also in the bundled catalogue is listed once", async () => {
  const generic = row("Paracetamol 500mg", "500mg");
  const base = match(generic);
  const name = base.choices[0].name;
  const found = await enrich(generic, { ...base, key: base.choices[0].key }, load([record("o3", name, "verified_official", { composition: "Paracetamol (500mg)" })]));
  assert.equal(found.choices.filter((c) => c.name === name).length, 1);
  assert.equal(found.key, "db:o3");
});
