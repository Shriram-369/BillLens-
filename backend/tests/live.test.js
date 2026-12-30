const test = require("node:test"),
  assert = require("node:assert/strict");
const { compositionKey, liveLookup } = require("../services/catalogue/medicalIntelligenceService");
const med = (name, strength, mrp = 30) => ({ name, composition: `Paracetamol (${strength})`, form: "Tablet", pack: "strip of 15 tablets", unitsPerPack: 15, manufacturer: "X", mrp });
const reply = (body, chunks = [{ web: { uri: "https://example.org" } }]) => async () => ({ text: "```json\n" + JSON.stringify(body) + "\n```", candidates: [{ groundingMetadata: { groundingChunks: chunks } }] });
test("only the same composition is offered, and only with sources", async () => {
  const body = { primary: med("Dolo 650 Tablet", "650mg"), alternatives: [med("Calpol 650 Tablet", "650mg"), med("Calpol 500 Tablet", "500mg")], janAushadhi: null };
  const r = await liveLookup("Dolo 650", null, reply(body));
  assert.deepEqual(r.alternatives.map((x) => x.name), ["Calpol 650 Tablet"]);
  assert.equal(r.primary.perUnit, 2);
  assert.equal(r.ephemeral, true);
  assert.equal(r.source, "live_web_lookup");
  await assert.rejects(liveLookup("Dolo 650", null, reply(body, [])));
  await assert.rejects(liveLookup("Paracetamol 500 mg", null, reply(body)));
  assert.notEqual(compositionKey(med("A Tablet", "650mg")), compositionKey(med("A SR Tablet", "650mg")));
});
test("local brands are grouped by composition", () => {
  const { localGroup } = require("../services/catalogue/medicalIntelligenceService");
  const g = localGroup("Dolo 650");
  assert.match(g.primary.name, /^Dolo 650/);
  assert.ok(g.alternatives.length > 0);
});
