const test = require("node:test"),
  assert = require("node:assert/strict");
const { researchProduct } = require("../services/catalogue/medicalIntelligenceService");
const cat = require("../services/catalogue/catalogue");
test("research failures are reported, not thrown", async () => {
  const r = await researchProduct("x", async () => { throw Error("429"); });
  assert.equal(r.status, "unavailable");
});
test("an unlisted PIN falls back to its postal area", () => {
  const [, , , pin] = cat.directory.rows.find((r) => String(r[3]).startsWith("411"));
  const listed = new Set(cat.directory.rows.map((r) => String(r[3])));
  let n = 411999; while (listed.has(String(n))) n--;
  const found = cat.nearby(String(n));
  assert.ok(found.stores.length > 0, pin);
});
