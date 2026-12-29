const test = require("node:test"),
  assert = require("node:assert/strict");
const { lines, header } = require("../services/extraction/reader");
const bill = `Jeevan Hospital
Ph: 08208064299, Timing: 24 HOURS
Address: Pune, PUNE - 411051, Contact No: 9403265989 .
Admission No : 000001
100000 Room & Nursing Charges 1650.00
Total Bill Amount: 3650.00
DETAILED BREAKUP
Code Date & Time Particulars Rate Units Amount
100000 18-01-23 12:19 PM Bed Charges - GENERAL 200.00 11/4 250.00
(GEN001)
Subtotal: 250.00
102003 19-01-23 12:54 PM Nebulization - GENERAL 100.00 1 100.00`;
test("headers are not charges and the summary is not counted twice", () => {
  assert.deepEqual(lines(bill).map((r) => [r.name, r.quantity, r.rate, r.total]), [
    ["Bed Charges - GENERAL", 1.25, 200, 250],
    ["Nebulization - GENERAL", 1, 100, 100],
  ]);
  assert.equal(header(bill).total, 3650);
  assert.equal(header(bill).subtotal, null);
  assert.deepEqual(lines("Address: Pune PUNE - 411051\nAdmission No : 1"), []);
});
