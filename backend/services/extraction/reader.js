const fs = require("node:fs"),
  path = require("node:path"),
  sharp = require("sharp"),
  ai = require("../gemini/ai");
const { fail, z, digest, token } = require("../../utils/lib");
const E = process.env,
  root = path.resolve(__dirname, "../../.private");
fs.mkdirSync(root, { recursive: true, mode: 0o700 });
const cdn = require("cloudinary").v2;
const cloud = !!(
  E.CLOUDINARY_CLOUD_NAME &&
  E.CLOUDINARY_API_KEY &&
  E.CLOUDINARY_API_SECRET
);
if (cloud)
  cdn.config({
    cloud_name: E.CLOUDINARY_CLOUD_NAME,
    api_key: E.CLOUDINARY_API_KEY,
    api_secret: E.CLOUDINARY_API_SECRET,
    secure: true,
  });
const upload = require("multer")({
  limits: {
    fileSize: (+E.MAX_FILE_SIZE_MB || 10) * 1048576,
    files: +E.MAX_FILES_PER_AUDIT || 10,
    fields: 10,
  },
});
function mime(b) {
  if (!b) fail("Choose a document.");
  const sig = b.subarray(0, 8).toString("hex");
  if (sig.startsWith("255044462d")) return "application/pdf";
  if (sig.startsWith("ffd8ff")) return "image/jpeg";
  if (sig === "89504e470d0a1a0a") return "image/png";
  if (sig.startsWith("52494646") && b.toString("ascii", 8, 12) === "WEBP")
    return "image/webp";
  fail("Choose a valid PDF, PNG, JPG or WebP.");
}
async function store(b) {
  const id = token();
  if (cloud) {
    const file = await new Promise((ok, no) =>
      cdn.uploader
        .upload_stream(
          {
            public_id: "billlens/" + id,
            type: "authenticated",
            resource_type: "raw",
          },
          (err, out) => (err ? no(err) : ok(out)),
        )
        .end(b),
    );
    return { cloud: file.public_id };
  }
  fs.writeFileSync(path.join(root, id), b, { mode: 0o600 });
  return { path: id };
}
async function load(doc) {
  if (doc.cloud) {
    const url = cdn.utils.private_download_url(doc.cloud, "", {
      type: "authenticated",
      resource_type: "raw",
      expires_at: Math.floor(Date.now() / 1000) + 90,
    });
    const r = await fetch(url);
    if (!r.ok) fail("Private download failed.", 503);
    return Buffer.from(await r.arrayBuffer());
  }
  if (!doc.path) fail("The original expired.", 410);
  return fs.promises.readFile(path.join(root, path.basename(doc.path)));
}
async function discard(d) {
  if (d.cloud) {
    const result = await cdn.uploader.destroy(d.cloud, {
      type: "authenticated",
      resource_type: "raw",
      invalidate: true,
    });
    if (!["ok", "not found"].includes(result.result))
      fail("Storage cleanup needs a retry.", 503);
  }
  if (d.path)
    await fs.promises.rm(path.join(root, path.basename(d.path)), {
      force: true,
    });
}
const image = (b) =>
  sharp(b, { limitInputPixels: 40000000 })
    .rotate()
    .resize({ width: 1900, height: 2300, fit: "inside" })
    .grayscale()
    .normalise()
    .png()
    .toBuffer();
