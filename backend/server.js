const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });
const express = require("express"),
  mongoose = require("mongoose"),
  E = process.env;
const app = express(),
  { rateLimit } = require("express-rate-limit"),
  { identity } = require("./routes/auth"),
  ai = require("./services/gemini/ai"),
  { Audit, Document } = require("./models/models");
const reader = require("./services/extraction/reader");
E.CLIENT_URL ||= "http://localhost:5173";
app.use(
  require("helmet")({ crossOriginResourcePolicy: { policy: "same-site" } }),
  require("cors")({ origin: E.CLIENT_URL, credentials: true }),
  express.json({ limit: "3mb" }),
  require("cookie-parser")(),
);
app.use((req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  if (
    req.method !== "GET" &&
    ((req.headers.origin && req.headers.origin !== E.CLIENT_URL) ||
      req.headers["x-billlens"] !== "1")
  )
    return res
      .status(403)
      .json({ error: "Use the configured BillLens client." });
  next();
});
const ready = () => mongoose.connection.readyState === 1;
app.get(["/api/health", "/api/health/ready"], (req, res) =>
  res
    .status(!ready() && req.path.endsWith("ready") ? 503 : 200)
    .json({
      database: ready(),
      retention: +E.DOCUMENT_RETENTION_DAYS || 30,
      documentAI: ai.available(),
      research: ai.web() || (ai.provider() === "tavily" && !!process.env.TAVILY_API_KEY),
      requireAiConsent: String(E.REQUIRE_AI_CONSENT).toLowerCase() === "true",
      privateCloud: reader.cloud,
      email: !!E.SMTP_HOST,
      google: !!E.GOOGLE_CLIENT_SECRET,
    }),
);
app.use(
  "/api",
  rateLimit({ limit: 500, windowMs: 60000 }),
  async (req, res, next) => {
    if (!ready())
      return res
        .status(503)
        .json({
          error: "Database unavailable. Check MongoDB and restart the API.",
        });
    await identity(req, res, next);
  },
);
app.use(
  [
    "/api/auth/login",
    "/api/auth/register",
    "/api/auth/forgot-password",
    "/api/auth/send-verification",
    "/api/audits/demo",
    "/api/audits/:id/process",
    "/api/audits/:id/ask",
  ],
  rateLimit({
    limit: 30,
    windowMs: 900000,
    message: { error: "Please try again later." },
  }),
);
app.use("/api/auth", require("./routes/auth").router);
app.use("/api/audits", require("./routes/audits").router);
app.use("/api", require("./routes/account"), require("./routes/products"));
app.use((req, res) => res.status(404).json({ error: "Route unavailable." }));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const invalid =
    err.name === "ZodError" ||
    err.name === "CastError" ||
    err.type === "entity.parse.failed";
  const conflict = err.code === 11000 || err.name === "VersionError";
  const upload = err.name === "MulterError";
  res
    .status(
      err.public
        ? err.status
        : invalid
          ? 400
          : conflict
            ? 409
            : upload
              ? 413
              : 500,
    )
    .json({
      error: err.public
        ? err.message
        : invalid
          ? "Check " +
            (err.issues?.[0]?.path?.join(".") || "the submitted fields") +
            "."
          : conflict
            ? "Duplicate or changed record. Refresh and retry."
            : upload
              ? "Check file count and size limits."
              : "Could not complete the request. Please retry.",
    });
});
async function cleanup() {
  for (const doc of await Document.find({
    expires: { $lt: new Date() },
    $or: [{ path: { $exists: true } }, { cloud: { $exists: true } }],
  })) {
    await reader.discard(doc);
    doc.path = undefined;
    doc.cloud = undefined;
    await doc.save();
  }
}
async function start() {
  if (
    !E.MONGODB_URI ||
    ![E.JWT_ACCESS_SECRET, E.JWT_REFRESH_SECRET].every(
      (s) => s?.length >= 32,
    ) ||
    E.JWT_ACCESS_SECRET === E.JWT_REFRESH_SECRET
  )
    throw Error("Run node setup.mjs and configure backend/.env.");
  await mongoose.connect(E.MONGODB_URI, { serverSelectionTimeoutMS: 6000 });
  await require("./services/catalogue/catalogue").refresh();
  await Audit.updateMany(
    { status: "Processing" },
    {
      $set: {
        status: "Failed",
        stage: "Interrupted during restart. Please retry.",
      },
    },
  );
  const sweep = () =>
    cleanup().catch(() => console.warn("Storage cleanup pending."));
  sweep();
  setInterval(sweep, 3600000).unref();
  return app.listen(E.PORT || 5000, () => {
    console.log("BillLens API ready");
    console.log("Live price lookup:", ai.provider() === "tavily" && !ai.available() ? "tavily (GEMINI_API_KEY also needed to read pages)" : ai.provider());
  });
}
if (require.main === module)
  start().catch((e) => {
    console.error(
      e.message.startsWith("Run node")
        ? e.message
        : "Check MongoDB connection and credentials.",
    );
    process.exit(1);
  });
module.exports = { start };
