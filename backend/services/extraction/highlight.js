// Renders one PDF page and finds the matched bill line in its text layer.
const squash = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9.]/g, "");

async function highlightPage(data, number, item, occurrence = 0) {
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const { createCanvas } = require("@napi-rs/canvas");
  const task = pdf.getDocument({ data: new Uint8Array(data), isEvalSupported: false, useSystemFonts: true, maxImageSize: 40000000, verbosity: 0 });
  try {
    const doc = await task.promise;
    const page = await doc.getPage(Math.min(Math.max(1, number || 1), doc.numPages));
    const size = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(2, 1600 / Math.max(size.width, size.height)) });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
    const rows = new Map();
    for (const x of (await page.getTextContent()).items) {
      if (!x.str?.trim()) continue;
      const y = Math.round(x.transform[5] / 3);
      rows.set(y, [...(rows.get(y) || []), x]);
    }
    const lines = [...rows.values()].map((r) => {
      r.sort((a, b) => a.transform[4] - b.transform[4]);
      return { r, text: squash(r.map((x) => x.str).join("")) };
    });
    const source = squash(item.source), name = squash(item.name), total = item.total != null ? String(item.total) : "";
    // Repeated lines are boxed in the order they are printed, top first.
    const same = source ? lines.filter((l) => l.text === source).sort((a, b) => b.r[0].transform[5] - a.r[0].transform[5]) : [];
    const hit =
      same[Math.min(occurrence, same.length - 1)] ||
      (source && lines.find((l) => l.text.includes(source))) ||
      (name && lines.find((l) => l.text.includes(name) && l.text.includes(total)));
    let box = null;
    if (hit) {
      const x0 = Math.min(...hit.r.map((x) => x.transform[4]));
      const x1 = Math.max(...hit.r.map((x) => x.transform[4] + x.width));
      const y = hit.r[0].transform[5];
      const h = Math.max(...hit.r.map((x) => x.height || 10));
      const [a, b, c, d] = viewport.convertToViewportRectangle([x0 - 3, y - h * 0.35, x1 + 3, y + h]);
      box = { x: Math.min(a, c) / viewport.width, y: Math.min(b, d) / viewport.height, w: Math.abs(c - a) / viewport.width, h: Math.abs(d - b) / viewport.height };
    }
    return { image: "data:image/png;base64," + canvas.toBuffer("image/png").toString("base64"), box };
  } finally {
    await task.destroy();
  }
}
module.exports = highlightPage;
