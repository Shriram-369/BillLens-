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
});
const Request = model("ProductRequest", {
  name: String,
  note: String,
  status: String,
});
const Log = model("AdminActivity", { action: String, user: ID, count: Number });
const Rate = model("ReferencePrice", {
  key: { type: String, unique: true },
  data: M,
});
module.exports = {
  User,
  Session,
  Audit,
  Document,
  Family,
  Expense,
  Product,
  Request,
  Log,
  Rate,
};
