const consentGiven = require("../utils/consent");
const express = require("express"),
  fs = require("fs"),
  path = require("path");
const router = express.Router();
const { Audit, Family, Document } = require("../models/models");
const { auth } = require("./auth");
const { fail, z, oid, digest, text, round } = require("../utils/lib");
const { randomUUID } = require("crypto");
const reader = require("../services/extraction/reader"),
  engine = require("../services/audit/audit"),
  ai = require("../services/gemini/ai"),
  pdf = require("../services/reports/pdf");
const demoDir = path.join(__dirname, "../../examples");
const samples = () =>
  fs
    .readdirSync(demoDir)
    .filter((f) => /^0[1-4].*pdf$/.test(f))
    .sort()
    .map((originalname) => ({
      originalname,
      buffer: fs.readFileSync(path.join(demoDir, originalname)),
    }));
const docs = (a) =>
  Document.find({ audit: a.id, owner: a.owner }).sort({ _id: 1 });
const states = [
  "Uploading",
  "Reading documents",
  "Review extracted details",
];
async function add(a, files, user) {
  const max = +process.env.DOCUMENT_RETENTION_DAYS || 30,
    days = Math.min(user.preferences?.retention || max, max);
  const old = await docs(a),
    seen = new Set(old.map((d) => d.hash));
  for (const f of files) {
    const mime = reader.mime(f.buffer),
      hash = digest(f.buffer);
    if (seen.has(hash)) continue;
    if (seen.size >= (+process.env.MAX_FILES_PER_AUDIT || 10))
      fail("Upload limit reached.");
    seen.add(hash);
    const saved = await reader.store(f.buffer);
    try {
      await Document.create({
        owner: a.owner,
        audit: a.id,
        filename: path.basename(f.originalname).slice(0, 150),
        hash,
        mime,
        ...saved,
        expires: new Date(Date.now() + days * 86400000),
      });
    } catch (e) {
      await reader.discard(saved);
      throw e;
    }
  }
}
async function processAudit(a) {
  try {
    a.warnings = [];
    const documents = await docs(a);
    // Documents and their pages are read in parallel; the AI helper limits
    // how many requests are in flight. Warnings stay in document order.
    const read = await Promise.all(
      documents.map(async (d) => {
        const warnings = [];
        // README files are notes about an upload, not medical documents.
        if (/(^|[\s_\-.\d])read[\s_-]?me([\s_\-.]|$)/i.test(d.filename)) {
          d.type = "other";
          d.pages = [];
          await d.save();
          return warnings;
        }
        try {
          const pages = await reader.read(await reader.load(d));
          const content = pages.map((p) => p.text).join("\n");
          if (!d.locked) d.type = reader.classify(d.filename, content);
          d.header = reader.header(content);
          if (content.length > 500000) throw Error("Split PDF");
          const detail = pages.findIndex((p) => reader.BREAKUP.test(p.text));
          if (["bill", "estimate", "pharmacy"].includes(d.type))
            await Promise.all(
              pages.map(async (p, n) => (p.items = n < detail ? [] : await reader.extract(p))),
            );
          for (const p of pages) {
            if (!p.text.trim()) warnings.push(d.filename + " · unreadable page");
            if (p.fallback || p.method !== "PDF") {
              console.log("[extraction]", { method: p.method, fallback: !!p.fallback });
              const note = "Some pages were read from a photo or scan. Compare amounts with your original.";
              if (p.method !== "PDF" && !warnings.includes(note)) warnings.push(note);
            }
          }
          d.pages = pages;
          await d.save();
        } catch {
          d.pages = [];
          warnings.push("Unable to read " + d.filename + ". Try an unlocked PDF or clear photo.");
        }
        return warnings;
      }),
    );
    a.warnings.push(...read.flat());
    const usable = documents.filter((d) =>
      d.pages.some((p) => p.items?.length),
    );
    const main =
      usable.find(
        (d) => d.id === a.primary && ["bill", "pharmacy"].includes(d.type),
      ) ||
      usable.find((d) => d.type === "bill") ||
      usable.find((d) => d.type === "pharmacy");
    if (!main)
      fail("No readable final bill. Add a clearer bill with item amounts.");
    a.primary = main.id;
    a.fingerprint = main.hash;
    a.header = main.header;
    a.demo = samples().some((f) => digest(f.buffer) === main.hash);
    if (documents.filter((d) => d.type === "bill").length > 1)
      a.warnings.push(
        "Multiple bills detected. Only " +
          main.filename +
          " contributes to totals.",
      );
    if (
      !documents.some((d) =>
        ["diagnostic", "discharge", "prescription"].includes(d.type),
      )
    )
      a.warnings.push(
        "No supporting clinical records. Documentation checks skipped.",
      );
    a.items = main.pages.flatMap((p, j) =>
      (p.items || []).map((i) => ({
        ...i,
        id: randomUUID(),
        page: j + 1,
        document: main.id,
        method: p.method,
        confidence: p.confidence,
        box: p.boxes?.find((l) => l.text.trim() === i.source)?.box,
        // Only photo-read lines can be uncertain; text-layer values are checked
        // against the source line during extraction.
        uncertain:
          p.method !== "PDF" &&
          !(
            (p.confidence == null || p.confidence >= 80) &&
            i.total != null &&
            i.rate != null &&
            i.quantity > 0 &&
            Math.abs(Math.round(i.total * 100) - Math.round(i.quantity * i.rate * 100)) <= 1
          ),
      })),
    );
    if (a.items.length > 2200) fail("Split this bill into smaller files.");
    // The audit waits until the reader's values have been looked over.
    a.status = "Review";
    a.stage = states[2];
    await a.save();
  } catch (e) {
    await Audit.updateOne(
      { _id: a.id, status: "Processing" },
      {
        $set: {
          status: "Failed",
          stage: e.public ? e.message : "Processing stopped. Please retry.",
          warnings: a.warnings,
        },
      },
    );
  }
}
async function start(a) {
  const active = await Audit.findOneAndUpdate(
    { _id: a.id, status: { $in: ["Uploaded", "Failed"] }, __v: a.__v },
    { $set: { status: "Processing", stage: states[1] }, $inc: { __v: 1 } },
    { returnDocument: "after" },
  );
  if (!active)
    fail("Processing is already in progress or the record changed.", 409);
  setImmediate(() => processAudit(active).catch(() => {}));
  return active;
}
async function create(req, files = [], demo = false) {
  const family = req.body?.family;
  if (
    family &&
    !(await Family.exists({ _id: oid.parse(family), owner: req.user.id }))
  )
    fail("Unknown profile.");
  const a = await Audit.create({
    owner: req.user.id,
    family: family || "",
    sessionId: randomUUID(),
    status: "Uploaded",
    stage: states[0],
    demo,
    consent: ai.available(),
  });
  if (files.length) {
    await add(a, files, req.user);
    return start(a);
  }
  return a;
}
async function remove(a) {
  if (a.status === "Processing")
    fail("Please wait for processing to finish.", 409);
  for (const d of await docs(a)) {
    await reader.discard(d);
    await d.deleteOne();
  }
  await a.deleteOne();
}
router.use(auth);
router.get("/", async (req, res) =>
  res.json(
    await Audit.find({ owner: req.user.id })
      .select("-items -chat -letter -findings")
      .sort({ createdAt: -1 }),
  ),
);
router.post("/", async (req, res) => res.status(201).json(await create(req)));
router.post("/demo", async (req, res) =>
  res.status(201).json(await create(req, samples(), true)),
);
// Optional gate: with REQUIRE_AI_CONSENT=true the upload box must be ticked.
router.use("/:id/upload", (req, res, next) => (consentGiven(req) ? next() : fail("Tick the AI processing box before uploading.")));
router.param("id", async (req, res, next, id) => {
  const a = await Audit.findOne({
    owner: req.user.id,
    ...(/^[a-f0-9]{24}$/i.test(id) ? { _id: id } : { sessionId: id }),
  });
  if (!a) fail("Audit unavailable.", 404);
  // Audits saved before findings were grouped are recalculated once.
  if (a.status === "Completed" && !a.summary?.notes) {
    const { letter, chat, revision } = a;
    engine.run(a, await docs(a));
    Object.assign(a, { letter, chat, revision });
    await a.save();
  }
  req.audit = a;
  next();
});
router.get("/:id/status", ({ audit: a }, res) =>
  res.json({ status: a.status, stage: a.stage, warnings: a.warnings }),
);
router.get(["/:id", "/:id/extracted-data"], async ({ audit: a }, res) =>
  res.json({
    ...a.toObject(),
    documents: (await docs(a)).map((d) => ({
      id: d.id,
      type: d.type,
      filename: d.filename,
      expired: !d.path && !d.cloud,
    })),
  }),
);
router.delete("/:id", async ({ audit: a }, res) => {
  await remove(a);
  res.json({ ok: true });
});
router.post(
  "/:id/upload",
  reader.upload.array("files"),
  async ({ audit: a, files, user }, res) => {
    if (!files?.length || ["Processing", "Review", "Completed"].includes(a.status))
      fail("Create a new audit or add a file to an unfinished upload.");
    await add(a, files, user);
    res.json({ ok: true });
  },
);
router.patch("/:id/documents/:doc", async ({ audit: a, params, body }, res) => {
  if (a.status === "Processing") fail("Still processing.", 409);
  const d = await Document.findOne({ _id: oid.parse(params.doc), audit: a.id });
  if (!d) fail("Unknown document.", 404);
  if ((await docs(a)).some((x) => !x.path && !x.cloud))
    fail(
      "Original files have expired. You can still edit extracted lines.",
      410,
    );
  d.type = z.enum(reader.types).parse(body.type);
  d.locked = true;
  await d.save();
  if (body.primary && ["bill", "pharmacy"].includes(d.type)) a.primary = d.id;
  a.status = "Uploaded";
  a.items = [];
  a.findings = [];
  a.summary = undefined;
  a.chat = [];
  a.letter = "";
  await a.save();
  res.json(await start(a));
});
router.get(
  "/:id/documents/:doc/file",
  async ({ audit: a, params, query }, res) => {
    const d = await Document.findOne({
      _id: oid.parse(params.doc),
      audit: a.id,
    });
    if (!d) fail("Unknown file.", 404);
    const b = await reader.load(d);
    if (query.processed && d.mime !== "application/pdf")
      return res.type("png").send(await reader.image(b));
    res.type(d.mime).send(b);
  },
);
router.post(["/:id/process", "/:id/extract"], async ({ audit }, res) =>
  res.status(202).json(await start(audit)),
);
function applyEdits(a, body) {
  if (body.revision !== a.revision)
    fail("This bill changed. Reload it first.", 409);
  const optional = z.string().max(120).optional();
  a.header = {
    ...a.header,
    ...z
      .object({
        hospital: optional,
        number: optional,
        patient: optional,
        date: optional,
        total: z.number().nullable().optional(),
        subtotal: z.number().nullable().optional(),
        discount: z.number().nullable().optional(),
        tax: z.number().nullable().optional(),
        scope: optional,
        scheme: optional,
        tier: optional,
        classification: optional,
        ward: optional,
        exTax: z.boolean().optional(),
      })
      .parse(body.header),
  };
  const used = new Set();
  a.items = z
    .array(
      reader.shape.extend({
        id: z.string().optional(),
        confirmed: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(2200)
    .parse(body.items)
    .map((row) => {
      const prev = a.items.find((i) => i.id === row.id);
      if (row.id && (!prev || used.has(row.id)))
        fail("Invalid line identifier.");
      if (row.id) used.add(row.id);
      return {
        ...prev,
        ...row,
        id: row.id || randomUUID(),
        source: prev?.source || "Manually entered",
        method: prev?.method || "Manual",
      };
    });
}
const auditable = (a) => {
  if (!["Review", "Completed"].includes(a.status)) fail("Read the documents first.", 409);
};
router.put("/:id/extracted-data", async ({ audit: a, body }, res) => {
  auditable(a);
  applyEdits(a, body);
  engine.run(a, await docs(a));
  await a.save();
  res.json(a);
});
// "Next: Run Audit". Values corrected on that screen are sent along with it.
router.post("/:id/analyze", async ({ audit: a, body }, res) => {
  auditable(a);
  if (body?.items) applyEdits(a, body);
  engine.run(a, await docs(a));
  await a.save();
  res.json(a);
});
router.post("/translate", require("express-rate-limit").rateLimit({ windowMs: 3600000, limit: 120 }), async (req, res) => {
  const { texts, lang } = req.body || {};
  if (!["mr", "hi"].includes(lang) || !Array.isArray(texts) || !texts.length || texts.length > 20 || texts.some((t) => typeof t !== "string") || texts.join("").length > 8000)
    return res.status(400).json({ error: "Nothing to translate." });
  try {
    // Every name this account has on file is removed before the text is sent.
    const [audits, family] = await Promise.all([
      Audit.find({ owner: req.user.id }).select("header").lean(),
      Family.find({ owner: req.user.id }).select("name").lean(),
    ]);
    const names = [req.user.name, req.user.email, ...family.map((f) => f.name),
      ...audits.flatMap((a) => [a.header?.patient, a.header?.hospital, a.header?.number])];
    res.json({ translations: await require("../services/gemini/translate")(texts, lang, undefined, names) });
  } catch (e) {
    console.error("[translate]", e.status || "", e.message);
    res.status(503).json({ error: "Translation is unavailable." });
  }
});
router.use("/:id", (req, res, next) => {
  if (req.audit.status !== "Completed") fail("Complete the audit first.", 409);
  next();
});
router.get("/:id/findings", ({ audit }, res) => res.json(audit.findings));
router.get("/:id/items", ({ audit }, res) => res.json(audit.items));
router.get("/:id/items/:item/page", async ({ audit: a, params }, res) => {
  const item = a.items.find((x) => x.id === params.item);
  const d = item?.document && (await Document.findOne({ _id: oid.parse(item.document), audit: a.id }));
  if (!d || d.mime !== "application/pdf") fail("No PDF page for this item.", 404);
  res.set("Cache-Control", "no-store");
  res.json(await require("../services/extraction/highlight")(await reader.load(d), item.page, item, a.items
    .slice(0, a.items.indexOf(item))
    .filter((x) => x.document === item.document && x.page === item.page && x.source === item.source).length));
});
router.get("/:id/items/:item", ({ audit, params }, res) =>
  res.json(
    audit.items.find((i) => i.id === params.item) || fail("Missing item.", 404),
  ),
);
router.get("/:id/evidence", ({ audit }, res) =>
  res.json(
    audit.items.map(({ id, source, page, box, document }) => ({
      id,
      source,
      page,
      box,
      document,
    })),
  ),
);
router.get("/:id/estimate-comparison", ({ audit }, res) =>
  res.json(audit.summary.changes),
);
router.get("/:id/report", ({ audit }, res) => pdf(res, audit));
router.patch("/:id/resolution", async ({ audit, body }, res) => {
  audit.resolution = z
    .object({
      status: z.enum([
        "Pending review",
        "Clarification requested",
        "Hospital responded",
        "Bill revised",
        "Refund received",
        "Resolved",
        "Closed without changes",
      ]),
      note: z.string().max(3000),
      date: z.string().max(10),
      refund: z.number().nonnegative(),
      revised: z.number().nullable(),
    })
    .parse(body);
  await audit.save();
  res.json(audit.resolution);
});
router.post("/:id/clarification-letter", async ({ audit: a, body }, res) => {
  let draft = body.draft
    ? z.string().max(24000).parse(body.draft)
    : engine.letter(a, body.selected && z.array(text).parse(body.selected));
  if (body.ai && ai.available()) {
    try {
      const part = draft.split("\n\n");
      const content = part.slice(4, -2).join("\n");
      if (content)
        draft = draft.replace(
          part.slice(4, -2).join("\n\n"),
          await ai.ask(
            "Rewrite only these billing questions politely. Preserve every detail. " +
              content,
          ),
        );
    } catch {}
  }
  if (body.save) {
    a.letter = draft;
    await a.save();
  }
  if (body.pdf) return pdf(res, a, draft);
  res.json({ draft });
});
router.post(
  ["/:id/ask", "/:id/explanation"],
  async ({ audit: a, body }, res) => {
    const q = text.parse(body.question || "Explain my findings"),
      k = engine.key(q);
    const hits = a.items.filter(
      (i) => k.includes(engine.key(i.name)) || engine.key(i.name).includes(k),
    );
    let answer = hits.length
      ? hits
          .slice(0, 5)
          .map(
            (i) =>
              i.name +
              " · ₹" +
              (i.total ?? "?") +
              " " +
              a.findings
                .filter((f) => f.itemId === i.id)
                .flatMap((f) => f.reasons || [f])
                .map((f) => f.why + " " + f.question)
                .join(" "),
          )
          .join("\n")
      : k.includes("estimate") && a.summary.estimate != null
        ? "Estimate ₹" + a.summary.estimate + " · Final ₹" + a.header.total
        : k.includes("total")
          ? "Bill ₹" + a.header.total
          : a.findings
              .slice(0, 6)
              .map((f) => f.name + " · " + f.why)
              .join("\n") || "I could not find this in your bill.";
    let source = "Bill summary";
    if (ai.available()) {
      try {
        const context = JSON.stringify({
          total: a.header.total,
          summary: a.summary,
          items: a.items.slice(0, 100).map((i) => [i.name, i.total]),
          findings: a.findings.map((f) => [f.name, f.why, f.question]),
        }).slice(0, 20000);
        answer = await ai.ask(
          "Only answer from this audit. No advice. State when data is unavailable. Use at most four sentences. " +
            context +
            " Question: " +
            q,
        );
        source = "AI · audit context";
      } catch {}
    }
    a.chat = [...a.chat.slice(-19), { q, answer, source }];
    await a.save();
    res.json(a.chat);
  },
);
module.exports = { router, remove, samples, states };
