// Measures the bill line parser on labelled synthetic rows, and search speed.
const { performance } = require("node:perf_hooks");
let t = performance.now();
const cat = require("../services/catalogue/catalogue");
const loadMs = performance.now() - t;
const { parseLines } = require("../services/extraction/reader");
const cases = [
  ["CBC Test 1 400.00 400.00", 1, 400],
  ["1. MRI Brain Plain 1 6500.00 6500.00", 1, 6500],
  ["2) Syringe 5 ml 3 8.00 24.00", 3, 24],
  ["Surgical Gloves | 4 | 50.00 | 200.00", 4, 200],
  ["Paracetamol 500mg 10 tablets 2.00 20.00", 10, 20],
  ["Room Charges 2 ₹3,000.00 ₹6,000.00", 2, 6000],
  ["IV Cannula 20G 2 Rs. 45 Rs. 90", 2, 90],
  ["12/12/2026 ECG 1 300.00 300.00", 1, 300],
  ["Nursing Charges 3 x 500.00 1500.00", 3, 1500],
  ["Grand Total 15034.00"],
  ["GST 25.00"],
  ["Patient Age 42"],
];
let right = 0;
for (const [line, quantity, total] of cases) {
  const [row] = parseLines(line);
  const ok = total === undefined ? !row : row?.quantity === quantity && row?.total === total;
  if (ok) right++;
  else console.log("missed:", line);
}
const times = [];
for (let i = 0; i < 20; i++)
  for (const q of ["Dolo 650", "PCM", "strile hand gloves", "Augmentin 625", "IV Cannula 20G"]) {
    t = performance.now(); cat.search(q); times.push(performance.now() - t);
  }
times.sort((a, b) => a - b);
console.log({ parser: `${right}/${cases.length}`, catalogueLoadMs: Math.round(loadMs), searchMedianMs: +times[50].toFixed(1), search95Ms: +times[95].toFixed(1) });
