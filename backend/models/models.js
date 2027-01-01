const m = require("mongoose");
const M = m.Schema.Types.Mixed,
  ID = m.Schema.Types.ObjectId,
  owner = { type: ID, required: true, index: true };
function model(name, fields, indexes = []) {
  const s = new m.Schema(fields, {
    timestamps: true,
    optimisticConcurrency: true,
  });
  for (const [i, opts] of indexes) s.index(i, opts);
  return m.model(name, s);
}
const User = model("User", {
  name: String,
  email: { type: String, unique: true },
  hash: String,
  verified: Boolean,
  googleId: String,
  preferences: { type: M, default: {} },
  saved: [String],
  token: String,
  action: String,
  until: Date,
});
const Session = model("AuthSession", {
  owner,
  refresh: String,
  expiry: { type: Date, expires: 0 },
});
const Audit = model(
  "AuditSession",
  {
    owner,
    sessionId: { type: String, unique: true },
    family: String,
    status: String,
    stage: String,
    demo: Boolean,
    consent: Boolean,
    warnings: [String],
    primary: String,
    header: M,
    items: [M],
    findings: [M],
    summary: M,
    revision: { type: Number, default: 0 },
    fingerprint: String,
    letter: String,
    chat: [M],
    resolution: M,
  },
  [[{ owner: 1, createdAt: -1 }]],
);
const Document = model(
  "Document",
  {
    owner,
    audit: ID,
    filename: String,
    hash: String,
    mime: String,
    path: String,
    cloud: String,
    type: String,
    header: M,
    locked: Boolean,
    expires: Date,
    pages: [M],
  },
  [[{ audit: 1, hash: 1 }, { unique: true }]],
);
const Family = model("FamilyProfile", {
  owner,
  name: String,
  relationship: String,
  birth: String,
});
const Expense = model("Expense", {
  owner,
  family: String,
  name: String,
  date: String,
  amount: Number,
  category: String,
});
const Product = model("MedicalProduct", {
  key: { type: String, unique: true },
  name: String,
  kind: String,
  pack: String,
  count: Number,
  price: Number,
  composition: String,
  maker: String,
  barcode: { type: String, index: true },
  source: String,
  date: String,
  active: Boolean,
  details: M,
  trustLevel: { type: String, enum: ["verified_official", "secondary_compiled", "community_snapshot", "demo"] },
  sourceName: String,
  sourceDate: Date,
  effectiveDate: Date,
  isCeilingPrice: Boolean,
  isDiscontinued: Boolean,
  normalizedName: String,
  normalizedComposition: String,
  manufacturer: String,
  genericName: String,
  strength: String,
  form: String,
  category: String,
  therapeuticCategory: String,
  packQuantity: Number,
  packUnit: String,
  pricePaise: Number,
  matchKey: String,
  searchKeywords: [String],
}, [
  [{ trustLevel: 1, normalizedName: 1 }],
  [{ trustLevel: 1, normalizedComposition: 1 }],
  [{ trustLevel: 1, matchKey: 1 }],
  [{ manufacturer: 1 }],
  [{ normalizedName: "text", normalizedComposition: "text" }],
]);
// Search terms with no catalogue match. Only what the user typed and how often:
// never anything returned by AI or a live web lookup.
const requestSchema = new m.Schema(
  {
    query: String,
    normalizedQuery: String,
    requestCount: Number,
    status: { type: String, enum: ["pending", "added", "dismissed"] },
    lastRequestedAt: Date,
  },
  { versionKey: false },
);
requestSchema.index({ normalizedQuery: 1 }, { unique: true, sparse: true });
requestSchema.index({ status: 1, requestCount: -1 });
const Request = m.model("ProductRequest", requestSchema);
// Notes a user writes through "Report a problem or request a product".
const Report = model("ProductReport", {
  name: String,
  note: String,
  status: String,
});
const Log = model("AdminActivity", { action: String, user: ID, count: Number });
const Rate = model("ReferencePrice", {
  key: { type: String, unique: true },
  data: M,
  name: String,
  composition: String,
  maker: String,
  pack: String,
  trustLevel: { type: String, enum: ["verified_official", "secondary_compiled", "community_snapshot", "demo"] },
  sourceName: String,
  sourceDate: Date,
  effectiveDate: Date,
  isCeilingPrice: Boolean,
  isDiscontinued: Boolean,
  normalizedName: String,
  normalizedComposition: String,
  manufacturer: String,
  genericName: String,
  strength: String,
  form: String,
  category: String,
  therapeuticCategory: String,
  packQuantity: Number,
  packUnit: String,
  pricePaise: Number,
  matchKey: String,
  searchKeywords: [String],
}, [
  [{ trustLevel: 1, normalizedName: 1 }],
  [{ trustLevel: 1, normalizedComposition: 1 }],
  [{ trustLevel: 1, matchKey: 1 }],
  [{ manufacturer: 1 }],
  [{ normalizedName: "text", normalizedComposition: "text" }],
]);
module.exports = {
  User,
  Session,
  Audit,
  Document,
  Family,
  Expense,
  Product,
  Request,
  Report,
  Log,
  Rate,
};
