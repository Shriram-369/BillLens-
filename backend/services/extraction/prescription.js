// Reads medicine lines from a prescription. Only what is written is reported.
const sharp = require("sharp");
const { z } = require("../../utils/lib");
const ai = require("../gemini/ai");
const { SUPPLY, sameStrength } = require("../catalogue/match");
const { fixSpelling } = require("../catalogue/catalogue");

const STRENGTH = /\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)(?![a-z])/gi;
const FORM = /^(?:tab(?:let)?|cap(?:sule)?|syp|syrup|inj(?:ection)?|oint(?:ment)?|drops?|cream|gel)\b\.?\s*/i;
const DOSE = /(?<![\d/-])(?:\d|½)\s*-\s*(?:\d|½)\s*-\s*(?:\d|½)(?:\s*-\s*(?:\d|½))?(?![\d/-])/;
const TIMING = /\b(?:OD|BD|BID|TDS|TID|QID|HS|SOS|STAT|once (?:a |)daily|twice (?:a |)daily|thrice (?:a |)daily|at night|in the morning|before (?:food|meals?)|after (?:food|meals?))\b/gi;

function parseLine(line) {
  const [text, piped] = line.split("|").map((s) => s.trim());
  const clean = text.replace(/^(?:rx\b|[*•·»>\-]|\d{1,2}[.)])\s*/i, "").replace(/[»«]+/g, "").trim();
  const strengths = clean.match(STRENGTH) || [];
  // Headings, diagnoses and advice have neither a strength, a form nor a dose pattern.
  if (!(strengths.length || FORM.test(clean) || DOSE.test(clean) || /^\d+$/.test(piped || "") || SUPPLY.test(fixSpelling(clean)))) return null;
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
    rawText: text,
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
  medicines: z.array(z.object({ name: z.string().min(2).max(160), strength: str, form: str, dose: str, timing: str, days: num, quantity: num, unclear: z.boolean().catch(true), rawText: str, composition: str, compositionSource: z.enum(["printed", "inferred"]).nullish().catch(null), confidence: z.enum(["high", "medium", "low"]).catch("low"), notes: str, type: z.enum(["Medicine", "Supply", "Lab/Test"]).nullish().catch(null) })).max(30),
});

async function readWithVision(buffer) {
  const image = await sharp(buffer).rotate().resize({ width: 2200, height: 2200, fit: "inside", withoutEnlargement: true }).png().toBuffer();
  const reply = await ai.ask(
    'This is a prescription, possibly handwritten. Return JSON {"medicines":[{"rawText","name","type","composition","compositionSource","strength","form","dose","timing","days","quantity","confidence","notes","unclear"}]}. List medicines and medical supplies (such as a cannula or gloves), not diagnoses or advice. rawText is the line exactly as written. type is Medicine, Supply or Lab/Test; pads, diapers, gloves, cannulas, razors and syringes are Supply. composition is the printed salts (compositionSource "printed"), or salts of an unambiguous brand (compositionSource "inferred"), else null. Copy dose (such as 1-0-1, BD or SOS) and timing as written; days is the duration in days; quantity only if written. notes holds special instructions or size. confidence is high, medium or low for handwriting. Use null for anything not written. Set unclear true if any part is hard to read. Ignore patient and doctor details.',
    { image, json: true },
  );
  return Rows.parse(reply).medicines.map((m) => ({ ...m, unclear: m.unclear || m.confidence === "low" }));
}

module.exports = { parseLine, withQuantity, readWithVision, sameStrength };
