// Pricing details of one prescription line. Nothing is filled in that was not
// written, except a quantity worked out from dose × days and a composition
// taken from catalogue records that all agree (both are labelled).
const CODES = { od: 1, hs: 1, stat: 1, bd: 2, bid: 2, tds: 3, tid: 3, qid: 4 };
const LAB = /\b(cbc|x-?ray|usg|sonography|ecg|echo|mri|ct scan|tsh|lft|kft|hba1c|blood (?:test|sugar)|urine (?:test|routine)|lipid profile)\b/i;
const NOTES = /\bsize\s*[a-z0-9]{1,3}\b|\bsterile\b|\bfor (?:fever|pain|cough|vomiting)[^,;]*|\b\d{2}G\b/gi;

function dosesPerDay(dose, timing = "") {
  const text = `${dose} ${timing}`.toLowerCase();
  if (/\b(sos|prn|as needed)\b/.test(text)) return null;
  if (/^\s*[\d½]+(\s*-\s*[\d½]+){2,3}\s*$/.test(dose || ""))
    return dose.split("-").reduce((n, d) => n + (d.trim() === "½" ? 0.5 : Number(d)), 0) || null;
  const code = Object.keys(CODES).find((c) => new RegExp(`\\b${c}\\b`).test(text));
  if (code) return CODES[code];
  const words = /\b(once|twice|thrice)\b/.exec(text)?.[1];
  return words ? { once: 1, twice: 2, thrice: 3 }[words] : null;
}
const FORMS = [[/^(tab)/i, "Tablet"], [/^cap/i, "Capsule"], [/^(syp|syr)/i, "Syrup"], [/^inj/i, "Injection"], [/^(cream|oint|gel)/i, "Cream"], [/^drop/i, "Drops"], [/^sachet/i, "Sachet"], [/pad/i, "Pad"], [/pair|glove/i, "Pair"]];
const formName = (s) => FORMS.find(([re]) => re.test(s || ""))?.[1] || "";
const tidy = (s) => String(s || "").replace(/(\d)\s*(mg|mcg|ml|iu|g)\b/gi, "$1 $2").replace(/(\d) g\b/g, "$1G");

function details(row) {
  const raw = row.rawText || [row.form, row.name, row.dose, row.timing, row.days && `x ${row.days} days`].filter(Boolean).join(" ");
  const perDay = dosesPerDay(row.dose, row.timing);
  const dosageForm = formName(row.form) || formName(row.name);
  const countable = ["Tablet", "Capsule", "Sachet"].includes(dosageForm);
  let prescribedQty = row.quantity || null,
    qtySource = prescribedQty ? (row.calculated ? "calculated" : "printed") : null;
  if (!prescribedQty && countable && perDay && row.days) (prescribedQty = Math.ceil(perDay * row.days)), (qtySource = "calculated");
  const name = String(row.name).replace(/\b\d+(\.\d+)?\s*(mg|mcg|ml|iu)\b/gi, "").replace(/\s{2,}/g, " ").trim();
  return {
    rawText: raw,
    displayName: name.length >= 2 ? name : row.name,
    type: LAB.test(row.name) ? "Lab/Test" : undefined,
    strength: tidy(row.strength || row.name.match(/\b\d{2}G\b/i)?.[0]),
    dosageForm,
    frequency: row.dose || (row.timing || "").match(/\b(od|bd|bid|tds|tid|qid|hs|sos|stat)\b/i)?.[0].toUpperCase() || "",
    dosesPerDay: perDay,
    durationDays: row.days || null,
    prescribedQty,
    qtySource,
    timing: (row.timing || "").split(", ").filter((t) => /food|meal|night|morning/i.test(t)).join(", "),
    asNeeded: /\b(sos|prn|as needed)\b/i.test(`${row.timing} ${raw}`),
    confidence: row.unclear ? "low" : row.confidence || (row.strength && (row.dose || row.quantity) ? "high" : "medium"),
    notes: row.notes || [...new Set(raw.match(NOTES) || [])].join(", "),
  };
}

const salts = (s) => String(s || "").toLowerCase().replace(/amoxycillin/g, "amoxicillin").split(/\+| and /).map((p) => p.replace(/\(.*?\)|\d.*|tablets?|capsules?|ip\b/g, "").trim()).filter(Boolean).sort().join("+");

// Strength, form and salts decide the order, ahead of a loose name match.
function score(row, p) {
  const text = `${p.name} ${p.composition || ""}`.toLowerCase();
  let points = 0;
  const wanted = (row.strength.match(/\d+(\.\d+)?/g) || []).map(Number);
  if (wanted.length) {
    const amounts = (String(p.composition || "").match(/\d+(\.\d+)?(?=\s*m[cg]g?)/gi) || []).map(Number);
    const total = amounts.reduce((a, b) => a + b, 0);
    const numbers = (p.name.match(/\d+(\.\d+)?/g) || []).map(Number);
    const hit = wanted.every((n) => numbers.includes(n) || amounts.includes(n) || total === n);
    points += hit ? 4 : numbers.length || amounts.length ? -5 : 0;
  }
  const form = formName(text.match(/tablet|capsule|syrup|suspension|injection|cream|ointment|gel|drops|sachet/)?.[0]?.replace("suspension", "syrup"));
  if (row.dosageForm && form) points += form === row.dosageForm ? 2 : -5;
  if (row.composition) points += salts(p.composition || p.name) === salts(row.composition) ? 3 : -3;
  return points;
}

function rank(row, found, lookup = () => null) {
  const known = (c) => ({ ...c, ...(lookup(c.key) || {}), ...c });
  const first = row.displayName.toLowerCase().split(/[\s-]/)[0];
  const scored = found.choices.map((c) => ({ c, p: known(c) })).map((x) => ({ ...x, s: score(row, x.p) })).sort((a, b) => b.s - a.s);
  let composition = row.composition || "",
    compositionSource = composition ? row.compositionSource || "inferred" : null;
  const same = scored.filter((x) => x.s >= 0 && x.p.composition && x.p.name.toLowerCase().startsWith(first));
  if (!composition && same.length && new Set(same.map((x) => salts(x.p.composition))).size === 1)
    (composition = same[0].p.composition.replace(/\s*\(.*?\)/g, "").replace(/\s*\b(tablets?|capsules?|ip|bp)\b.*$/i, "").replace(/\s{2,}/g, " ")), (compositionSource = "inferred");
  let key = found.key;
  const chosen = scored.find((x) => x.c.key === key);
  const best = scored.find((x) => x.p.name.toLowerCase().startsWith(first));
  // Never keep or pick a record that contradicts what is written.
  if (chosen && chosen.s < 0) key = "";
  if (!key && row.confidence !== "low" && best?.s >= 4) key = best.c.key;
  return { key, choices: scored.map((x) => ({ ...x.c, count: x.c.count || x.p.count || +String(x.p.pack || "").match(/(\d+)\s*(?:'s|tablets?|capsules?)/i)?.[1] || null })), composition, compositionSource };
}
module.exports = { details, dosesPerDay, rank, score };
