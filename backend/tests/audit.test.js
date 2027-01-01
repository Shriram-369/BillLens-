const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
delete process.env.GEMINI_API_KEY;
const r = require("../services/extraction/reader"),
  { run } = require("../services/audit/audit");

const dir = path.join(__dirname, "../../examples");
async function sample() {
  const docs = [];
  for (const f of fs.readdirSync(dir).filter((f) => /^0[1-4].*pdf$/.test(f)).sort()) {
    const pages = await r.read(fs.readFileSync(path.join(dir, f)));
    const content = pages.map((p) => p.text).join("\n");
    const type = r.classify(f, content);
    if (["bill", "estimate", "pharmacy"].includes(type))
      for (const p of pages) p.items = await r.extract(p);
    docs.push({ id: f, type, header: r.header(content), pages });
  }
  return docs;
}
const audit = (docs, { demo = true, item = {}, header = {} } = {}) => {
  const main = docs.find((d) => d.type === "bill");
  return run(
    {
      demo,
      primary: main.id,
      revision: 0,
      header: { ...main.header, ...header },
      items: main.pages.flatMap((p) => p.items).map((i, n) => ({ ...i, ...item, id: "i" + n })),
    },
    docs,
  );
};
const view = (a) => a.findings.map((f) => [f.itemId ?? "bill", f.types.join(" + "), f.overcharge]);

test("8-item sample: one row per line with the genuine overcharges", async () => {
  const a = audit(await sample());
  assert.equal(a.items.length, 8);
  assert.deepEqual(view(a), [
    ["i1", "Indicative price difference", 300],
    ["i2", "Possible duplicate + Indicative price difference", 650],
    ["i3", "Indicative price difference + Supporting record missing", 1300],
    ["i4", "Indicative price difference + Receipt overlap", a.findings[3].overcharge],
    ["i5", "Indicative price difference", 140],
    ["i6", "Calculation mismatch", 100],
  ]);
  assert.equal(new Set(a.findings.map((f) => f.itemId)).size, a.findings.length);
  assert.equal(a.findings[3].overcharge, Math.round((200 - Math.round(a.items[4].reference.price * 100)) * 15) / 100);
  assert.equal(a.summary.overcharge, Math.round(a.findings.reduce((n, f) => n + f.overcharge * 100, 0)) / 100);
  assert.deepEqual(a.summary.notes, []);
});

test("photo-read lines add notes, never findings, and checks still run", async () => {
  const docs = await sample();
  const clean = audit(docs),
    photo = audit(docs, { item: { uncertain: true, method: "OCR", confidence: 85 } });
  assert.deepEqual(view(photo), view(clean));
  assert.equal(photo.summary.notes.length, 8);
  assert(photo.findings.every((f) => f.confidence <= 0.6));
});

test("very poor OCR is not used for price or arithmetic claims", async () => {
  const a = audit(await sample(), { item: { uncertain: true, method: "OCR", confidence: 40 } });
  assert(!a.findings.some((f) => f.types.some((t) => /price|Calculation/.test(t))));
  assert.equal(a.summary.notes.length, 8);
});

test("without demo rates only real catalogue references raise a price claim", async () => {
  const a = audit(await sample(), { demo: false });
  // CBC, MRI and the gloves have no bundled reference, so no claim is made.
  assert.deepEqual(
    a.findings.map((f) => [f.itemId, f.types.join(" + ")]),
    [
      ["i2", "Possible duplicate"],
      ["i3", "Supporting record missing"],
      ["i4", "Indicative price difference + Receipt overlap"],
      ["i6", "Calculation mismatch"],
    ],
  );
  assert.match(a.items[4].reference.source, /Jan Aushadhi/);
});

test("subtotal, total and rounding are checked in paise", () => {
  const items = [
    { id: "a", name: "Item A", quantity: 3, rate: 33.33, total: 99.99, category: "Other" },
    { id: "b", name: "Item B", quantity: 3, rate: 33.33, total: 100.4, category: "Other" },
  ];
  const bill = (header) => run({ items: structuredClone(items), header, revision: 0 }, []);
  const ok = bill({ subtotal: 200.39, tax: 10.01, discount: 0.4, total: 210 });
  assert.equal(ok.findings.length, 0);
  assert.equal(ok.summary.subtotal, 200.39);
  assert.equal(ok.summary.expected, 210);
  assert.equal(ok.summary.notes.length, 1); // 41 paise of line rounding
  const wrong = bill({ subtotal: 250, total: 250 });
  assert.deepEqual(wrong.findings.map((f) => f.types), [["Total mismatch", "Subtotal mismatch"]]);
  assert.equal(wrong.summary.overcharge, 49.61);
});

test("duplicates need the same name, date and amount", () => {
  const row = (id, name, date, total) => ({ id, name, date, total, quantity: 1, rate: total, category: "Other" });
  const a = run(
    {
      items: [row("a", "X-Ray Chest", "2026-01-01", 500), row("b", "x-ray  chest", "2026-01-01", 500), row("c", "X-Ray Chest", "2026-01-02", 500), row("d", "X-Ray Chest", "2026-01-01", 600)],
      header: {},
      revision: 0,
    },
    [],
  );
  assert.deepEqual(view(a), [["b", "Possible duplicate", 500]]);
});

test("section subtotals are not treated as the bill subtotal", () => {
  assert.equal(r.header("Subtotal: 10\nSubtotal: 20").subtotal, null);
  assert.equal(r.header("Subtotal: 30").subtotal, 30);
});
