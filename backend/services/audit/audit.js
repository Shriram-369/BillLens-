const { round, norm, now } = require("../../utils/lib");
const cat = require("../catalogue/catalogue");
const { randomUUID } = require("node:crypto");
const paise = (n) => Math.round(n * 100);
const sum = (a) => a.reduce((n, x) => n + paise(x.total ?? 0), 0) / 100;
const key = (s) =>
  cat
    .canonical(s)
    .replace(/\bcomplete blood count\b/g, "cbc")
    .replace(/\bmagnetic resonance imaging\b/g, "mri");
const group = (items) => {
  const result = new Map();
  for (const i of items) {
    const k = key(i.name);
    if (!result.has(k)) result.set(k, []);
    result.get(k).push(i);
  }
  return result;
};
const valid = (r, d) =>
  /^\d{4}-\d\d-\d\d$/.test(d) && r.date <= d && r.until >= d;
const { compositionKey } = require("../catalogue/medicalIntelligenceService");
function reference(i, h, demo) {
  const p = cat.resolve(i.name);
  if (h.date && !require("../../utils/lib").z.iso.date().safeParse(h.date).success)
    return null;
  if (demo) {
    const x = {
      cbc: 350,
      "mri brain plain": 6200,
      "sterile surgical glove size 7": 25,
    }[key(i.name)];
    if (typeof x === "number")
      return { price: x, source: "Synthetic teaching rate", date: h.date };
  }
  const matches = cat
    .getRates()
    .filter(
      (r) =>
        r.type === "reference" &&
        // Community, compiled and demo records never create an audit difference.
        (!r.trustLevel || r.trustLevel === "verified_official") &&
        (key(i.name) === key(r.name) || (r.matchKey && r.matchKey === compositionKey({ name: i.name }))) &&
        (r.unit === i.unit || (r.trustLevel && r.unit === norm(i.unit || "").replace(/s$/, ""))) &&
        valid(r, h.date) &&
        (r.scope === h.scope || (r.trustLevel && !r.scope)) &&
        (!r.isCeilingPrice || h.exTax),
    );
  const ceilings = matches.filter((r) => r.isCeilingPrice);
  if (ceilings.length === 1) matches.splice(0, matches.length, ceilings[0]);
  if (matches.length === 1)
    return {
      price: matches[0].price,
      source: matches[0].source,
      date: matches[0].date,
    };
  if (
    h.scheme === "CGHS" &&
    h.tier &&
    h.classification &&
    h.ward === "Semi-private" &&
    h.date >= "2025-10-13"
  ) {
    const codes = cat.cghs.filter(
      (c) =>
        key(i.name) === key(c.description) || norm(i.name) === norm(c.code),
    );
    const price =
      codes.length === 1 && codes[0].tiers[h.tier]?.[h.classification];
    if (price > 0)
      return {
        price,
        source: "CGHS semi-private · " + codes[0].code,
        date: "2025-10-13",
      };
  }
  if (!p || !i.unit || p.related || p.archived) return null;
  const unit = norm(i.unit).replace(/s$/, "");
  if (
    p.form &&
    p.form.endsWith("|" + unit) &&
    h.date >= "2026-04-01" &&
    h.exTax
  ) {
    const ceiling = cat.profile(p).ceilings;
    if (ceiling.length === 1)
      return {
        price: ceiling[0].ceiling,
        source: "NPPA snapshot before GST · " + ceiling[0].order,
        date: "2026-04-01",
      };
  }
  if (
    !p.price ||
    !p.count ||
    !p.date ||
    p.date > now() ||
    (h.date && p.date > h.date) ||
    Date.parse(now()) - Date.parse(p.date) > 180 * 86400000
  )
    return null;
  if (
    p.form?.endsWith("|" + unit) ||
    (p.kind === "Supply" &&
      ["pair", "piece"].includes(unit) &&
      unit === "pair" &&
      /^pair$/i.test(p.pack))
  )
    return {
      price: round(p.price / p.count),
      source: p.source + " per " + unit,
      date: p.date,
    };
  return null;
}
const RISK = { high: 0, medium: 1, low: 2 };
// Which reason leads a row when several apply with the same risk.
const ORDER = [
  "Possible duplicate",
  "Calculation mismatch",
  "Total mismatch",
  "Subtotal mismatch",
  "Indicative price difference",
  "Possible package inclusion",
  "Supporting record missing",
  "Receipt overlap",
];
// One row per bill line (and one for the bill total), carrying every reason.
// Money is worked in integer paise.
function rowsFrom(found, items, header) {
  const groups = new Map();
  for (const { itemId, name, category, ...reason } of found) {
    const k = itemId || "bill";
    if (!groups.has(k)) groups.set(k, { itemId, name, category, reasons: [] });
    groups.get(k).reasons.push(reason);
  }
  return [...groups.values()].map(({ itemId, name, category, reasons }) => {
    reasons.sort((a, b) => RISK[a.risk] - RISK[b.risk] || ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
    const item = items.find((i) => i.id === itemId);
    const of = (type) => reasons.find((r) => r.type === type);
    let over = 0;
    if (!itemId) {
      // Both bill-level checks can describe the same rupees, so take the larger.
      over = Math.max(0, ...reasons.map((r) => paise(r.diff || 0)));
      if (of("Subtotal mismatch") && !of("Total mismatch"))
        over = Math.max(0, paise(of("Subtotal mismatch").diff || 0));
    } else if (of("Possible duplicate")) over = paise(item.total || 0);
    else {
      const price = of("Indicative price difference"),
        calc = of("Calculation mismatch");
      if (price) over += Math.round(paise(price.diff) * item.quantity);
      if (calc) over += paise(calc.diff);
      over = Math.max(0, over);
    }
    return {
      id: randomUUID(),
      itemId,
      name,
      category,
      ...reasons[0],
      paid: reasons[0].paid ?? item?.total ?? header.total,
      types: reasons.map((r) => r.type),
      reasons,
      overcharge: over / 100,
    };
  });
}
function run(a, docs) {
  const h = a.header,
    items = a.items,
    found = [],
    notes = [],
    categories = {},
    seen = new Map();
  const support = docs
    .filter((x) => ["diagnostic", "discharge", "prescription"].includes(x.type))
    .map((x) => x.pages.map((y) => y.text).join(" "))
    .filter(Boolean);
  const other = docs
    .filter((d) => d.id !== a.primary && ["bill", "pharmacy"].includes(d.type))
    .flatMap((d) => d.pages.flatMap((p) => p.items || []));
  const est = docs.find((d) => d.type === "estimate"),
    estimated = est?.pages.flatMap((p) => p.items || []) || [];
  const supportText = key(support.join(" "));
  function add(item, type, risk, why, question, confidence, ref = null, paid = null, source = "", date = "") {
    const diff = ref != null && paid != null ? (paise(paid) - paise(ref)) / 100 : null;
    found.push({
      itemId: item?.id,
      name: item?.name || "Bill total",
      category: item?.category || "Whole bill",
      type,
      risk,
      why,
      question,
      // A line read from a photo and not yet confirmed lowers confidence.
      confidence: item?.uncertain && !item.confirmed ? Math.min(confidence, 0.6) : confidence,
      ref,
      paid: paid ?? item?.total ?? null,
      diff,
      percent: ref > 0 && diff != null ? round((diff / ref) * 100) : null,
      source,
      date,
    });
  }
  // Data-quality notes are shown beside a line. They are never counted as findings.
  const note = (i, text) => notes.push({ itemId: i.id, name: i.name, text });
  for (const [index, i] of items.entries()) {
    categories[i.category] = (paise(categories[i.category] || 0) + paise(i.total || 0)) / 100;
    const hasSum = i.quantity != null && i.rate != null && i.total != null;
    // Very poor OCR is not trusted for arithmetic or price checks.
    const unreadable = !i.confirmed && i.method === "OCR" && i.confidence != null && i.confidence < 60;
    if (i.total == null) note(i, "Amount could not be read.");
    else if (!hasSum) note(i, "Quantity or rate not shown, so the arithmetic was not checked.");
    if (unreadable) note(i, "Hard to read in the photo. Confirm this line before relying on it.");
    else if (i.uncertain && !i.confirmed) note(i, "Read from a photo. Compare with the original.");

    const id = i.total > 0 ? [key(i.name), i.date || "", paise(i.total)].join("~") : null;
    if (id && seen.has(id))
      add(
        i,
        "Possible duplicate",
        "medium",
        "Same item, " + (i.date ? "date" : "no date printed") + " and amount as line " + seen.get(id) + ". Repeated care can be valid.",
        "Could you share separate dates and service records?",
        i.date ? 0.9 : 0.7,
      );
    else if (id) seen.set(id, index + 1);
    if (
      i.total > 0 &&
      other.some((o) => key(o.name) === key(i.name) && o.total === i.total && o.quantity === i.quantity)
    )
      add(
        i,
        "Receipt overlap",
        "low",
        "Another receipt or invoice contains this charge. Only the primary bill was counted.",
        "Is this receipt already included in the final amount?",
        0.7,
      );
    if (hasSum && !unreadable) {
      const expected = Math.round(i.quantity * paise(i.rate)),
        gap = paise(i.total) - expected;
      // Up to one rupee is ordinary bill rounding: noted, not counted.
      if (Math.abs(gap) > 100)
        add(
          i,
          "Calculation mismatch",
          "high",
          "Quantity × rate differs from this amount. Check any line adjustments.",
          "Can you explain the adjustment?",
          1,
          expected / 100,
          i.total,
          "Recalculation",
        );
      else if (Math.abs(gap) > 1) note(i, "Amount differs from quantity × rate by ₹" + (Math.abs(gap) / 100).toFixed(2) + " (rounding).");
    }
    if (
      support.length &&
      ["Diagnostic", "Procedure", "Surgery"].includes(i.category) &&
      !supportText.includes(key(i.name))
    )
      add(
        i,
        "Supporting record missing",
        "medium",
        "No matching term was found in the supporting records. It may be documented under another name.",
        "Could you provide the corresponding note or report?",
        0.65,
      );
    const p = cat.resolve(i.name);
    i.product = p?.key || null;
    i.reference = !unreadable && i.quantity > 0 && i.rate > 0 ? reference(i, h, a.demo) : null;
    if (i.reference && paise(i.rate) > paise(i.reference.price)) {
      const { price, source, date } = i.reference;
      add(
        i,
        "Indicative price difference",
        "medium",
        "The unit rate is above the matched reference. Eligibility, pack and billing terms may differ.",
        "Could you provide the applicable tariff or printed pack MRP?",
        0.8,
        price,
        i.rate,
        source,
        date,
      );
    }
    for (const r of cat
      .getRates()
      .filter(
        (r) =>
          r.type === "package" &&
          r.scope === h.scope &&
          valid(r, h.date) &&
          items.some((x) => key(x.name) === key(r.name)),
      )) {
      if (
        r.includes?.some((t) => key(t) === key(i.name)) &&
        !r.excludes?.some((t) => key(t) === key(i.name))
      )
        add(
          i,
          "Possible package inclusion",
          "medium",
          "The selected package lists this service as included.",
          "Was an exclusion applied?",
          0.7,
          null,
          null,
          r.source,
          r.date,
        );
    }
  }
  const subtotalPaise = items.reduce((n, x) => n + paise(x.total ?? 0), 0),
    subtotal = subtotalPaise / 100,
    complete = items.every((x) => x.total != null && !(x.method === "OCR" && x.confidence < 60 && !x.confirmed));
  const expected = (subtotalPaise + paise(h.tax || 0) - paise(h.discount || 0)) / 100;
  if (complete && h.subtotal != null && Math.abs(paise(h.subtotal) - subtotalPaise) > 100)
    add(
      null,
      "Subtotal mismatch",
      "medium",
      "The listed lines do not add up to the printed subtotal.",
      "May I have a reconciled itemized statement?",
      0.9,
      subtotal,
      h.subtotal,
      "Recalculation",
    );
  // Some bills print amounts that already include tax, so either reading is accepted.
  if (
    complete &&
    h.total != null &&
    Math.abs(paise(expected) - paise(h.total)) > 100 &&
    Math.abs(subtotalPaise - paise(h.total)) > 100
  )
    add(
      null,
      "Total mismatch",
      "medium",
      "Line amounts plus tax less discounts differ from the printed bill. Additional adjustments may be missing.",
      "May I have a reconciled itemized statement?",
      0.95,
      expected,
      h.total,
      "Recalculation",
    );
  const old = group(estimated),
    current = group(items);
  const changes = [...new Set([...old.keys(), ...current.keys()])].map((k) => ({
    name: (old.get(k) || current.get(k))[0].name,
    before: old.has(k) ? sum(old.get(k)) : null,
    after: current.has(k) ? sum(current.get(k)) : null,
  }));
  const estimate =
    est?.header?.total ?? (estimated.length ? sum(estimated) : null);
  a.findings = rowsFrom(found, items, h);
  const priced = a.findings.flatMap((f) =>
    f.types.includes("Indicative price difference") ? [items.find((i) => i.id === f.itemId)] : [],
  );
  a.summary = {
    categories,
    subtotal,
    expected,
    complete,
    estimate,
    changes: est ? changes : [],
    indicative: priced.reduce((n, i) => n + Math.round((paise(i.rate) - paise(i.reference.price)) * i.quantity), 0) / 100,
    overcharge: a.findings.reduce((n, f) => n + paise(f.overcharge), 0) / 100,
    notes,
    unpriced: items.filter((i) => !i.reference).length,
    balance: h.paid != null && h.total != null ? (paise(h.total) - paise(h.paid)) / 100 : null,
  };
  a.markModified?.("items");
  a.status = "Completed";
  a.stage = "Ready";
  a.letter = "";
  a.chat = [];
  a.revision++;
  return a;
}
function letter(a, selected) {
  const h = a.header;
  return [
    now(),
    "To the Billing Department, " + (h.hospital || "[Hospital]"),
    "Subject: Clarification of bill " + (h.number || "[Bill number]"),
    "Dear Billing Team,",
    "Please help me understand the following entries for " +
      (h.patient || "[Patient]") +
      " on " +
      (h.date || "[date]") +
      " (total INR " +
      (h.total ?? "unspecified") +
      ").",
    ...a.findings
      .filter((f) => !selected || selected.includes(f.id))
      .map(
        (f, i) =>
          i +
          1 +
          ". " +
          f.name +
          " – " +
          (f.types || [f.type]).join(", ") +
          "\n" +
          (f.reasons || [f]).map((r) => r.why + " " + r.question).join(" "),
      ),
    "I would appreciate an itemized statement and the corresponding dated reports, tariff details and pharmacy slips where applicable. Thank you for your assistance.",
    "Sincerely,\n" + (h.patient || "[Your name]"),
  ].join("\n\n");
}
module.exports = { run, letter, key };
