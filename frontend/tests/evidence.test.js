import test from "node:test";
import assert from "node:assert/strict";
import { FILTERS, calculation, impact, potential, scheme, summaryLine } from "../src/evidence.js";

const item = (id, quantity, rate, total) => ({ id, quantity, rate, total });
const price = { itemId: "a", type: "Indicative price difference", diff: 7, percent: 350, source: "Jan Aushadhi snapshot" };

test("price difference covers the whole billed quantity", () => {
  assert.equal(impact(price, item("a", 10, 9, 90)), 70);
  assert.equal(summaryLine(price, item("a", 10, 9, 90)), "350% above the Jan Aushadhi rate per unit");
});

test("potential overcharge does not count a repeated line twice", () => {
  const audit = {
    items: [item("a", 1, 650, 650), item("b", 1, 650, 650), item("c", 2, 500, 1100)],
    findings: [
      { itemId: "b", type: "Possible duplicate" },
      { itemId: "b", type: "Indicative price difference", diff: 300 },
      { itemId: "c", type: "Calculation mismatch", diff: 100 },
      { type: "Total mismatch", diff: 50 },
      { itemId: "a", type: "Supporting record missing" },
    ],
  };
  assert.equal(potential(audit), 800);
});

test("under-billing is shown but never counted as overcharge", () => {
  const audit = { items: [item("a", 2, 500, 900)], findings: [{ itemId: "a", type: "Calculation mismatch", diff: -100 }] };
  assert.equal(impact(audit.findings[0], audit.items[0]), -100);
  assert.equal(potential(audit), 0);
});

test("calculation shows the arithmetic and admits unreadable values", () => {
  const audit = { header: {}, summary: {} };
  const [line] = calculation({ type: "Calculation mismatch" }, item("a", 2, 500, 1100), audit);
  assert.equal(line, "Qty (2) × Rate (₹500) = ₹1,000 vs. Billed ₹1,100 → Difference: ₹100");
  assert.match(calculation({ type: "Check reading" }, item("a", null, 5, 5), audit)[0], /cannot be checked/);
});

test("filters and scheme names", () => {
  const match = Object.fromEntries(FILTERS.map(([id, , fn]) => [id, fn]));
  assert(match.duplicate({ type: "Receipt overlap" }));
  assert(match.arithmetic({ type: "Total mismatch" }));
  assert(!match.overcharged({ type: "Calculation mismatch" }));
  assert.equal(scheme("NPPA snapshot before GST · S.O. 1"), "NPPA ceiling");
  assert.equal(scheme("CGHS semi-private · 12"), "CGHS");
});
