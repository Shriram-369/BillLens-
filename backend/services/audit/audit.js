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
        key(i.name) === key(r.name) &&
        r.unit === i.unit &&
        valid(r, h.date) &&
        r.scope === h.scope,
    );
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
function run(a, docs) {
  const h = a.header,
    items = a.items,
    findings = [],
    categories = {},
    seen = new Map(),
    extras = [];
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
  function add(
    item,
    type,
    risk,
    why,
    question,
    confidence,
    ref = null,
    paid = null,
    source = "",
    date = "",
  ) {
    const diff = ref != null && paid != null ? round(paid - ref) : null;
    findings.push({
      id: randomUUID(),
      itemId: item?.id,
      name: item?.name || "Bill total",
      category: item?.category || "Whole bill",
      type,
      risk,
      why,
      question,
      confidence,
      ref,
      paid: paid ?? item?.total ?? h.total,
      diff,
      percent: ref > 0 ? round((diff / ref) * 100) : null,
      source,
      date,
    });
  }
  for (const [index, i] of items.entries()) {
    categories[i.category] = round(
      (categories[i.category] || 0) + (i.total || 0),
    );
    const id = [
      key(i.name),
      i.category,
      i.quantity,
      i.rate,
      i.total,
      i.date || "",
    ].join("~");
    const uncertain =
      i.quantity == null ||
      i.rate == null ||
      i.total == null ||
      (i.uncertain && !i.confirmed);
    if (uncertain)
      add(
        i,
        "Check reading",
        "low",
        "Some values were unclear or missing. Compare this line with the original page.",
        "Can you confirm the name, quantity and rate?",
        0.5,
      );
    if (i.total != null && i.total > 0 && seen.has(id))
      add(
        i,
        "Possible duplicate",
        "medium",
        "The description, date or absence of date, quantity and amount match line " +
          seen.get(id) +
          ". Repeated care can be valid.",
        "Could you share separate dates and service records?",
        i.date ? 0.9 : 0.7,
      );
    else seen.set(id, index + 1);
    if (
      other.some(
        (o) =>
          key(o.name) === key(i.name) &&
          o.total === i.total &&
          o.quantity === i.quantity &&
          i.total > 0,
      )
    )
      add(
        i,
        "Receipt overlap",
        "low",
        "Another receipt or invoice contains this charge. Only the primary bill was counted.",
        "Is this receipt already included in the final amount?",
        0.7,
      );
    if (
      !uncertain &&
      Math.abs(paise(i.rate * i.quantity) - paise(i.total)) > 100
    )
      add(
        i,
        "Calculation mismatch",
        "high",
        "Quantity × rate differs from this amount. Check any line adjustments.",
        "Can you explain the adjustment?",
        1,
        round(i.rate * i.quantity),
        i.total,
        "Recalculation",
      );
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
    i.reference =
      !uncertain && i.quantity > 0 && i.rate > 0
        ? reference(i, h, a.demo)
        : null;
    if (i.reference && i.rate > i.reference.price) {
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
      if (!extras.some((x) => x.id === id))
        extras.push({ id, total: round((i.rate - price) * i.quantity) });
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
  const subtotal = sum(items),
    complete = items.every(
      (x) =>
        (x.total != null && !x.uncertain) || (x.confirmed && x.total != null),
    );
  const expected = round(subtotal + (h.tax || 0) - (h.discount || 0));
  if (
    complete &&
    h.total != null &&
    Math.abs(expected - h.total) > 1 &&
    Math.abs(subtotal - h.total) > 1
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
  a.findings = findings;
  a.summary = {
    categories,
    subtotal,
    expected,
    complete,
    estimate,
    changes: est ? changes : [],
    indicative: sum(extras),
    unpriced: items.filter((i) => !i.reference).length,
    balance: h.paid != null && h.total != null ? round(h.total - h.paid) : null,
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
          f.type +
          "\n" +
          f.why +
          " " +
          f.question,
      ),
    "I would appreciate an itemized statement and the corresponding dated reports, tariff details and pharmacy slips where applicable. Thank you for your assistance.",
    "Sincerely,\n" + (h.patient || "[Your name]"),
  ].join("\n\n");
}
module.exports = { run, letter, key };
