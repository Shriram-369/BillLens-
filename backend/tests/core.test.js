const test = require("node:test"),
  assert = require("node:assert/strict"),
  c = require("../services/catalogue/catalogue"),
  r = require("../services/extraction/reader"),
  { run } = require("../services/audit/audit");
for (const [q, expected] of [
  ["strile hand gloves", /sterile/i],
  ["IV Cannula 20G", /20 G/],
  ["ORS", /rehydration/i],
  ["Dolo 650", /Dolo/],
  ["Crepe Bandage 10cm", /10 cm/],
  ["PCM", /Paracetamol/i],
])
  test(q, () => assert.match(c.search(q)[0].name, expected));
test("unsafe matches rejected", () => {
  assert.notEqual(
    c.formKey("Paracetamol 500mg Tablet"),
    c.formKey("Paracetamol 650mg Tablet"),
  );
  assert.notEqual(
    c.formKey("Metformin SR 500 mg tablet"),
    c.formKey("Metformin 500 mg tablet"),
  );
  assert(!c.formKey("Paracetamol 500mg + aspirin 100mg tablet"));
  assert.equal(c.resolve("sterile gloves size 7 box of 100"), undefined);
  assert(!c.search("sterile gloves").some((x) => /non.sterile/i.test(x.name)));
});
test("whole packs", () =>
  assert.deepEqual(c.quote(c.all.get("ja-511"), 16), {
    packs: 2,
    cost: 30.94,
    unit: 1.03,
  }));
test("unknown stays unpriced", () => {
  const a = run(
    {
      items: [{ name: "Unknown item", quantity: 1, total: 50, rate: 50 }],
      header: { total: 50 },
      revision: 0,
    },
    [],
  );
  assert.equal(a.findings.length, 0);
  assert.equal(a.summary.unpriced, 1);
});
test("file validation", () =>
  assert.throws(() => r.mime(Buffer.from("invalid"))));
test("corrected totals and missing fields", () => {
  assert.equal(r.header("Grand Total: 1,450").total, 1450);
  assert.equal(r.header("").total, null);
  assert.equal(r.header("Bill Date: 23/12/2026").date, "2026-12-23");
});
test("repeated services on separate dates", () =>
  assert.equal(
    run(
      {
        items: ["2026-01-01", "2026-01-02"].map((date) => ({
          name: "CBC",
          date,
          quantity: 1,
          rate: 100,
          total: 100,
        })),
        header: { total: 200 },
      },
      [],
    ).findings.length,
    0,
  ));
test("local lookup survives missing AI", async () => {
  delete process.env.GEMINI_API_KEY;
  const p = c.all.get("ja-1252");
  assert.equal(p.price, 33.75);
  assert.equal((await require("../services/gemini/ai").research(p.name)).facts.length, 0);
});

test("billed unit survives extraction and loose forms are not assumed", () => {
  const [t, h, p] = r.lines(
    "Paracetamol Tablets IP 650 mg | 15 tablets | 2 | 30\nSterile surgical gloves size 7 | 2 pairs | 95 | 190\nPCM | 3 | 60 | 180",
  );
  assert.equal(t.unit, "tablet");
  assert.equal(t.quantity, 15);
  assert.equal(h.unit, "pair");
  assert.equal(p.unit, undefined);
  assert.equal(c.search(h.name)[0].key, "ja-6002");
  assert.equal(c.profile(c.resolve("Dolo 650")).related[0].key, "ja-511");
});
test("ceiling needs a verified unit, date and comparable tax basis", () => {
  const runWith = (unit) =>
    run(
      {
        header: { date: "2026-12-23", exTax: true },
        items: [
          {
            name: "Paracetamol Tablets IP 650 mg",
            quantity: 10,
            unit,
            total: 30,
            rate: 3,
          },
        ],
        revision: 0,
      },
      [],
    ).items[0].reference;
  assert.match(runWith("tablet").source, /NPPA/);
  assert.equal(runWith("strip"), null);
  assert.equal(runWith(null), null);
});
test("local OCR for image and image-only PDF", async () => {
  const b = await require("sharp")(
    Buffer.from(
      '<svg width="900" height="130"><text x="50" y="90" font-size="60">Paracetamol Tablets 650 mg</text></svg>',
    ),
  )
    .png()
    .toBuffer();
  const pdf = new (require("pdfkit"))({ size: [900, 300], margin: 0 }),
    buf = [];
  pdf.on("data", (chunk) => buf.push(chunk));
  const ready = new Promise((done) => pdf.once("end", done));
  pdf.image(b, 0, 10, { width: 900 });
  pdf.end();
  await ready;
  for (const file of [b, Buffer.concat(buf)]) {
    const [page] = await r.read(file, false);
    assert.match(page.text, /Paracetamol Tablets 650 mg/i);
  }
});

test("historical brand labels aid discovery without creating price claims", () => {
  const brand = c.search("Augmentin 625")[0];
  assert(brand.archived);
  assert.match(brand.composition, /125mg/);
  assert.equal(c.all.get(brand.key).price, undefined);
  const dolo = c.search("Dolo 650 Tablet")[0];
  assert.equal(c.profile(dolo).related[0].key, "ja-511");
  assert.equal(c.resolve("Dolo 650 Tablet").key, dolo.key);
});
