const consentGiven = require("../utils/consent");
const datasets = require("../services/importers/estimator");
const router = require("express").Router(),
  cat = require("../services/catalogue/catalogue"),
  ai = require("../services/gemini/ai"),
  reader = require("../services/extraction/reader");
const { Request, Report, Product, Log, Rate, Audit, User } = require("../models/models"),
  { admin, auth } = require("./auth");
const { z, oid, text, day, amount, fail, round } = require("../utils/lib");
const { parse } = require("csv-parse/sync");
const { rateLimit } = require("express-rate-limit");
const throttle = rateLimit({ windowMs: 3600000, limit: 40 });
const get = (k) => cat.all.get(k) || fail("Product unavailable.", 404);
const { parseLine, withQuantity, readWithVision } = require("../services/extraction/prescription");
const { match, sameStrength } = require("../services/catalogue/match");
const intelligence = require("../services/catalogue/medicalIntelligenceService");
router.get("/products/snapshots", async (req, res) => {
  // Without a database there are simply no imported records.
  const ready = require("mongoose").connection.readyState === 1;
  res.json(ready ? await require("../services/importers/localSearch")(text.max(120).parse(req.query.q)) : { results: [], generics: [] });
});
router.get("/products/alternatives", (req, res) =>
  res.json(intelligence.localGroup(text.max(120).parse(req.query.q))),
);
router.get(["/products/search", "/products/suggest"], (req, res) => {
  const q = text.parse(req.query.q);
  if (req.path.endsWith("suggest")) return res.json(cat.search(q, 7));
  // Same-composition products lead the one result list, Jan Aushadhi first.
  const group = require("../services/catalogue/medicalIntelligenceService").localGroup(q);
  const perUnit = (p) => (p.price || p.historicalPrice || 1e9) / (p.count || 1);
  const jan = (p) => String(p.key).startsWith("ja-");
  const exact = [group.primary, ...(group.alternatives || [])]
    .map((x) => x && cat.all.get(x.key))
    .filter(Boolean)
    .sort((a, b) => jan(b) - jan(a) || perUnit(a) - perUnit(b))
    .map((p) => ({ ...p, exact: true }));
  const seen = new Set(exact.map((p) => p.key));
  const rest = cat.search(q, 36).filter((p) => !seen.has(p.key)).map((p) => ({
    ...p,
    combination: exact.length > 0 && /\+| and /i.test(p.composition || p.name) && !/\+| and /i.test(q),
  }));
  res.json([...exact, ...rest]);
});
router.post(["/products/identify", "/products/barcode"], (req, res) =>
  res.json(cat.search(text.parse(req.body.q))),
);
router.post(
  ["/products/research", "/prices/web-search"],
  throttle,
  async (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({
      ...(await research(text.max(200).parse(req.body.name))),
      ...intelligence.EPHEMERAL,
    });
  },
);
// With Tavily selected the card lists its search results. Gemini grounding is the fallback.
async function research(name) {
  if (ai.provider() === "tavily" && ai.clean(name)) {
    try {
      const sources = await require("../services/catalogue/tavilyLookup").sources(name);
      if (sources.length) return { facts: [], sources };
    } catch {
      // Already logged by the Tavily helper.
    }
    if (!ai.grounding()) return { facts: [], sources: [], message: "No additional sources were found." };
  }
  return ai.research(name);
}
router.post(["/products/compare", "/prices/compare"], (req, res) => {
  const picks = z.array(text).min(1).max(3).parse(req.body.keys).map(get);
  const same = picks.every((p) => p.form && p.form === picks[0].form);
  res.json({ products: picks.map(cat.profile), same });
});
router.post("/products/live", throttle, async (req, res) => {
  const name = text.max(120).parse(req.body.name);
  if (!ai.clean(name)) fail("Enter a medicine name only.");
  const local = intelligence.localGroup(name);
  res.set("Cache-Control", "no-store");
  if (!intelligence.enabled())
    return res.json({ ...intelligence.EPHEMERAL, message: "Live price lookup is turned off." });
  try {
    res.json(await intelligence.lookup(name, local));
  } catch (e) {
    console.error("Live price lookup failed:", e.message);
    res.json({ ...intelligence.EPHEMERAL, message: intelligence.failure(e) });
  }
});
router.all("/prices/live-details", throttle, async (req, res) => {
  const src = req.method === "GET" ? req.query : req.body || {};
  const name = text.max(160).parse(src.name);
  const packSize = z.string().max(80).optional().default("").parse(src.packSize);
  const dosageForm = z.string().max(60).optional().default("").parse(src.dosageForm);
  const imageUrl = z.string().max(500).optional().default("").parse(src.imageUrl);
  if (!ai.clean(name)) fail("Enter a product name only.");
  res.set("Cache-Control", "no-store");

  // Check local catalogue + MongoDB for an exact Jan Aushadhi / generic equivalent.
  const local = intelligence.localGroup(name);
  let janMatch = [local.primary, ...(local.alternatives || [])].find((x) => x && x.jan && x.mrp);
  if (!janMatch && require("mongoose").connection.readyState === 1) {
    try {
      const localSearch = require("../services/importers/localSearch");
      const snap = await localSearch(name);
      const g = (snap.generics || [])[0] || (snap.results || []).find((r) => r.source === "PMBI_JAN_AUSHADHI");
      if (g) janMatch = { name: g.name, composition: g.composition, pack: g.pack, mrp: g.mrp, source: g.source, jan: true };
    } catch {}
  }

  const jan = janMatch
    ? {
        name: janMatch.name,
        composition: janMatch.composition || "",
        pack: janMatch.pack || "",
        pricePaise: janMatch.mrp ? Math.round(janMatch.mrp * 100) : null,
        displayPrice: janMatch.mrp ? "₹" + Number(janMatch.mrp).toLocaleString("en-IN", { maximumFractionDigits: 2 }) : null,
        source: janMatch.source || "PMBI_JAN_AUSHADHI",
        trustLevel: "verified_official",
      }
    : null;

  if (!process.env.TAVILY_API_KEY) {
    return res.json({
      ...intelligence.EPHEMERAL,
      cleanTitle: name,
      packSize,
      dosageForm,
      imageUrl: imageUrl || null,
      janMatch: jan,
      offers: [],
      info: { composition: jan?.composition || null, uses: null, howToUse: null, precautions: null },
      checkedAt: new Date().toISOString(),
    });
  }

  try {
    const tavily = require("../services/catalogue/tavilyLookup");
    const ask = ai.available() ? (p, o) => ai.ask(p, o) : null;
    const details = await tavily.liveDetails({ name, packSize, dosageForm, imageUrl }, ask);
    res.json({
      ...intelligence.EPHEMERAL,
      ...details,
      janMatch: jan,
    });
  } catch (e) {
    console.error("Live details lookup failed:", e.message);
    res.json({
      ...intelligence.EPHEMERAL,
      cleanTitle: name,
      packSize,
      dosageForm,
      imageUrl: imageUrl || null,
      janMatch: jan,
      offers: [],
      info: { composition: jan?.composition || null, uses: null, howToUse: null, precautions: null },
      message: intelligence.failure(e),
      checkedAt: new Date().toISOString(),
    });
  }
});
// A Check Price search with no local match. The server confirms there is none,
// then counts the user's own words. The request body carries nothing else.
router.post(
  "/products/missing",
  rateLimit({ windowMs: 3600000, limit: 60 }),
  async (req, res) => {
    const query = text.max(120).parse(req.body.query);
    const normalizedQuery = cat.canonical(query);
    if (
      !ai.clean(query) ||
      !normalizedQuery ||
      cat.search(query, 1).length ||
      intelligence.localGroup(query).primary
    )
      return res.json({ queued: false });
    const count = () =>
      Request.updateOne(
        { normalizedQuery },
        {
          $inc: { requestCount: 1 },
          $set: { lastRequestedAt: new Date() },
          $setOnInsert: { query, status: "pending" },
        },
        { upsert: true },
      );
    // Two first-time searches can race on the unique index; the retry increments.
    await count().catch((e) => (e.code === 11000 ? count() : Promise.reject(e)));
    // Marked as added but still not found by this wording: show it to admins again.
    await Request.updateOne({ normalizedQuery, status: "added" }, { $set: { status: "pending" } });
    res.json({ queued: true });
  },
);
router.post(
  ["/products/report", "/products/request"],
  throttle,
  async (req, res) => {
    const name = text.parse(req.body.name);
    if (!ai.clean(name) || !ai.clean(req.body.note || ""))
      fail("Enter a product name only.");
    await Report.create({
      name,
      note: text.max(600).parse(req.body.note),
      status: "Pending",
    });
    res.json({ ok: true });
  },
);
async function barcode(b) {
  try {
    const zx = require("@zxing/library"),
      { data, info } = await require("sharp")(b, { limitInputPixels: 40000000 })
        .rotate()
        .grayscale()
        .raw()
        .toBuffer({ resolveWithObject: true });
    return new zx.MultiFormatReader()
      .decode(
        new zx.BinaryBitmap(
          new zx.HybridBinarizer(
            new zx.RGBLuminanceSource(
              new Uint8ClampedArray(data),
              info.width,
              info.height,
            ),
          ),
        ),
      )
      .getText();
  } catch {
    return null;
  }
}
router.post(
  ["/products/scan", "/prescriptions/scan"],
  throttle,
  reader.upload.single("file"),
  async (req, res) => {
    if (!consentGiven(req)) fail("Tick the AI processing box before uploading.");
    const b = req.file?.buffer,
      type = reader.mime(b);
    const code = type.startsWith("image") ? await barcode(b) : null;
    const rx = req.path.startsWith("/prescriptions");
    let vision;
    if (rx && ai.available() && type.startsWith("image"))
      try { vision = await readWithVision(b); } catch { /* fall back to local OCR */ }
    const pages = vision
      ? [{ text: vision.map((m) => [m.name, m.strength, m.dose, m.timing].filter(Boolean).join(" ")).join("\n") }]
      : await reader.read(b);
    const raw = pages
      .map((x) => x.text)
      .join("\n")
      .slice(0, 5000);
    const choices = new Map(),
      lines = [];
    const found = rx
      ? vision || raw.split("\n").map(parseLine).filter(Boolean)
      : [code, ...raw.split("\n")].filter(Boolean).map((line) => {
          const [name, n] = line.split("|").map((x) => x.trim());
          return { name, strength: "", quantity: /^\d+$/.test(n) ? +n : null };
        });
    for (const row of found.slice(0, 30).map((x) => (rx ? withQuantity(x) : x))) {
      const { name } = row;
      if (
        name.length < 3 ||
        /patient|hospital|demo|date:|prescription|batch|mrp|exp:/i.test(name)
      )
        continue;
      if (rx) {
        // The bundled catalogue still answers if the datasets cannot be searched.
        const readAs = row.name;
        row.name = webPrices.cleanName(row.name) || row.name;
        const info = details(row);
        const base = match({ ...row, type: row.type || info.type });
        const found = await datasets.enrich(row, base).catch((e) => (console.error("[datasets]", e.message), base));
        for (const p of found.choices) choices.set(p.key, p);
        const merged = { ...row, ...info, type: info.type || found.type, strength: info.strength };
        // A strength such as "625" for a combination is not always in the name as "625mg".
        if (merged.type === "Medicine" && !found.key) {
          const amount = merged.strength.match(/\d+(\.\d+)?/)?.[0] || "";
          const more = cat.search(`${info.displayName} ${amount}`, 8).filter((p) => p.name.toLowerCase().startsWith(info.displayName.toLowerCase()));
          found.choices = [...found.choices, ...more.filter((p) => !found.choices.some((c) => c.key === p.key))];
          for (const p of more) choices.set(p.key, p);
        }
        const ranked = merged.type === "Medicine" ? rank(merged, found, (k) => cat.all.get(k)) : {};
        // Dose × days is the quantity; the name is shown without its strength.
        // Added after ranking, so a related product can never be picked.
        const shown = await related({ ...found, ...ranked, type: merged.type }, info.displayName);
        for (const p of shown.choices) choices.set(p.key, p);
        const start = webPrices.closest({ name: info.displayName, strength: merged.strength, form: merged.form, unclear: row.unclear }, { ...found, ...ranked, choices: shown.choices, type: merged.type });
        lines.push({ ...merged, ...found, ...ranked, key: start.key, auto: start.auto, readAs: readAs === row.name ? "" : readAs, choices: shown.choices, type: merged.type, quantity: info.prescribedQty, name: info.displayName, corrected: found.corrected && details({ ...row, name: found.corrected }).displayName });
        continue;
      }
      const hits = cat.search(name, 3),
        exact = cat.resolve(name);
      for (const p of hits) choices.set(p.key, p);
      if (exact && !hits.some((p) => p.key === exact.key)) {
        hits.unshift(exact);
        choices.set(exact.key, exact);
      }
      if (exact || hits.length || row.quantity)
        lines.push({
          ...row,
          key: (exact && sameStrength(row, exact) && exact.key) || "",
          choices: hits,
        });
    }
    res.json({
      method: vision ? "AI reading" : "Local reading",
      code,
      raw,
      lines,
      choices: [...choices.values()].slice(0, 12),
      mrp: raw.match(/mrp\D{0,8}([\d.]+)/i)?.[1],
      batch: raw.match(/batch\s*(?:no)?[.:\s-]*([\w-]+)/i)?.[1],
      expiry: raw.match(/exp(?:iry)?[.:\s-]*([\d/-]+)/i)?.[1],
    });
  },
);
// Re-reads one corrected name from the estimator table.
const related = require("../services/importers/related");
const webPrices = require("../services/catalogue/estimatorLive");
const { details, rank } = require("../services/extraction/fields");
router.post("/prescriptions/match", async (req, res) => {
  const row = z
    .object({
      name: z.string().trim().min(2).max(160),
      strength: z.string().max(80).default(""),
      form: z.string().max(40).default(""),
      dose: z.string().max(40).default(""),
      type: z.enum(["Medicine", "Supply"]).optional(),
    })
    .parse(req.body);
  const readAs = row.name;
  row.name = webPrices.cleanName(row.name) || row.name;
  const base = match(row);
  const found = await datasets.enrich(row, base).catch((e) => (console.error("[datasets]", e.message), base));
  const start = webPrices.closest(row, await related(found, row.name));
  res.json({ ...start, name: row.name, readAs: readAs === row.name ? "" : readAs });
});
// Web price for a row the local records cannot price. Display only.
const webLimit = rateLimit({ windowMs: 3600000, limit: 60, message: { error: "Live price search is receiving too many requests. Try again in a minute." } });
router.post("/prescriptions/live", webLimit, async (req, res) => {
  const row = z
    .object({ name: z.string().trim().min(2).max(160), strength: z.string().max(80).default(""), form: z.string().max(40).default(""), type: z.enum(["Medicine", "Supply"]).default("Medicine") })
    .parse(req.body);
  row.name = webPrices.cleanName(row.name);
  res.set("Cache-Control", "no-store");
  if (!webPrices.enabled() || !ai.clean(row.name)) return res.json({ found: null, off: !webPrices.enabled() });
  try {
    res.json({ found: await webPrices.price(row) });
  } catch (e) {
    console.error("Estimator live price failed:", e.message);
    res.json({ found: null, message: intelligence.failure(e) });
  }
});
router.post("/prescriptions/estimate", async (req, res) => {
  const wanted = z
    .array(
      z.object({ key: text, quantity: z.number().int().positive().max(10000) }),
    )
    .max(60)
    .parse(req.body.lines);
  const lines = await Promise.all(wanted.map(async (x) => {
      // Dataset records can be removed by a re-import; such a line is just unpriced.
      if (x.key.startsWith("db:")) return { ...x, ...(await datasets.estimate(x.key, x.quantity)) };
      const p = get(x.key);
      const profile = cat.profile(p);
      const isJan = (y) => y.key.startsWith("ja-");
      // Same ingredient, strength and form, or the guide's own listed generic.
      const jan = [p, ...profile.related.filter((r) => p.related || (p.form && r.form === p.form))]
        .filter(isJan).map((y) => cat.quote(y, x.quantity)).filter(Boolean).sort((a, b) => a.cost - b.cost)[0];
      const old = !p.price && p.historicalPrice;
      const brand = isJan(p) ? null : cat.quote(old ? { ...p, price: p.historicalPrice } : p, x.quantity);
      const uses = (profile.info || profile.ingredientGuides?.[0])?.uses;
      return {
        ...x,
        name: p.name,
        branded: brand?.cost ?? null,
        brandedOld: Boolean(old && brand),
        jan: isJan(p),
        pack: p.pack || "",
        unitPack: p.count || null,
        generic: jan?.cost ?? null,
        purpose: [].concat(uses || [])[0] || "",
        ...cat.quote(p, x.quantity),
        offers: cat
          .profile(p)
          .offers.map((o) => ({ ...o, ...cat.quote(o, x.quantity) })),
      };
    }));
  res.json({
    lines,
    total: round(lines.reduce((n, i) => n + (i.cost || 0), 0)),
    missing: lines.filter((i) => i.cost == null).length,
  });
});
router.get(["/pharmacies/nearby", "/pharmacies/search"], (req, res) => {
  const { lat, lng, q } = req.query;
  const coords =
    lat != null
      ? [
          z.coerce.number().min(-90).max(90).parse(lat),
          z.coerce.number().min(-180).max(180).parse(lng),
        ]
      : null;
  res.json(cat.nearby(coords ? "" : text.parse(q), coords));
});
router.get("/pharmacies/:id", (req, res) =>
  res.json(
    cat.directory.rows.find((r) => r[0] === req.params.id) ||
      fail("Unknown store.", 404),
  ),
);
router.get("/products/:id", (req, res) =>
  res.json(cat.profile(get(req.params.id))),
);
for (const [route, field] of Object.entries({
  history: "history",
  prices: "offers",
  alternatives: "related",
  regulatory: "usa",
}))
  router.get("/products/:id/" + route, (req, res) =>
    res.json(cat.profile(get(req.params.id))[field]),
  );
