// Swaps names, numbers and contact details for placeholders before text leaves
// the server, and puts them back afterwards.
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const COMMON = /^(mrs?|miss|dr|shri|smt|hospital|clinic|care|medical|the|and|city|centre|center|institute|general)$/i;

function redact(texts, names = []) {
  const held = [];
  const hold = (value) => {
    let i = held.indexOf(value);
    if (i < 0) i = held.push(value) - 1;
    return `[[#${i}]]`;
  };
  // Whole values first, then each part of a name.
  const words = names
    .filter(Boolean)
    .flatMap((n) => [String(n).trim(), ...String(n).split(/[\s,.]+/).filter((w) => !COMMON.test(w))])
    .filter((w) => w.length > 2)
    .sort((a, b) => b.length - a.length);
  const out = texts.map((text) => {
    let t = text
      .replace(/[^\s@]+@[^\s@]+\.[a-z]{2,}/gi, hold)
      .replace(/(?<![\d₹,.\/-])(?:\+91[\s-]?)?[6-9]\d{9}(?!\d|[.,]\d)/g, hold)
      .replace(/^([ \t]*(?:patient|name|address|phone|mobile|uhid|mrn|ip no|bill no|policy|member|hospital|to|from)\b[^:\n]{0,20}:[ \t]*)(.+)$/gim, (m, label, value) => label + hold(value));
    for (const w of words) t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(w)}(?![\\p{L}\\p{N}])`, "giu"), hold);
    return t;
  });
  const restore = (s) => {
    for (let n = 0; n < 3; n++) s = s.replace(/\[\[#(\d+)\]\]/g, (m, i) => held[i] ?? m);
    return s;
  };
  return { out, restore };
}
module.exports = redact;
