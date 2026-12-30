const test = require("node:test"),
  assert = require("node:assert/strict");
const ai = require("../services/gemini/ai");
const { Request } = require("../models/models");

test("the queue schema cannot hold anything but the search term", () => {
  const fields = Object.keys(Request.schema.paths).filter((p) => p !== "_id").sort();
  assert.deepEqual(fields, ["lastRequestedAt", "normalizedQuery", "query", "requestCount", "status"]);
  const row = new Request({ query: "x", price: 12, description: "from the web" });
  assert.equal(row.toObject().price, undefined);
  assert.equal(row.toObject().description, undefined);
});

test("live lookup code writes nothing to the database", () => {
  const fs = require("node:fs"), path = require("node:path");
  for (const file of ["../services/catalogue/medicalIntelligenceService.js", "../services/gemini/ai.js"]) {
    const src = fs.readFileSync(path.join(__dirname, file), "utf8");
    assert.doesNotMatch(src, /models\/models|\.(create|updateOne|bulkWrite|insertMany|save)\(/);
    assert.doesNotMatch(src, /CACHE_TTL|recent\.set/);
  }
});
