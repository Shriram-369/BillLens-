const test = require("node:test"),
  assert = require("node:assert/strict");
const cat = require("../services/catalogue/catalogue"),
  { match } = require("../services/catalogue/match"),
  { parseLine } = require("../services/extraction/prescription"),
  { localGroup, failure } = require("../services/catalogue/medicalIntelligenceService");

const read = (line) => match(parseLine(line));
const name = (r) => cat.all.get(r.key)?.name;

test("misspelt supplies are matched and never given dosing fields", () => {
  for (const line of ["IV Canula 20G", "iv  cannula 20 g", "I.V. Cannula 20G"]) {
    const r = read(line);
    assert.equal(r.type, "Supply", line);
    assert.match(name(r), /Cannula.*20 G/, line);
  }
  const razor = read("Razer");
  assert.deepEqual([razor.type, name(razor), razor.corrected], ["Supply", "Razor", "Razor"]);
});

test("a look-alike medicine is suggested, never selected", () => {
  const r = match({ name: "Ery Fix", strength: "", form: "", dose: "" });
  assert.equal(r.key, "");
  assert.equal(r.type, "Medicine");
  assert.match(r.suggestion, /^Erifix/);
});

test("unclear lines are left alone; broad supplies select a marked closest match", () => {
  assert.equal(match({ name: "IV Cannula 20G", unclear: true }).key, "");
  const gloves = match({ name: "gloves" });
  assert(gloves.key && gloves.auto);
  assert(gloves.choices.length > 1);
  assert.match(name(match({ name: "Sterile gloves 7" })), /Sterile, 7 inch/);
});

test("brand packs can be priced from their listed strip", () => {
  const p = cat.search("Dolo 650 Tablet")[0];
  assert.equal(p.count, 15);
});

test("local records come first, and look-alike names are not substituted", () => {
  for (const q of ["Paracetamol 650", "Dolo 650", "IV cannula 20G", "ORS"])
    assert.equal(localGroup(q).needsLive, false, q);
  for (const q of ["Pan-D", "Shelcal 500"]) assert.equal(localGroup(q).needsLive, true, q);
  assert.doesNotMatch(localGroup("ORS").primary?.name || "", /Orsacot/);
});

test("each failure names its own cause", () => {
  const tavily = (status) => failure(Object.assign(Error("x"), { service: "tavily", status }));
  assert.match(tavily(401), /key was rejected/);
  assert.match(tavily(429), /too many requests/);
  assert.match(tavily(433), /Tavily plan usage limit/);
  assert.match(tavily(434), /capacity/);
  const reader = Object.assign(Error("RESOURCE_EXHAUSTED"), { service: "reader", status: 429 });
  assert.doesNotMatch(failure(reader), /usage limit/);
});

test("a Tavily key selects Tavily even with an old gemini setting", () => {
  const ai = require("../services/gemini/ai"),
    old = { ...process.env };
  process.env.LIVE_SEARCH_PROVIDER = "gemini";
  process.env.TAVILY_API_KEY = " tvly-test ";
  assert.equal(ai.provider(), "tavily");
  process.env.LIVE_SEARCH_PROVIDER = "none";
  assert.equal(ai.provider(), "none");
  process.env = old;
});
