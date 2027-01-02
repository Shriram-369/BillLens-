// Turns a name read from a prescription into catalogue candidates.
// Supplies may be selected automatically. A medicine is selected only on an
// exact name and strength; spelling look-alikes are offered, never applied.
const cat = require("./catalogue");

const STRENGTH = /\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)(?![a-z])/gi;
const SUPPLY =
  /\b(cannula|venflon|catheter|syringe|needle|gloves?|gauze|bandage|cotton|surgical tape|mask|razor|blade|fixator|suture|iv set|infusion set|urine bag|swab|diapers?|under[ -]?pads?|sanitary pads?|wipes|bed ?pan|urine pot|ryle'?s tube|electrodes?|caps? surgical|shoe covers?|thermometer|glucometer|oximeter|nebuli[sz]er|monitor|walker|wheelchair|implant|stent|lens|support|belt|dressing|plaster|apron)\b/i;
const DOSED = /\b(tab(let)?|cap(sule)?|syp|syrup|inj(ection)?|oint(ment)?|drops?|cream|gel)\b/i;

const kindOf = (row) => {
  const name = cat.fixSpelling(row.name);
  if (row.dose || DOSED.test(`${row.form || ""} ${name}`)) return "Medicine";
  return SUPPLY.test(name) ? "Supply" : "Medicine";
};

// A preselected product must carry every written strength.
const sameStrength = (row, product) => {
  const have = `${product.name} ${product.composition || ""}`.toLowerCase().replace(/\s/g, "");
  return (String(row.strength || "").match(STRENGTH) || []).every((s) =>
    new RegExp(`(?<![\\d.])${s.toLowerCase().replace(/\s/g, "").replace(".", "\\.")}`).test(have),
  );
};

function supply(name) {
  const wanted = cat.tokens(name).filter((t) => t !== "size");
  const fits = [];
  for (const p of cat.all.values()) {
    if (p.kind !== "Supply") continue;
    const have = cat.tokens(p.name);
    if (!wanted.every((t) => have.includes(t))) continue;
    if (have.includes("non") && !wanted.includes("non") && wanted.includes("sterile")) continue;
    fits.push({ p, extra: have.length - wanted.length });
  }
  fits.sort((a, b) => !!b.p.price - !!a.p.price || a.extra - b.extra);
  // The closest priced record is selected so the row can be estimated. Where
  // several sizes or types fit equally, it is marked for the user to check.
  // A fixator holds a cannula down; it is not picked for "IV cannula".
  const priced = fits.filter((f) => (f.p.price || f.p.historicalPrice) && f.p.count && (wanted.includes("fixator") || !/fixator/i.test(f.p.name)));
  const exact = fits.filter((f) => f.extra === 0);
  // With nothing priced, a single exact name is still shown (the web is asked).
  const pick = priced[0] || (exact.length === 1 ? exact[0] : null);
  return { key: pick?.p.key || "", auto: priced.length > 1, choices: fits.slice(0, 6).map((f) => f.p) };
}

function medicine(row, name) {
  const form = /cap/i.test(row.form) ? "capsule" : /tab/i.test(row.form) ? "tablet" : "";
  const hits = cat.search(name, 8).filter((p) => cat.wordsMatch(name, p, true)).slice(0, 5);
  const exact = cat.resolve(name) || (form && cat.resolve(name + " " + form));
  if (exact && !hits.some((p) => p.key === exact.key)) hits.unshift(exact);
  const first = cat.tokens(name)[0] || "";
  const pick =
    exact && sameStrength(row, exact)
      ? exact
      : row.strength &&
        hits.find(
          (h) =>
            sameStrength(row, h) &&
            cat.tokens(h.name).includes(first) &&
            String(h.composition || h.name).split("+").length === name.split("+").length,
        );
  // Nothing fits as written: offer near spellings for the user to confirm.
  const suggestions = !pick && !hits.length ? cat.nearNames(name, 4).filter((p) => sameStrength(row, p)) : [];
  return { key: pick?.key || "", choices: [...hits, ...suggestions], suggestion: suggestions[0]?.name || "" };
}

function match(row) {
  const name = cat.fixSpelling(row.name);
  const type = row.type || kindOf(row);
  const found = type === "Supply" ? supply(name) : medicine(row, name);
  return {
    type,
    suggestion: "",
    auto: false,
    ...found,
    corrected: name.toLowerCase() !== row.name.toLowerCase() ? name : "",
    key: row.unclear ? "" : found.key,
  };
}

module.exports = { match, kindOf, sameStrength, SUPPLY };
