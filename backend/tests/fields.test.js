const test = require("node:test"),
  assert = require("node:assert/strict");
const { parseLine } = require("../services/extraction/prescription");
const { details, rank } = require("../services/extraction/fields");
const line = "Tab. Augmentin 625mg 1-0-1 x 5 days after food";
test("a written line gives every pricing field", () => {
  const d = details(parseLine(line));
  assert.deepEqual([d.displayName, d.strength, d.dosageForm, d.frequency, d.durationDays, d.prescribedQty, d.qtySource, d.timing], ["Augmentin", "625 mg", "Tablet", "1-0-1", 5, 10, "calculated", "after food"]);
  const sos = details(parseLine("Tab. Dolo 650 mg SOS"));
  assert.deepEqual([sos.asNeeded, sos.dosesPerDay, sos.prescribedQty], [true, null, null]);
});
test("strength, form and salts outrank a name match", () => {
  const comp = "Amoxycillin  (500mg) +  Clavulanic Acid (125mg)";
  const choices = [
    { key: "syrup", name: "Augmentin Duo Syrup", composition: "Amoxycillin (200mg) + Clavulanic Acid (28.5mg)" },
    { key: "375", name: "Augmentin 375 Tablet", composition: "Amoxycillin (250mg) + Clavulanic Acid (125mg)" },
    { key: "625", name: "Augmentin 625 Duo Tablet", composition: comp },
  ];
  const row = { ...parseLine(line), ...details(parseLine(line)) };
  const r = rank(row, { key: "375", choices });
  assert.equal(r.choices[0].key, "625");
  assert.equal(r.key, "625");
  assert.match(r.composition, /Amoxycillin.*Clavulanic Acid/);
  assert.equal(r.compositionSource, "inferred");
});
