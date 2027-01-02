const { User, Audit, Family, Expense, Session } = require("../models/models");
const { auth, view, email, clear } = require("./auth"),
  { oid, z, fail, text, day, amount, round } = require("../utils/lib");
const { remove } = require("./audits");
const router = require("express").Router();
const own = (req) => ({ owner: req.user.id });
const profile = z.object({
  name: text,
  relationship: text,
  birth: z.union([day, z.literal("")]).optional(),
});
const expense = z.object({
  name: text,
  amount,
  category: text,
  date: day,
  family: z.string().max(24).optional(),
});
async function summary(req) {
  const filter = own(req);
  const [audits, family, manual] = await Promise.all([
    Audit.find(filter)
      .select("-items -letter -chat")
      .sort({ updatedAt: -1 })
      .lean(),
    Family.find(filter),
    Expense.find(filter),
  ]);
  const seen = new Set(),
    expenses = [...manual];
  for (const a of audits) {
    if (a.demo || a.status !== "Completed" || a.header?.total == null) continue;
    const h = a.header,
      keys = ["file:" + a.fingerprint];
    if (h.number && h.hospital)
      keys.push(
        [h.hospital, h.number, a.family, h.date].join(":").toLowerCase(),
      );
    if (keys.some((k) => seen.has(k))) continue;
    keys.forEach((k) => seen.add(k));
    expenses.push({
      name: h.hospital || "Hospital",
      family: a.family,
      date: /^\d{4}-\d\d-\d\d$/.test(h.date)
        ? h.date
        : a.createdAt.toISOString().slice(0, 10),
      amount: a.resolution?.revised ?? h.total,
      category: "Hospital",
      categories: a.summary.categories,
      audit: a.sessionId,
    });
  }
  return {
    audits,
    family,
    expenses,
    total: round(expenses.reduce((n, x) => n + x.amount, 0)),
  };
}
router.use(["/account", "/expenses", "/family", "/saved-products"], auth);
router.get(
  ["/account/dashboard", "/expenses/summary", "/expenses/trends"],
  async (req, res) => res.json(await summary(req)),
);
router.get("/account/profile", (req, res) => res.json(view(req.user)));
router.patch(
  ["/account/preferences", "/account/profile"],
  async ({ body, user }, res) => {
    const prefs = z.object({
      pin: z.string().regex(/^([1-9]\d{5})?$/),
      research: z.boolean(),
      retention: z
        .number()
        .int()
        .min(1)
        .max(+process.env.DOCUMENT_RETENTION_DAYS || 30),
    });
    if (body.preferences) user.preferences = prefs.parse(body.preferences);
    if (body.name) user.name = text.parse(body.name);
    if (body.email && email.parse(body.email) !== user.email) {
      if (
        user.googleId ||
        !(await require("bcryptjs").compare(String(body.password), user.hash))
      )
        fail(
          "Changing email requires your current password and a password account.",
        );
      user.email = email.parse(body.email);
      user.verified = false;
      user.token = undefined;
    }
    await user.save();
    res.json(view(user));
  },
);
for (const [url, model, schema] of [
  ["/family", Family, profile],
  ["/expenses", Expense, expense],
]) {
  router.get(url, async (req, res) => res.json(await model.find(own(req))));
  router.post(url, async (req, res) => {
    const data = schema.parse(req.body);
    if (
      data.family &&
      !(await Family.exists({ ...own(req), _id: oid.parse(data.family) }))
    )
      fail("Unknown profile.");
    res.json(await model.create({ ...data, ...own(req) }));
  });
  router.patch(url + "/:id", async (req, res) => {
    const data = schema.parse(req.body);
    if (
      data.family &&
      !(await Family.exists({ ...own(req), _id: oid.parse(data.family) }))
    )
      fail("Unknown profile.");
    res.json(
      (await model.findOneAndUpdate(
        { ...own(req), _id: oid.parse(req.params.id) },
        data,
        { returnDocument: "after" },
      )) || fail("Record unavailable.", 404),
    );
  });
  router.delete(url + "/:id", async (req, res) => {
    const id = oid.parse(req.params.id);
    if (model === Family)
      for (const m of [Audit, Expense])
        await m.updateMany(
          { ...own(req), family: id },
          { $set: { family: "" } },
        );
    await model.deleteOne({ ...own(req), _id: id });
    res.json({ ok: true });
  });
}
router.get("/saved-products", (req, res) =>
  res.json(
    req.user.saved
      .map((k) => require("../services/catalogue/catalogue").all.get(k))
      .filter(Boolean),
  ),
);
for (const method of ["post", "delete"])
  router[method](
    method === "post" ? "/saved-products" : "/saved-products/:key",
    async (req, res) => {
      const k = text.parse(req.params.key || req.body.key);
      if (method === "post" && !require("../services/catalogue/catalogue").all.has(k))
        fail("Unknown product.");
      const u = await User.findByIdAndUpdate(
        req.user.id,
        { [method === "post" ? "$addToSet" : "$pull"]: { saved: k } },
        { returnDocument: "after" },
      );
      res.json(view(u));
    },
  );
router.get("/account/export", async (req, res) =>
  res
    .attachment("BillLens.json")
    .json({
      user: view(req.user),
      ...(await summary(req)),
      audits: await Audit.find(own(req)),
    }),
);
router.delete("/account", async (req, res) => {
  if (req.body.confirm !== "DELETE") fail("Type DELETE to confirm.");
  for (const a of await Audit.find(own(req))) await remove(a);
  for (const m of [Session, Family, Expense]) await m.deleteMany(own(req));
  await req.user.deleteOne();
  clear(res);
  res.json({ ok: true });
});
module.exports = router;
