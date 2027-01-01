// node scripts/importDatasets.js --source JUNIORALIVE_GITHUB --file data.csv --date 2026-01-01 [--dry-run]
require("dotenv").config({ path: require("node:path").join(__dirname, "../.env"), quiet: true });
const fs = require("node:fs");
const mongoose = require("mongoose");
const { parseArgs } = require("node:util");
const { importRows, readRows } = require("../services/importers");

(async () => {
  const { values: v } = parseArgs({ options: { source: { type: "string" }, file: { type: "string" }, date: { type: "string" }, "dry-run": { type: "boolean" } } });
  if (!v.file || !fs.existsSync(v.file)) throw Error("Give an existing file with --file.");
  const dryRun = !!v["dry-run"];
  if (!dryRun) {
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 6000 });
    const db = require("../models/models");
    await Promise.all([db.Product.createIndexes(), db.Rate.createIndexes()]);
  }
  const review = [];
  const { preview, ...summary } = await importRows(readRows(v.file), { source: v.source, date: v.date, dryRun, onReview: (r) => review.push(JSON.stringify(r)) });
  if (dryRun) console.log(preview);
  if (review.length) fs.writeFileSync(v.file + ".review.jsonl", review.join("\n"));
  console.log(summary);
  await mongoose.disconnect();
})().catch((e) => {
  console.error("Import failed:", e.message);
  process.exit(1);
});
