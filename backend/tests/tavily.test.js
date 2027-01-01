const test = require("node:test"),
  assert = require("node:assert/strict");
const { tavilyLookup, failure } = require("../services/catalogue/medicalIntelligenceService");
const { verify, search } = require("../services/catalogue/tavilyLookup");

const page = (url, text) => ({ url, title: "Listing", raw_content: text });
const DOLO = "Dolo 650 Tablet. Paracetamol (650 mg). Strip of 15 tablets. MRP ₹33.6. Micro Labs Ltd.";
const web = (results, status = 200) => async () => ({ ok: status === 200, status, json: async () => ({ results }) });
const item = { name: "Dolo 650 Tablet", composition: "Paracetamol (650mg)", form: "Tablet", pack: "strip of 15 tablets", unitsPerPack: 15, manufacturer: "Micro Labs", mrp: 33.6, source: 0 };
const ask = (...items) => async () => ({ items });

test("a price is shown only when the page states it for that product", async () => {
  const get = web([page("https://www.1mg.com/dolo", DOLO)]);
  const r = await tavilyLookup("Dolo 650", null, ask(item), get);
  assert.equal(r.primary.mrp, 33.6);
  assert.equal(r.primary.perUnit, 2.24);
  assert.equal(r.ephemeral, true);
  assert.equal(r.sources[0].url, "https://www.1mg.com/dolo");
  // invented price, invented strength, wrong product
  for (const bad of [{ mrp: 20 }, { composition: "Paracetamol (500mg)" }, { name: "Calpol 650 Tablet" }])
    await assert.rejects(tavilyLookup("Dolo 650", null, ask({ ...item, ...bad }), get), { code: "NO_MATCH" });
});

test("per-tablet prices, unstated pack sizes and other sites are not trusted", async () => {
  const source = { text: "Dolo 650 Tablet Paracetamol (650mg) ₹2.24/tablet" };
  assert.equal(verify({ ...item, mrp: 2.24 }, source), null);
  const kept = verify(item, { text: "Dolo 650 Tablet Paracetamol (650mg) MRP Rs. 33.6" });
  assert.equal(kept.unitsPerPack, null);
  assert.equal(kept.manufacturer, "");
  const found = await search("x", web([page("https://evil.example/1mg.com", DOLO), page("http://1mg.com/a", DOLO)]));
  assert.equal(found.length, 0);
});

test("quota errors are reported as a limit", async () => {
  await assert.rejects(tavilyLookup("Dolo 650", null, ask(item), web([], 432)), (e) => /usage limit/.test(failure(e)));
  assert.match(failure(Error('{"status":"RESOURCE_EXHAUSTED"}')), /usage limit/);
});

test("the request is a plain basic search and errors are logged with their body", async (t) => {
  process.env.TAVILY_API_KEY = " tvly-secret ";
  let sent;
  await search("x", async (url, options) => ((sent = { url, ...options }), { ok: true, json: async () => ({}) }));
  assert.equal(sent.url, "https://api.tavily.com/search");
  assert.equal(sent.headers.Authorization, "Bearer tvly-secret");
  const body = JSON.parse(sent.body);
  assert.deepEqual([body.search_depth, body.max_results, "max_age_hours" in body], ["basic", 5, false]);
  const log = t.mock.method(console, "error", () => {});
  await assert.rejects(
    search("x", async () => ({ ok: false, status: 401, text: async () => "bad key tvly-secret" })),
    { status: 401, service: "tavily" },
  );
  assert.match(log.mock.calls[0].arguments[0], /HTTP 401 \(key rejected\): bad key \[key\]/);
  delete process.env.TAVILY_API_KEY;
});

test("a misspelt name is corrected and the correction is reported", async () => {
  const text = "Augmentin 625 Duo Tablet. Amoxycillin (500mg) + Clavulanic Acid (125mg). MRP ₹201.5";
  let asked;
  const get = async (url, options) => ((asked = JSON.parse(options.body).query), web([page("https://www.1mg.com/aug", text)])());
  const found = { name: "Augmentin 625 Duo Tablet", composition: "Amoxycillin (500mg) + Clavulanic Acid (125mg)", form: "Tablet", mrp: 201.5, source: 0 };
  const r = await tavilyLookup("augumentin", null, ask(found), get);
  assert.match(asked, /^Augmentin\b/);
  assert.equal(r.corrected, "Augmentin");
  assert.equal(r.typed, "augumentin");
  assert.equal(r.primary.mrp, 201.5);
});

test("prices that cannot be confirmed are shown only as an unconfirmed range", async () => {
  const listing = (url, title, text) => ({ url, title, raw_content: text });
  const get = web([
    listing("https://www.1mg.com/a", "Augmentin 625 Duo Tablet", "Augmentin 625 Duo Tablet. Free delivery on orders above ₹499. MRP ₹223.4"),
    listing("https://pharmeasy.in/b", "Augmentin 625 Duo strip", "Augmentin 625 Duo. Save ₹40. ₹20.1/tablet. Price Rs. 201"),
    listing("https://netmeds.com/c", "Moxikind CV 625", "Moxikind CV 625 MRP ₹150. Substitute for Augmentin 625 Duo"),
  ]);
  const r = await tavilyLookup("Augmentin 625 Duo", null, ask(), get);
  assert.equal(r.unconfirmed, true);
  assert.equal(r.primary, undefined);
  assert.deepEqual(r.range, { low: 201, high: 223.4 });
  assert.equal(r.sources.length, 2);
  // The page reader failing does not lose the pages' own prices.
  const down = await tavilyLookup("Augmentin 625 Duo", null, async () => { throw Error("429"); }, get);
  assert.equal(down.unconfirmed, true);
});

test("every search logs how many pages came back", async (t) => {
  const log = t.mock.method(console, "log", () => {});
  await search("augumentin", web([]));
  assert.deepEqual(log.mock.calls[0].arguments, ["[Tavily]", { query: "augumentin", resultCount: 0, titles: [] }]);
});
