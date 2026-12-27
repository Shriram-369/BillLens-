// Reads medicine lines from a prescription. Only what is written is reported.
const sharp = require("sharp");
const { z } = require("../../utils/lib");
const ai = require("../gemini/ai");

const STRENGTH = /\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)(?![a-z])/gi;
const FORM = /^(?:tab(?:let)?|cap(?:sule)?|syp|syrup|inj(?:ection)?|oint(?:ment)?|drops?|cream|gel)\b\.?\s*/i;
const DOSE = /(?<![\d/-])(?:\d|½)\s*-\s*(?:\d|½)\s*-\s*(?:\d|½)(?:\s*-\s*(?:\d|½))?(?![\d/-])/;
const TIMING = /\b(?:OD|BD|BID|TDS|TID|QID|HS|SOS|STAT|once (?:a |)daily|twice (?:a |)daily|thrice (?:a |)daily|at night|in the morning|before (?:food|meals?)|after (?:food|meals?))\b/gi;

function parseLine(line) {
  const [text, piped] = line.split("|").map((s) => s.trim());
  const clean = text.replace(/^(?:rx\b|[*•·»>\-]|\d{1,2}[.)])\s*/i, "").replace(/[»«]+/g, "").trim();
  const strengths = clean.match(STRENGTH) || [];
  // Headings, diagnoses and advice have neither a strength, a form nor a dose pattern.
  if (!(strengths.length || FORM.test(clean) || DOSE.test(clean) || /^\d+$/.test(piped || ""))) return null;
  if (/^(?:patient|hospital|date|advice|diagnosis|age|weight|bp)\b/i.test(clean)) return null;
  const name = clean.replace(FORM, "").split(new RegExp(`${DOSE.source}|${TIMING.source}|\\s(?:x|for)\\s*\\d|#`, "i"))[0].replace(/[\s,;:–-]+$/, "").trim();
  if (name.length < 3) return null;
  const days = clean.match(/(?:\bx|\bfor)\s*(\d{1,3})\s*(day|week)s?\b/i);
  const count = clean.match(/(?:#|qty\s*:?)\s*(\d{1,4})\b/i);
  return {
    name,
    strength: strengths.join(" + "),
    dose: clean.match(DOSE)?.[0] || "",
    timing: [...new Set(clean.match(TIMING) || [])].join(", "),
    days: days ? +days[1] * (days[2].toLowerCase() === "week" ? 7 : 1) : null,
    quantity: /^\d+$/.test(piped || "") ? +piped : count ? +count[1] : null,
    form: clean.match(FORM)?.[0].trim() || "",
    unclear: false,
  };
}

// Fills a missing quantity only for tablets and capsules with a clear dose and duration.
function withQuantity(row) {
  if (row.quantity || !row.days || !row.dose || /sos/i.test(row.timing) || !/^(tab|cap)/i.test(row.form)) return row;
  const perDay = row.dose.split("-").reduce((n, d) => n + (d.trim() === "½" ? 0.5 : Number(d)), 0);
  return perDay ? { ...row, quantity: Math.ceil(perDay * row.days), calculated: true } : row;
}

const str = z.string().max(160).nullish().transform((v) => v || "");
const num = z.number().int().positive().max(10000).nullish().catch(null);
const Rows = z.object({
  medicines: z.array(z.object({ name: z.string().min(2).max(160), strength: str, form: str, dose: str, timing: str, days: num, quantity: num, unclear: z.boolean().catch(true) })).max(30),
});

async function readWithVision(buffer) {
  const image = await sharp(buffer).rotate().resize({ width: 2200, height: 2200, fit: "inside", withoutEnlargement: true }).png().toBuffer();
  const reply = await ai.ask(
    'This is a prescription, possibly handwritten. Return JSON {"medicines":[{"name","strength","form","dose","timing","days","quantity","unclear"}]}. List medicines only, not diagnoses or advice. Copy dose (such as 1-0-1) and timing as written. Use null for anything not written. Set unclear true if any part is hard to read. Ignore patient and doctor details.',
    { image, json: true },
  );
  return Rows.parse(reply).medicines;
}

// A preselected product must carry every written strength.
const sameStrength = (row, product) => {
  const have = `${product.name} ${product.composition || ""}`.toLowerCase().replace(/\s/g, "");
  return (row.strength.match(STRENGTH) || []).every((s) => new RegExp(`(?<![\\d.])${s.toLowerCase().replace(/\s/g, "").replace(".", "\\.")}`).test(have));
};

module.exports = { parseLine, withQuantity, readWithVision, sameStrength };
