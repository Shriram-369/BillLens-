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
