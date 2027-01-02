// Live checks with your own keys. Prints PASS / FAIL / SKIP and never prints secrets.
// node scripts/verify.js [--image handwriting.jpg] [--pdf scan.pdf] [--email you@example.com]
require("dotenv").config({ path: require("node:path").join(__dirname, "../.env"), quiet: true });
const fs = require("node:fs");
const { parseArgs } = require("node:util");
const E = process.env;
const { values: v } = parseArgs({ options: { image: { type: "string" }, pdf: { type: "string" }, email: { type: "string" } } });
const results = [];
async function check(name, needs, work) {
  if (!needs) return results.push("SKIP " + name + " (not configured or no input)");
  const start = Date.now();
  try {
    results.push(`PASS ${name} · ${await work()} · ${Date.now() - start} ms`);
  } catch (e) {
    process.exitCode = 1;
    results.push(`FAIL ${name} · ${e.status || ""} ${String(e.message).replace(/(key|token)=[^&\s]+/gi, "$1=***").slice(0, 200)}`);
  }
}
(async () => {
  const ai = require("../services/gemini/ai");
  await check("Tavily 'under pad' price pages", E.TAVILY_API_KEY, async () => {
    const r = await require("../services/catalogue/tavilyLookup").read("under pad", ai.ask);
    const prices = [...r.items.map((x) => x.mrp ?? x.price), ...r.seen.map((x) => x.price)].filter(Boolean);
    if (!prices.length) throw Error(`${r.pages.length} pages, no usable price`);
    return `${r.pages.length} pages, ₹${Math.min(...prices)} to ₹${Math.max(...prices)}`;
  });
  await check("Tavily additional sources", E.TAVILY_API_KEY, async () => {
    const s = await require("../services/catalogue/tavilyLookup").sources("under pad");
    if (!s.length) throw Error("no source links");
    return s.length + " links: " + s.map((x) => x.domain).join(", ");
  });
  for (const lang of ["mr", "hi"])
    await check("Gemini translation " + lang, E.GEMINI_API_KEY, async () => {
      const [out] = await require("../services/gemini/translate")(["Please explain the charge of ₹650 for CBC."], lang);
      if (!/[\u0900-\u097F]/.test(out)) throw Error("English returned: translation failed or a figure changed");
      return out;
    });
  for (const [label, file] of [["handwriting or photo", v.image], ["scanned PDF", v.pdf]])
    await check("Reading " + label, file, async () => {
      const pages = await require("../services/extraction/reader").read(fs.readFileSync(file), true);
      const text = pages.map((p) => p.text).join("\n");
      if (!text.trim()) throw Error("no text read");
      return `${pages.length} page(s), method ${pages[0].method}. Compare this with your file:\n${text.slice(0, 800)}\n`;
    });
  await check("Email delivery", E.SMTP_HOST && v.email, async () => {
    const mail = require("nodemailer").createTransport({ host: E.SMTP_HOST, port: +E.SMTP_PORT || 587, secure: +E.SMTP_PORT === 465, auth: { user: E.SMTP_USER, pass: E.SMTP_PASSWORD } });
    const r = await mail.sendMail({ from: E.EMAIL_FROM || E.SMTP_USER, to: v.email, subject: "BillLens test", text: "Email delivery works." });
    if (!r.accepted.length) throw Error("recipient rejected");
    return "accepted by server; check the inbox";
  });
  await check("Cloudinary upload", E.CLOUDINARY_CLOUD_NAME, async () => {
    const { v2 } = require("cloudinary");
    v2.config({ cloud_name: E.CLOUDINARY_CLOUD_NAME, api_key: E.CLOUDINARY_API_KEY, api_secret: E.CLOUDINARY_API_SECRET });
    const r = await v2.uploader.upload("data:text/plain;base64," + Buffer.from("test").toString("base64"), { resource_type: "raw", type: "authenticated", folder: "billlens-test" });
    await v2.uploader.destroy(r.public_id, { resource_type: "raw", type: "authenticated" });
    return "uploaded and deleted a test file";
  });
  results.push("MANUAL Google sign-in: click it in the browser (needs GOOGLE_CLIENT_ID: " + (E.GOOGLE_CLIENT_ID ? "set" : "missing") + ")");
  console.log("\n" + results.join("\n"));
  process.exit(process.exitCode || 0);
})();
