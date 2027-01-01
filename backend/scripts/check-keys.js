// Makes one small live call per configured service. Secrets are never printed.
require("dotenv").config({ path: require("node:path").join(__dirname, "../.env"), quiet: true });
const E = process.env;
async function check(name, configured, work) {
  if (!configured) return console.log(`${name}: not configured`);
  try { await work(); console.log(`${name}: OK`); }
  catch (e) { process.exitCode = 1; console.log(`${name}: FAILED (${String(e.message || e.error?.message).slice(0, 200)})`); }
}
(async () => {
  for (const key of ["GEMINI_MODEL", "GEMINI_SEARCH_MODEL", "GEMINI_VISION_MODEL"])
    await check(`Gemini ${key}`, E.GEMINI_API_KEY && E[key], async () => {
      const { GoogleGenAI } = require("@google/genai");
      await new GoogleGenAI({ apiKey: E.GEMINI_API_KEY }).models.generateContent({ model: E[key], contents: "Reply OK" });
    });
  await check("Tavily search", E.TAVILY_API_KEY, async () => {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${E.TAVILY_API_KEY.trim()}` },
      body: JSON.stringify({ query: "paracetamol 650 price India", search_depth: "basic", max_results: 1 }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw Error(`HTTP ${res.status} ${await res.text()}`.replaceAll(E.TAVILY_API_KEY.trim(), "[key]"));
  });
  await check("Email login", E.SMTP_HOST, () =>
    require("nodemailer").createTransport({ host: E.SMTP_HOST, port: +E.SMTP_PORT || 587, secure: +E.SMTP_PORT === 465, auth: { user: E.SMTP_USER, pass: E.SMTP_PASSWORD } }).verify());
  await check("Cloudinary", E.CLOUDINARY_CLOUD_NAME, () => {
    const { v2 } = require("cloudinary");
    v2.config({ cloud_name: E.CLOUDINARY_CLOUD_NAME, api_key: E.CLOUDINARY_API_KEY, api_secret: E.CLOUDINARY_API_SECRET });
    return v2.api.ping();
  });
  console.log("Google sign-in: test it in the browser.");
})();
