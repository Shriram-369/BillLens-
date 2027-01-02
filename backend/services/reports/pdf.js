const PDF = require("pdfkit");
const fmt = (n) =>
  n == null ? "—" : "INR " + Number(n).toLocaleString("en-IN");
function report(res, a, draft) {
  const pdf = new PDF({ size: "A4", margin: 46, bufferPages: true });
  res.attachment("BillLens-" + (draft ? "letter" : "audit") + ".pdf");
  pdf.pipe(res);
  const heading = (s) => {
    if (pdf.y > 714) pdf.addPage();
    pdf
      .moveDown()
      .fillColor("#08776e")
      .font("Helvetica-Bold")
      .fontSize(13)
      .text(s)
      .moveDown(0.4);
  };
  const p = (s) =>
    pdf
      .font("Helvetica")
      .fontSize(10)
      .fillColor("#18334b")
      .text(String(s).replaceAll("₹", "INR "), { lineGap: 3 })
      .moveDown(0.45);
  pdf
    .fillColor("#10324a")
    .font("Helvetica-Bold")
    .fontSize(22)
    .text(
      "BillLens   /   " + (draft ? "Clarification letter" : "Audit report"),
    );
  if (a.demo) heading("SYNTHETIC DEMO   •   Illustrative prices");
  if (draft) {
    pdf.moveDown();
    p(draft);
  } else {
    const h = a.header;
    heading(h.hospital || "Hospital bill");
    p([h.patient, h.number, h.date].filter(Boolean).join("   /   "));
    p(
      "Audit " +
        a.sessionId +
        "   •   " +
        new Date().toISOString().slice(0, 10),
    );
    heading(
      fmt(h.total) +
        "   /   " +
        a.items.length +
        " items   /   " +
        a.findings.length +
        " flagged rows",
    );
    p(
      ["high", "medium", "low"]
        .map((r) => r + ": " + a.findings.filter((x) => x.risk === r).length)
        .join("    "),
    );
    p(
      Object.entries(a.summary.categories)
        .map(([k, v]) => k + " " + fmt(v))
        .join("   |   "),
    );
    p(
      "Estimate " +
        fmt(a.summary.estimate) +
        "    Calculated " +
        fmt(a.summary.expected) +
        "    Indicative price difference " +
        fmt(a.summary.indicative) +
        "    Potential overcharge (unconfirmed) " +
        fmt(a.summary.overcharge),
    );
    for (const w of a.warnings.filter((w) => !/Used local table|check uncertain text/.test(w))) p(w);
    heading("Charges and references");
    for (const i of a.items) {
      if (pdf.y > 718) {
        pdf.addPage();
        heading("Charges and references · continued");
      }
      p(
        i.name +
          "   /   " +
          (i.quantity ?? "?") +
          " x " +
          fmt(i.rate) +
          "   /   " +
          fmt(i.total) +
          "   /   p. " +
          i.page +
          (i.reference
            ? "   /   " +
              i.reference.source +
              " " +
              fmt(i.reference.price) +
              " · " +
              i.reference.date
            : ""),
      );
    }
    for (const f of a.findings) {
      heading(f.risk.toUpperCase() + "    " + f.name + "   /   " + (f.types || [f.type]).join(", "));
      for (const r of f.reasons || [f]) {
        p(r.why + " " + r.question);
        if (r.ref != null) p(r.source + "   " + fmt(r.ref) + "    Difference " + fmt(r.diff));
      }
      const item = a.items.find((x) => x.id === f.itemId);
      if (item) p("Evidence · page " + item.page + "   " + item.source);
      if (f.overcharge > 0) p("Potential overcharge (unconfirmed): " + fmt(f.overcharge));
    }
    if (a.summary.notes?.length) {
      heading("Data quality notes (not counted as findings)");
      for (const n of a.summary.notes) p(n.name + "   " + n.text);
    }
    if (a.summary.changes.length) {
      heading("Estimate and final bill");
      for (const x of a.summary.changes)
        p(x.name + "   " + fmt(x.before) + "   to   " + fmt(x.after));
    }
    const products = a.items
      .filter((i) => i.product)
      .map((i) => ({ i, p: require("../catalogue/catalogue").all.get(i.product) }))
      .filter((x) => x.p);
    if (products.length) {
      heading("Product references");
      for (const { i, p: product } of products) {
        const quote =
          i.reference &&
          i.unit &&
          require("../catalogue/catalogue").quote(product, i.quantity);
        p(
          product.name +
            "   /   " +
            product.source +
            " " +
            (product.date || "") +
            "   /   " +
            (product.pack || "") +
            (product.price
              ? " at " + fmt(product.price)
              : " · price unavailable") +
            (quote
              ? "   /   " + quote.packs + " pack(s) for " + fmt(quote.cost)
              : ""),
        );
      }
      p(
        "Confirm formulation, pack, current price and stock with a pharmacist. The product list is a dated reference.",
      );
    }
    heading("About this review");
    p(
      "This report is an automated preliminary billing review. It is not a legal determination of overcharging, fraud, or medical necessity. Reference prices may have specific eligibility and applicability conditions. All flagged items should be verified with the hospital and relevant authorities.",
    );
  }
  const n = pdf.bufferedPageRange().count;
  for (let j = 0; j < n; j++) {
    pdf.switchToPage(j);
    pdf
      .fontSize(8)
      .fillColor("#657789")
      .text(
        "BillLens    /    Private                                      " +
          (j + 1) +
          " of " +
          n,
        46,
        779,
        { lineBreak: false },
      );
  }
  pdf.end();
}
module.exports = report;
