const test = require("node:test"),
  assert = require("node:assert/strict");
const { mentions } = require("../services/catalogue/tavilyLookup");
const { kindOf } = require("../services/catalogue/match");
test("under pads are supplies and match either spelling", () => {
  assert.equal(kindOf({ name: "Under pad" }), "Supply");
  const found = mentions("under pad", [{ title: "Dignity Underpads 10s", url: "https://x", text: "Dignity underpads MRP ₹ 250" }]);
  assert.equal(found[0].price, 250);
});
