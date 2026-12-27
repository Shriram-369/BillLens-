const PDF = require("pdfkit"),
  fs = require("fs"),
  path = require("path");
const dir = path.join(__dirname, "../../examples");
fs.mkdirSync(dir, { recursive: true });
const cases = [
  [
    "01_hospital_bill",
    "Final hospital bill",
    [
      "Room charge | 2 | 1600 | 3200",
      "CBC | 1 | 650 | 650",
      "CBC | 1 | 650 | 650",
      "MRI Brain Plain | 1 | 7500 | 7500",
      "Paracetamol Tablets IP 650 mg | 15 tablets | 2 | 30",
      "Sterile surgical gloves size 7 | 2 pairs | 95 | 190",
      "Nursing | 2 | 500 | 1100",
      "Consultation | 1 | 700 | 700",
      "Subtotal: 14020",
      "Discount: 20",
      "Grand Total: 14000",
      "Paid: 9000",
    ],
  ],
  [
    "02_pharmacy_receipt",
    "Pharmacy receipt",
    ["Paracetamol Tablets IP 650 mg | 15 tablets | 2 | 30", "Total: 30"],
  ],
  [
    "03_treatment_estimate",
    "Treatment estimate",
    [
      "Room charge | 2 | 1500 | 3000",
      "CBC | 1 | 650 | 650",
      "MRI Brain Plain | 1 | 6000 | 6000",
      "Nursing | 2 | 500 | 1000",
      "Consultation | 1 | 700 | 700",
      "Total: 11350",
    ],
  ],
  [
    "04_discharge_summary",
    "Discharge summary",
    [
      "Tests documented: Complete Blood Count",
      "Follow-up consultation recorded.",
      "Medicines recorded: Paracetamol Tablets IP 650 mg.",
    ],
  ],
  [
    "05_prescription",
    "Prescription",
    [
      "Paracetamol Tablets IP 650 mg | 15",
      "Oral Rehydration Salts IP 20.5g Sachet (WHO Formula) | 2",
    ],
  ],
];
for (const [id, title, rows] of cases) {
  const d = new PDF({ size: "A4", margin: 52 });
  d.pipe(fs.createWriteStream(path.join(dir, id + ".pdf")));
  d.fillColor("#08776e")
    .fontSize(11)
    .text("BILLLENS   /   SYNTHETIC DEMO   /   NO CLINICAL USE")
    .moveDown(2);
  d.fillColor("#102a43").fontSize(23).text(title).moveDown();
  d.fontSize(12)
    .text("Hospital: Sample Valley Hospital")
    .text("Patient: Demo Patient")
    .text("Bill No: BL-1001")
    .text("Date: 2026-12-22")
    .moveDown(2);
  if (id.startsWith("0") && +id[1] < 4)
    d.fillColor("#08776e")
      .text("Item | Quantity | Rate | Amount (INR)")
      .moveDown();
  for (const row of rows)
    d.fillColor("#17344c").fontSize(11).text(row).moveDown(0.8);
  d.end();
}
