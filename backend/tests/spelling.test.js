const test = require("node:test");
const assert = require("node:assert/strict");
const { respell, build, distance } = require("../services/importers/vocabulary");
const { enrich } = require("../services/importers/estimator");
const { match } = require("../services/catalogue/match");

const words = build(["zzperol 100 tablet", "aceclofenac 100mg", "paracetamol 650mg", "amlodipine", "amlodac"]);

test("one slip in a medicine name is corrected", () => {
  assert.deepEqual(respell("zzperl 100mg", words), ["zzperol 100mg"]);
  assert.deepEqual(respell("aceclofanac", words), ["aceclofenac"]);
  assert.deepEqual(respell("paracetmaol 650mg", words), ["paracetamol 650mg"]);
  assert.equal(distance("amlodipine", "amlodipnie", 2), 1);
});

test("known, short, half-typed and unrelated words are left alone", () => {
  for (const q of ["paracetamol", "paracet", "abc 10", "tabletz zzzzzz"]) assert.deepEqual(respell(q, words), [], q);
});

test("the estimator offers a respelt record and does not select it", async () => {
  const record = { key: "c1", name: "Zzperol 100 Tablet", composition: "Aceclofenac (100mg)", trustLevel: "community_snapshot", sourceName: "X", sourceDate: new Date() };
  const load = async (name) => (name.startsWith("zzperol") ? [record] : []);
  const row = { name: "Zzperl 100mg", strength: "100mg", form: "Tab", dose: "1-0-1", unclear: false };
  const found = await enrich(row, match(row), load, async (q) => respell(q, words));
  assert.equal(found.key, "");
  assert.ok(found.choices.some((c) => c.key === "db:c1"));
  assert.match(found.suggestion, /zzperol/);
});
