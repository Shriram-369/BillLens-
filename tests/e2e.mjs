import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
const base = "http://127.0.0.1:5000/api";
function client() {
  const jar = {};
  return async (url, data, method = data ? "POST" : "GET", expected) => {
    const body = data instanceof FormData ? data : JSON.stringify(data);
    const r = await fetch(base + url, {
      method,
      headers: {
        "x-billlens": "1",
        cookie: Object.entries(jar)
          .map(([k, v]) => k + "=" + v)
          .join("; "),
        ...(!(data instanceof FormData)
          ? { "content-type": "application/json" }
          : {}),
      },
      body,
    });
    for (const line of r.headers.getSetCookie()) {
      const [k, v] = line.split(";")[0].split("=");
      jar[k] = v;
    }
    if (expected) {
      assert.equal(r.status, expected, url);
      return;
    }
    if (!r.ok) throw Error(url + " " + r.status + " " + (await r.text()));
    if (r.headers.get("content-type")?.includes("pdf"))
      return Buffer.from(await r.arrayBuffer());
    return r.json();
  };
}
const a = client(),
  b = client();
for (const client of [a, b])
  await client("/auth/register", {
    name: "Demo",
    email: randomUUID() + "@example.org",
    password: randomUUID(),
  });
await a("/auth/refresh", {});
const fam = await a("/family", { name: "Parent", relationship: "Parent" });
await a("/expenses", {
  family: fam._id,
  name: "Example",
  category: "Visit",
  amount: 123,
  date: "2026-12-22",
});
const session = await a("/audits", { family: fam._id });
const url = "/audits/" + session.sessionId;
const files = new FormData();
for (const f of fs.readdirSync("examples").filter((f) => /^0[1-4]/.test(f))) {
  const file = new Blob([fs.readFileSync("examples/" + f)]);
  files.append("files", file, f);
  if (f.startsWith("01")) files.append("files", file, f);
}
await a(url + "/upload", files);
await a(url + "/process", {});
for (let i = 0; i < 60; i++) {
  const x = await a(url + "/status");
  if (x.status === "Review") break;
  if (x.status === "Failed") throw Error(JSON.stringify(x));
  await new Promise((r) => setTimeout(r, 250));
}
// Reading stops for review: lines are there, nothing is audited until asked.
const read = await a(url);
assert.equal(read.status, "Review");
assert.equal(read.items.length, 8);
assert.equal(read.findings.length, 0);
await a(url + "/report", undefined, "GET", 409);
await a(url + "/analyze", {});
const audit = await a(url);
assert.equal(audit.status, "Completed");
console.log(
  audit.status,
  audit.header,
  audit.summary,
  audit.findings.map((f) => f.types),
);
// One row per charge, however many reasons it has.
assert.equal(new Set(audit.findings.map((f) => f.itemId)).size, audit.findings.length);
assert.equal(audit.items.length, 8);
assert.equal(
  audit.items.find((i) => /gloves/i.test(i.name)).reference.price,
  25,
);
assert.equal(
  audit.items.find((i) => /paracetamol/i.test(i.name)).product,
  "ja-511",
);
assert.equal(audit.documents.length, 4);
assert.equal(audit.header.total, 14000);
assert.equal(audit.summary.estimate, 11350);
assert.equal((await a("/audits/" + audit._id)).sessionId, session.sessionId);
for (const t of [
  "Calculation mismatch",
  "Receipt overlap",
  "Possible duplicate",
  "Supporting record missing",
  "Indicative price difference",
])
  assert(
    audit.findings.some((f) => f.types.includes(t)),
    t,
  );
await b(url, undefined, "GET", 404);
await b(url + "/documents/" + audit.primary + "/file", undefined, "GET", 404);
await b(url + "/ask", { question: "CBC" }, "POST", 404);
assert.match(
  (await a(url + "/ask", { question: "MRI Brain Plain" }))[0].answer,
  /7500/,
);
const draft = await a(url + "/clarification-letter", { save: true });
assert.match(draft.draft, /Sample Valley/);
for (const file of [
  await a(url + "/report"),
  await a(url + "/clarification-letter", { ...draft, pdf: true }),
])
  assert.equal(file.toString("utf8", 0, 4), "%PDF");
const edit = {
  items: audit.items.map((i) =>
    i.name === "Nursing" ? { ...i, rate: 550 } : i,
  ),
  revision: audit.revision,
  header: audit.header,
};
const updated = await a(url + "/extracted-data", edit, "PUT");
assert(!updated.findings.some((f) => f.types.includes("Calculation mismatch")));
assert(!updated.letter);
await a(url + "/extracted-data", edit, "PUT", 409);
assert.equal((await a("/account/dashboard")).total, 123);
const rx = new FormData();
rx.append(
  "file",
  new Blob([fs.readFileSync("examples/05_prescription.pdf")]),
  "rx.pdf",
);
const scanned = await a("/prescriptions/scan", rx);
console.log(scanned.lines.map((l) => [l.key, l.quantity]));
assert.equal(scanned.lines[0].key, "ja-511");
const estimate = await a("/prescriptions/estimate", {
  lines: scanned.lines.filter((x) => x.key),
});
assert(estimate.total > 0);
await a("/saved-products", { key: "ja-511" });
assert.equal((await a("/saved-products")).length, 1);
await a("/admin/dashboard", undefined, "GET", 403);
for (const client of [a, b]) {
  await client("/account", { confirm: "DELETE" }, "DELETE");
  await client("/auth/me", undefined, "GET", 401);
}
console.log("End-to-end checks passed");