router.use("/admin", auth, (req, res, next) =>
  admin(req.user) ? next() : fail("Administrator access required.", 403),
);
const queued = { normalizedQuery: { $exists: true } };
const queue = (status) =>
  Request.find({ ...queued, status })
    .sort({ requestCount: -1, lastRequestedAt: -1 })
    .limit(200)
    .lean();
// Notes saved before the queue existed live in the same collection; keep showing them.
const reports = async () =>
  [
    ...(await Report.find().sort({ createdAt: -1 }).limit(100).lean()),
    ...(await Request.collection
      .find({ normalizedQuery: { $exists: false } })
      .sort({ createdAt: -1 })
      .limit(100)
      .toArray()),
  ];
router.get(["/admin/dashboard", "/admin/datasets"], async (req, res) =>
  res.json({
    users: await User.countDocuments(),
    completed: await Audit.countDocuments({ status: "Completed" }),
    failed: await Audit.countDocuments({ status: "Failed" }),
    products: cat.all.size + cat.brandCount,
    missing:
      cat.brandCount + [...cat.all.values()].filter((p) => !p.price).length,
    logs: await Log.find().sort({ createdAt: -1 }).limit(20),
    requests: await queue("pending"),
    reports: await reports(),
    custom: await Product.find().limit(100),
    usage: ai.stats,
  }),
);
router.get("/admin/usage", (req, res) => res.json(ai.stats));
router.get("/admin/products", async (req, res) =>
  res.json(await Product.find().limit(200)),
);
router.get("/admin/requests", async (req, res) =>
  res.json(
    await queue(z.enum(["pending", "added", "dismissed"]).default("pending").parse(req.query.status)),
  ),
);
router.patch("/admin/requests/:id", async (req, res) => {
  const row = await Request.findOneAndUpdate(
    { _id: oid.parse(req.params.id), ...queued },
    { $set: { status: z.enum(["pending", "added", "dismissed"]).parse(req.body.status) } },
    { returnDocument: "after" },
  );
  res.json(row || fail("Unknown request.", 404));
});
router.patch("/admin/reports/:id", async (req, res) => {
  const id = oid.parse(req.params.id),
    status = z.enum(["Pending", "Reviewed", "Rejected", "Published"]).parse(req.body.status);
  if (!(await Report.findByIdAndUpdate(id, { status })))
    await Request.collection.updateOne(
      { _id: new (require("mongoose").Types.ObjectId)(id), normalizedQuery: { $exists: false } },
      { $set: { status } },
    );
  res.json({ ok: true });
});
const product = z.object({
  key: z.string().regex(/^custom-[a-z0-9-]+$/),
  name: text,
  kind: text,
  pack: text,
  count: z.coerce.number().int().positive(),
  price: z.coerce.number().positive().nullable(),
  composition: z.string().max(180).optional(),
  maker: z.string().max(100).optional(),
  barcode: z.string().max(32).optional(),
  date: day,
  source: text,
  active: z.boolean().default(true),
  details: z.object({ purpose: text }).optional(),
});
const ref = z
  .object({
    key: text,
    type: z.enum(["offer", "package", "reference"]),
    name: text,
    scope: text,
    unit: text,
    date: day,
    until: day,
    source: text,
    price: z.coerce.number().positive(),
    product: text.optional(),
    count: z.coerce.number().int().positive().optional(),
    pin: z
      .string()
      .regex(/^\d{6}$/)
      .optional(),
    url: z
      .url()
      .regex(/^https:\/\//)
      .optional(),
    includes: z.array(text).optional(),
    excludes: z.array(text).optional(),
  })
  .refine(
    (r) => r.until >= r.date && (r.type !== "offer" || (r.product && r.count)),
  );
async function upsert(req, res) {
  if (req.file && req.body.sourceName) {
    const raw = req.file.buffer.toString();
    let rows;
    try {
      rows = raw.trim().startsWith("[") ? JSON.parse(raw) : parse(raw, { columns: true, bom: true, skip_empty_lines: true, relax_column_count: true });
    } catch {
      fail("Use valid JSON or CSV.");
    }
    const dryRun = req.body.preview === "true";
    const summary = await require("../services/importers")
      .importRows(rows, { source: req.body.sourceName, date: req.body.effectiveDate, dryRun })
      .catch((e) => fail(e.message));
    if (!dryRun) {
      await Log.create({ user: req.user.id, action: "Dataset import " + req.body.sourceName, count: summary.valid });
      await cat.refresh();
    }
    return res.json({ ...summary, count: summary.valid });
  }
  let input = req.body.rows || [req.body];
  if (req.file) {
    const raw = req.file.buffer.toString();
    try {
      input = raw.trim().startsWith("[")
        ? JSON.parse(raw)
        : parse(raw, { columns: true, bom: true, skip_empty_lines: true });
    } catch {
      fail("Use valid JSON or CSV.");
    }
  }
  const rows = z
    .array(z.union([ref, product]))
    .min(1)
    .max(10000)
    .parse(input);
  const keys = new Set(rows.map((r) => r.key));
  if (keys.size !== rows.length) fail("Use one row per unique key.");
  const newKeys = new Set(
    rows.filter((r) => !r.type && r.active).map((r) => r.key),
  );
  if (
    rows.some(
      (r) =>
        r.type === "offer" &&
        !cat.all.has(r.product) &&
        !newKeys.has(r.product),
    )
  )
    fail("Add the product before publishing its offer.");
  if (req.body.preview === "true")
    return res.json({ count: rows.length, preview: rows.slice(0, 5) });
  for (const m of [Rate, Product]) {
    const ops = rows
      .filter((r) => !!r.type === (m === Rate))
      .map((r) => ({
        updateOne: {
          filter: { key: r.key },
          update: { $set: r.type ? { key: r.key, data: r } : r },
          upsert: true,
        },
      }));
    if (ops.length) await m.bulkWrite(ops);
  }
  await Log.create({
    user: req.user.id,
    action: "Catalogue import",
    count: rows.length,
  });
  await cat.refresh();
  res.json({ count: rows.length });
}
router.post("/admin/datasets/import", reader.upload.single("file"), upsert);
router.post("/admin/products", upsert);
router.patch("/admin/products/:key", async (req, res) => {
  const p = await Product.findOne({ key: req.params.key });
  if (!p) fail("Unknown product.");
  req.body = { ...p.toObject(), ...req.body, key: p.key };
  await upsert(req, res);
});
module.exports = router;
