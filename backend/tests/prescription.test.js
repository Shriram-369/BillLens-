const test = require("node:test"),
  assert = require("node:assert/strict");
const { parseLine, withQuantity, sameStrength } = require("../services/extraction/prescription");
test("diagnoses and advice are not medicines", () => {
  for (const line of ["* MALARIA", "Advice:", "Diagnosis: fever", "TAKE BED REST"]) assert.equal(parseLine(line), null);
});
test("reads strength, dose, timing and days", () => {
  const r = withQuantity(parseLine("1. Tab. Paracetamol 650 mg 1-0-1 after food x 5 days"));
  assert.deepEqual([r.name, r.strength, r.dose, r.timing, r.days, r.quantity], ["Paracetamol 650 mg", "650 mg", "1-0-1", "after food", 5, 10]);
  assert.equal(parseLine("ISOXSUPRINE 10 MG").quantity, null);
  assert.equal(sameStrength(r, { name: "Paracetamol 500 mg" }), false);
});
