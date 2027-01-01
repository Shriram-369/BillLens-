// Pure rules behind the results page: what a finding is worth, how to say it
// and how to show the sum. No React here so node:test can check it.

const paise = (n) => Math.round(n * 100);
const round = (n) => paise(n) / 100;
export const inr = (n) =>
  n == null
    ? "—"
    : (n < 0 ? "−₹" : "₹") +
      Math.abs(Number(n)).toLocaleString("en-IN", { maximumFractionDigits: 2 });

// A row can carry several reasons; a filter matches any of them.
const has = (f, ...types) => (f.types || [f.type]).some((t) => types.includes(t));

export const FILTERS = [
  ["all", "All", () => true],
  ["high", "High Risk", (f) => f.risk === "high"],
  ["duplicate", "Duplicate", (f) => has(f, "Possible duplicate", "Receipt overlap")],
  ["overcharged", "Overcharged", (f) => has(f, "Indicative price difference")],
  ["arithmetic", "Arithmetic", (f) => has(f, "Calculation mismatch", "Total mismatch", "Subtotal mismatch")],
];

export function scheme(source = "") {
  if (/^NPPA/i.test(source)) return "NPPA ceiling";
  if (/^CGHS/i.test(source)) return "CGHS";
  if (/jan ?aushadhi/i.test(source)) return "Jan Aushadhi";
  if (/synthetic/i.test(source)) return "Synthetic demo rate";
  return source || "Reference rate";
}

// Line-level rupee difference for one finding, or null when there is none to state.
export function impact(f, item) {
  if (f.type === "Indicative price difference")
    return item?.quantity > 0 && f.diff != null ? round(f.diff * item.quantity) : null;
  if (f.type === "Calculation mismatch" || f.type === "Total mismatch") return f.diff;
  if (f.type === "Possible duplicate") return item?.total ?? null;
  return null;
}

// Amount that might have been charged in excess. A repeated line counts once in
// full; otherwise price and arithmetic excess of the same line are netted.
export function potential(audit) {
  // The server totals this in paise; the sum below covers data without it.
  if (audit.summary?.overcharge != null) return audit.summary.overcharge;
  let total = 0;
  for (const item of audit.items) {
    const mine = audit.findings.filter((f) => f.itemId === item.id);
    const of = (type) => mine.find((f) => f.type === type);
    if (of("Possible duplicate")) total += paise(item.total || 0);
    else {
      let line = 0;
      for (const type of ["Indicative price difference", "Calculation mismatch"])
        if (of(type)) line += paise(impact(of(type), item) || 0);
      total += Math.max(0, line);
    }
  }
  for (const f of audit.findings)
    if (f.type === "Total mismatch") total += Math.max(0, paise(f.diff || 0));
  return total / 100;
}

export function summaryLine(f, item) {
  switch (f.type) {
    case "Possible duplicate": {
      const line = f.why?.match(/line (\d+)/)?.[1];
      return `${inr(item?.total)} charged again, matching ${line ? "line " + line : "an earlier line"} (${item?.date ? "same date" : "no date given"})`;
    }
    case "Indicative price difference":
      return `${f.percent != null ? Math.round(f.percent) + "% above" : "Above"} the ${scheme(f.source).replace(/ (reference )?rate$/i, "")} rate per unit`;
    case "Calculation mismatch":
      return `Quantity × rate gives ${inr(f.ref)}, but the line says ${inr(f.paid)}`;
    case "Total mismatch":
      return `Lines, tax and discount give ${inr(f.ref)}; the bill says ${inr(f.paid)}`;
    case "Subtotal mismatch":
      return `Lines add up to ${inr(f.ref)}; the printed subtotal is ${inr(f.paid)}`;
    case "Supporting record missing":
      return "No matching term in your supporting records";
    case "Receipt overlap":
      return "Also on another receipt; counted only once";
    case "Check reading":
      return "Some values were unclear; compare with the original";
    case "Possible package inclusion":
      return "May already be covered by your package";
    default:
      return f.why || f.type;
  }
}

export const WHY_IT_MATTERS = {
  "Possible duplicate":
    "If the service or product was given only once, you may be paying for it twice. Repeated care can also be genuine, so ask for the record of each.",
  "Indicative price difference":
    "A higher unit rate adds up over the quantity billed. The reference may not apply to your hospital, pack or eligibility, so treat it as a comparison.",
  "Calculation mismatch":
    "The line total should normally follow from quantity and rate. A discount, tax or rounding that is not printed could explain it.",
  "Total mismatch":
    "The amount you are asked to pay does not follow from the listed lines. There may be a charge or adjustment that is not itemised.",
  "Subtotal mismatch":
    "A charge may be missing from the list, or added into the subtotal without being itemised.",
  "Supporting record missing":
    "You can ask to see the note or report for this charge. Not finding it here does not mean the care was not given.",
  "Receipt overlap":
    "If you already paid this on a separate receipt, check that it is not collected again with the final bill.",
  "Check reading":
    "A misread number can hide a real problem or create a false one, so confirm this line before relying on it.",
  "Possible package inclusion":
    "Services inside a package are usually not billed separately. Exclusions can apply.",
};

// The sum shown in the drawer, as lines of plain text.
export function calculation(f, item, audit) {
  const h = audit.header;
  if (f.type === "Subtotal mismatch")
    return [`Printed subtotal ${inr(f.paid)} − Lines ${inr(f.ref)} → Difference: ${inr(f.diff)}`];
  if (f.type === "Total mismatch")
    return [
      `Lines ${inr(audit.summary.subtotal)} + Tax ${inr(h.tax || 0)} − Discount ${inr(h.discount || 0)} = ${inr(f.ref)}`,
      `Printed total ${inr(f.paid)} − ${inr(f.ref)} → Difference: ${inr(f.diff)}`,
    ];
  if (!item || item.quantity == null || item.rate == null || item.total == null)
    return ["The sum cannot be checked because the quantity, rate or total is unreadable."];
  const product = round(item.quantity * item.rate);
  const gap = round(item.total - product);
  const lines = [
    `Qty (${item.quantity}) × Rate (${inr(item.rate)}) = ${inr(product)} vs. Billed ${inr(item.total)} → Difference: ${inr(gap)}`,
  ];
  if (f.type === "Indicative price difference" && item.reference) {
    const unit = round(item.rate - item.reference.price);
    lines.push(
      `Rate ${inr(item.rate)} − Reference ${inr(item.reference.price)} = ${inr(unit)} per unit`,
      `${inr(unit)} × ${item.quantity} = ${inr(round(unit * item.quantity))} above the reference`,
    );
  }
  if (f.type === "Possible duplicate")
    lines.push(`Amount that repeats: ${inr(item.total)}, unless this was a separate service`);
  return lines;
}