let ocrWorker, idle, queue = Promise.resolve();
const stopOcr = async () => {
  const worker = ocrWorker;
  ocrWorker = undefined;
  await (await worker)?.terminate();
};
// One worker, used in turn, and released after 15 idle seconds.
function recognize(png) {
  const job = queue.then(async () => {
    clearTimeout(idle);
    ocrWorker ||= require("tesseract.js").createWorker("eng", 1, {
      langPath: path.join(__dirname, "../../data"),
      gzip: false,
      cacheMethod: "none",
    });
    try {
      return await (await ocrWorker).recognize(png, {}, { text: true, blocks: true });
    } catch (e) {
      await stopOcr().catch(() => {});
      throw e;
    } finally {
      idle = setTimeout(() => stopOcr().catch(() => {}), 15000);
    }
  });
  queue = job.catch(() => {});
  return job;
}
async function scan(b, _unused, pack = false) {
  if (ai.available()) {
    try {
      return {
        text: await ai.ask(
          "Transcribe all visible lines exactly with line breaks. For tables use name | quantity | unit price | total. Do not guess illegible names or quantities.",
          { image: b },
        ),
        method: "Gemini Vision",
      };
    } catch {}
  }
  const { data } = await recognize(await image(b));
  return {
    text: data.text,
    method: "OCR",
    confidence: data.confidence,
    boxes: data.blocks?.flatMap((b) =>
      b.paragraphs.flatMap((p) =>
        p.lines.map((l) => ({ text: l.text, box: l.bbox })),
      ),
    ),
  };
}
async function read(b, consent) {
  if (mime(b) !== "application/pdf") return [await scan(b, consent)];
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdf.getDocument({
    data: new Uint8Array(b),
    maxImageSize: 40000000,
    isEvalSupported: false,
    useSystemFonts: true,
    verbosity: 0,
  });
  try {
    const doc = await task.promise,
      pages = [];
    if (doc.numPages > (+E.MAX_PDF_PAGES || 150))
      fail("Split this large PDF before uploading.");
    // A few pages at a time: rendering every scan at once would use too much memory.
    let next = 1;
    const one = async (i) => {
      try {
        const page = await doc.getPage(i);
        const lines = new Map();
        for (const x of (await page.getTextContent()).items) {
          if (!x.str?.trim()) continue;
          const y = Math.round(x.transform[5] / 3);
          if (!lines.has(y)) lines.set(y, []);
          lines.get(y).push({ x: x.transform[4], text: x.str.trim() });
        }
        const text = [...lines]
          .sort((a, b) => b[0] - a[0])
          .map(([, r]) =>
            r
              .sort((a, b) => a.x - b.x)
              .map((x) => x.text)
              .join(" "),
          )
          .join("\n");
        if ((text.length >= 28 && /\d/.test(text)) || text.length > 120)
          pages[i - 1] = { text, method: "PDF" };
        else {
          const dim = page.getViewport({ scale: 1 }),
            viewport = page.getViewport({
              scale: Math.min(2.5, 2300 / Math.max(dim.width, dim.height)),
            });
          const canvas = require("@napi-rs/canvas").createCanvas(
            Math.ceil(viewport.width),
            Math.ceil(viewport.height),
          );
          await page.render({
            canvasContext: canvas.getContext("2d"),
            viewport,
          }).promise;
          pages[i - 1] = await scan(canvas.toBuffer("image/png"), consent);
        }
        page.cleanup();
      } catch {
        pages[i - 1] = { text: "", method: "Unreadable page" };
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(4, doc.numPages) }, async () => {
        while (next <= doc.numPages) await one(next++);
      }),
    );
    return pages;
  } finally {
    await task.destroy();
  }
}
const types = [
  "bill",
  "pharmacy",
  "estimate",
  "discharge",
  "prescription",
  "diagnostic",
  "other",
];
function classify(name, t) {
  const q = (t.slice(0, 210) + " " + name).replace(/_/g, " ");
  return /discharge summary/i.test(q)
    ? "discharge"
    : /estimate|quotation/i.test(q)
      ? "estimate"
      : /prescription/i.test(q)
        ? "prescription"
        : /diagnostic report|test report|lab report/i.test(q)
          ? "diagnostic"
          : /hospital bill|final bill|inpatient bill/i.test(q)
            ? "bill"
            : /pharmacy|chemist/i.test(q)
              ? "pharmacy"
              : /bill|invoice|receipt|grand total/i.test(t + " " + name)
                ? "bill"
                : "other";
}
const categories = [
  "Medicine",
  "Diagnostic",
  "Procedure",
  "Consumable",
  "Medical device",
  "Room",
  "Consultation",
  "Nursing",
  "Surgery",
  "Implant",
  "Administration",
  "Other",
];
function category(s) {
  for (const [pattern, i] of [
    [/insertion|injection administration/i, 2],
    [/stent|implant/i, 9],
    [
      /glove|bandage|syringe|gauze|cotton|cannula|catheter|tape|needle|mask|suture|iv set/i,
      3,
    ],
    [
      /capsule|tablet|\btab\b|syrup|suspension|injection|medicine|mg\b|dolo|crocin|pcm\b|pharmacy/i,
      0,
    ],
    [
      /scan|cbc|blood|mri|test|x.ray|ultrasound|diagnostic|haemoglobin|ecg|investigation/i,
      1,
    ],
    [/room|bed |icu/i, 5],
    [/visit|consult|^dr\.? /i, 6],
    [/nurs/i, 7],
    [/surgery|operation|ectomy/i, 8],
    [/registration|admin/i, 10],
    [/monitor|device|meter/i, 4],
    [/procedure|therapy/i, 2],
  ])
    if (pattern.test(s)) return categories[i];
  return "Other";
}
// Patient, hospital and admission details are never charges.
const META = /^\W*(address|contact|ph\b|phone|mobile|name\b|age\b|sex\b|gender|payer|consulting|patient\s*(uid|id|name|no)|uhid|mrn|reg(istration)?\.?\s*no|admission\s*(no|date)|discharge|bed\s*no|ward\b|timing|gstin|e-?mail|date\b|paid amount)|address\s*:|contact\s*(no|:)|\b\d{10,}\b|[-–]\s*\d{6}\b/i;
const BREAKUP = /detail(ed)?\s*(bill\s*)?break\s*-?\s*up/i;
// A summary table repeats the detailed rows, so only the detail is counted.
function lines(text) {
  const at = text.search(BREAKUP);
  if (at >= 0) {
    const detail = parseRows(text.slice(at));
    if (detail.length) return detail;
  }
  return parseRows(text);
}
function parseRows(text) {
  const out = [];
  const rateFirst = /\brate\W+(units?|qty|quantity)\b/i.test(text);
  for (const line of text.split(/\r?\n/)) {
    if (META.test(line.trim())) continue;
    let rowDate;
    const prepared = line
      .replace(/^\W*\d{4,8}\s+(?=\S)/, "")
      .replace(/^\W*(\d{1,2}[\/.-]\d{1,2}[\/.-](?:\d{4}|\d{2}))(?:\s+\d{1,2}[:.]\d{2}(?:\s*[AP]\.?M\.?)?)?\s+/i, (_, d) => ((rowDate = d), ""))
      // Units such as "1 1/4" or "1 1⁄4".
      .replace(/(?<=\s)(\d+?)\s*([1-3])\s*[\/⁄]\s*([2-4])(?=[\s|]+[\d.,]+\W*$)/, (_, w, n, d) => String(+w + n / d));
    const clean = prepared.replace(/₹|\bINR\b|\bRs\.?\s|,/gi, "").replace(/\s+[x×]\s+(?=[\d.]+\s+[\d.]+$)/i, " ")
      .trim();
    if (
      /^\W*(sub.?total|net |total|grand|paid|amount|tax|[isc]?gst|discount|balance|advance|bill no|invoice|date|patient|page |estimate total|round off)/i.test(
        clean,
      )
    )
      continue;
    const unitMatch = clean.match(
      /\b(\d+(?:\.\d+)?)\s*\|?\s*(tablets?|tabs?|capsules?|caps?|pairs?|pieces?|packs?|strips?|vials?|ml)\b(?=[\s|]+[\d.]+[\s|]+[\d.]+$)/i,
    );
    const unit = unitMatch?.[2]
      .toLowerCase()
      .replace(/s$/, "")
      .replace(/^tab$/, "tablet")
      .replace(/^cap$/, "capsule");
    const parts = (unit ? clean.replace(unitMatch[0], unitMatch[1]) : clean)
      .replace(/^\d+[.)]\s+/, "")
      .split(/(?:\s*\|\s*|\s+)/);
    const nums = [];
    while (
      parts.length > 1 &&
      nums.length < 3 &&
      /^-?\d+(\.\d+)?$/.test(parts.at(-1))
    )
      nums.unshift(+parts.pop());
    if (
      !nums.length ||
      !/[a-z]/i.test(parts.join("")) ||
      (nums.length < 3 &&
        !line.includes("|") &&
        !/\.\d{2}\W*$|\s{2,}|₹|INR|Rs\.?\s*[\d,.]+\W*$/i.test(line))
    )
      continue;
    if (rateFirst && nums.length === 3) [nums[0], nums[1]] = [nums[1], nums[0]];
    const date = rowDate || line.match(
      /\b(?:\d{4}-\d\d-\d\d|\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4})\b/,
    )?.[0];
    const name = parts
      .join(" ")
      .replace(date || "", "")
      .replace(/[\s:–-]+$/, "")
      .trim();
    if (!name || name.length > 250) continue;
    out.push({
      name,
      unit,
      category: category(name),
      quantity: nums.length === 3 ? nums[0] : null,
      rate: nums.length === 3 ? nums[1] : null,
      total: nums.at(-1),
      date: date && billDate(date),
      source: line,
    });
  }
  return out;
}
const number = z.number().finite().min(-1e8).max(1e8).nullable();
const shape = z.object({
  name: z.string().min(1).max(250),
  category: z.enum(categories),
  quantity: number,
  rate: number,
  total: number,
  date: z.string().nullish(),
  unit: z.string().max(40).nullish(),
});
async function extract(page, consent) {
  const local = lines(page.text);
  if (ai.available() && page.text) {
    try {
      const safe = page.text
        .split("\n")
        .filter(
          (x) =>
            !/(patient|address|contact|phone|name:|uhid|mrn|invoice|bill no|hospital|@)/i.test(
              x,
            ),
        )
        .join("\n")
        .slice(0, 16000);
      const data = await ai.ask(
        "Extract billed lines only, excluding subtotals, adjustments, addresses, phone and admission numbers. If there is a detailed breakup, ignore the summary table. Preserve repeated charges. JSON array of {name:exact name,category:one of " +
          categories.join("/") +
          ",quantity:number|null,unit:string|null,rate:number|null,total:number|null,date:string|null,source:exact original line}. No inferred values.\n" +
          safe,
        { json: true },
      );
      const rows = z
        .array(shape.extend({ source: z.string().min(1) }))
        .parse(data);
      if (
        rows.length &&
        rows.length >= local.length &&
        rows.every(
          (r) =>
            safe.includes(r.source) &&
            r.source.toLowerCase().includes(r.name.toLowerCase()) &&
            [r.quantity, r.total, r.rate].every(
              (n) =>
                n == null || r.source.replaceAll(",", "").includes(String(n)),
            ),
        )
      )
        return rows.map((r) => ({ ...r, ai: true }));
    } catch {}
    page.fallback = true;
  }
  return local;
}
function billDate(s) {
  const local = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4}|\d{2})\b/);
  const iso = local
    ? (local[3].length === 2 ? "20" : "") + local[3] +
      "-" +
      local[2].padStart(2, "0") +
      "-" +
      local[1].padStart(2, "0")
    : s;
  return z.iso.date().safeParse(iso).success ? iso : s;
}
function header(txt) {
  const field = (re) => txt.match(re)?.[1]?.trim() || "";
  const value = (label) => {
    const x = txt
      .replaceAll(",", "")
      .match(
        new RegExp(
          "^(?:" +
            label +
            ")\\s*[:| -]*\\s*(?:₹|Rs\\.?|INR)?\\s*([\\d.]+)\\s*$",
          "im",
        ),
      );
    return x && Number.isFinite(+x[1]) ? +x[1] : null;
  };
  return {
    hospital:
      field(/^hospital(?: name)?\s*:\s*(.+)$/im) ||
      field(/^(.{1,80}(?:hospital|clinic))$/im),
    patient: field(/^patient(?: name)?\s*:\s*(.+)$/im),
    number: field(/^(?:bill|invoice)\s*(?:number|no\.?|#)\s*[:#-]?\s*(.+)$/im),
    date: billDate(field(/^(?:bill |invoice )?date\s*:\s*(.+)$/im)),
    total: value(
      "grand total|total bill amount|total amount|amount payable|net payable|bill total|total|net amount",
    ),
    discount: value("discount"),
    tax: value("tax|gst"),
    paid: value("paid|amount paid"),
    // A detailed breakup has one subtotal per section, none for the whole bill.
    // Several subtotals are section totals, not one for the whole bill.
    subtotal: BREAKUP.test(txt) || (txt.match(/^\W*sub.?total/gim) || []).length > 1 ? null : value("sub.?total"),
  };
}
module.exports = {
  upload,
  cloud,
  mime,
  store,
  load,
  discard,
  read,
  types,
  classify,
  category,
  categories,
  lines,
  BREAKUP,
  extract,
  header,
  shape,
  image,
};
module.exports.parseLines = lines;
