const test = require("node:test"),
  assert = require("node:assert/strict"),
  { Readable } = require("node:stream");
const { normalise, toWrite, jsonArray, importRows } = require("../services/importers");
const cat = require("../services/catalogue/catalogue");
const { run } = require("../services/audit/audit");
const row = { name: "Dolo 650 Tablet", "price(₹)": "30.91", Is_discontinued: "FALSE", manufacturer_name: "Micro", pack_size_label: "strip of 15 tablets", short_composition1: "Paracetamol (650mg)" };
const pmbi = { "Generic Name": "Paracetamol Tablets IP 650 mg", "Unit Size": "10's", MRP: "10.00" };
test("community rows become snapshots in integer paise", () => {
  const w = toWrite(normalise(row, "JUNIORALIVE_GITHUB", "2026-01-01"));
  assert.deepEqual([w.model, w.set.pricePaise, w.set.count, w.set.matchKey], ["Product", 3091, 15, "paracetamol:650mg|tablet|"]);
  assert.equal(normalise({ ...row, "price(₹)": "-1" }, "KAGGLE_AZ", "2026-01-01"), null);
});
test("official rows become per-unit references; unclear packs are held back", () => {
  const w = toWrite(normalise(pmbi, "PMBI_JAN_AUSHADHI", "2026-01-01"));
  assert.deepEqual([w.model, w.set.data.price, w.set.data.unit], ["Rate", 1, "tablet"]);
  assert.equal(toWrite(normalise({ ...pmbi, "Unit Size": "box" }, "PMBI_JAN_AUSHADHI", "2026-01-01")), null);
});
test("JSON is streamed and dry runs write nothing", async () => {
  const text = JSON.stringify([row, { ...row, name: 'A "quoted } name' }]);
  const s = await importRows(jsonArray(Readable.from([text.slice(0, 25), text.slice(25)])), { source: "KAGGLE_AZ", date: "2026-01-01", dryRun: true });
  assert.deepEqual([s.read, s.valid, s.inserted], [2, 2, 0]);
});
test("only official rates are compared in an audit", () => {
  const { data } = toWrite(normalise(pmbi, "PMBI_JAN_AUSHADHI", "2026-01-01")).set;
  const original = cat.getRates;
  const referenceFor = (trustLevel) => {
    cat.getRates = () => [{ ...data, trustLevel }];
    const audit = { header: { date: "2026-06-01" }, items: [{ id: "1", name: "Paracetamol Tablets IP 650 mg", category: "Medicine", quantity: 10, rate: 5, total: 50, unit: "tablet", confidence: 1 }] };
    const result = run(audit, []);
    return (result?.items || audit.items)[0].reference?.price ?? null;
  };
  try {
    assert.equal(referenceFor("verified_official"), 1);
    assert.equal(referenceFor("community_snapshot"), null);
    assert.equal(referenceFor("demo"), null);
  } finally {
    cat.getRates = original;
  }
});
