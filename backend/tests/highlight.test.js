const test = require("node:test"),
  assert = require("node:assert/strict"),
  PDF = require("pdfkit");
const highlight = require("../services/extraction/highlight");
const translate = require("../services/gemini/translate");
test("the matched line is boxed where it sits on its page", async () => {
  const doc = new PDF(), chunks = [];
  doc.on("data", (c) => chunks.push(c));
  const done = new Promise((r) => doc.on("end", r));
  doc.text("Hospital Bill", 50, 50).addPage().text("CBC 1 650.00 650.00", 50, 400).text("CBC 1 650.00 650.00", 50, 600);
  doc.end();
  await done;
  const r = await highlight(Buffer.concat(chunks), 2, { name: "CBC", total: 650, source: "CBC 1 650.00 650.00" });
  assert.ok(r.box.y > 0.45 && r.box.y < 0.55);
  const second = await highlight(Buffer.concat(chunks), 2, { name: "CBC", total: 650, source: "CBC 1 650.00 650.00" }, 1);
  assert.ok(second.box.y > r.box.y);
  assert.equal((await highlight(Buffer.concat(chunks), 1, { name: "MRI" })).box, null);
});
test("a translation that changes a figure is rejected", async () => {
  const ask = async () => ({ translations: ["कुल ₹650", "कुल ₹560"] });
  assert.deepEqual(await translate(["Total ₹650", "Total ₹650"], "hi", ask), ["कुल ₹650", "Total ₹650"]);
});
