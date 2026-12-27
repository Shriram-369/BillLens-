const crypto = require("node:crypto");
const { z } = require("zod");
const fail = (message, status = 400) => {
  throw Object.assign(new Error(message), { public: true, status });
};
const digest = (s) => crypto.createHash("sha256").update(s).digest("hex");
const token = () => crypto.randomBytes(32).toString("hex");
const text = z.string().trim().min(1).max(160);
const oid = z.string().regex(/^[a-f0-9]{24}$/i);
const day = z.iso.date();
const amount = z.number().finite().nonnegative().max(1e9);
const round = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const norm = (x) =>
  String(x ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, " ")
    .trim();
const now = () => new Date().toISOString().slice(0, 10);
module.exports = {
  z,
  fail,
  digest,
  token,
  text,
  oid,
  day,
  amount,
  round,
  norm,
  now,
};
