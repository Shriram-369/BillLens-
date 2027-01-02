// Spelling help for imported datasets. The medicine words found in them are held
// in memory, and a word the person typed that is not among them is compared with
// those words by edit distance.
const { Product, Rate } = require("../../models/models");

const TTL = 10 * 60000;
// Words that describe a pack rather than name a medicine are never "corrected".
const GENERIC = new Set("tablet tablets capsule capsules syrup injection cream ointment drops strip bottle vial ampoule suspension solution forte plus with each".split(" "));

function build(texts) {
  const words = new Map();
  for (const text of texts) add(words, text);
  return words;
}
function add(words, text) {
  for (const word of String(text || "").toLowerCase().split(/[^a-z]+/))
    if (word.length >= 4 && !GENERIC.has(word)) words.set(word, (words.get(word) || 0) + 1);
}

// Edits between two words; two swapped letters count once. Stops past `max`.
function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before, previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      let cost = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, before[j - 2] + 1);
      current.push(cost);
      least = Math.min(least, cost);
    }
    if (least > max) return max + 1;
    before = previous;
    previous = current;
  }
  return previous[b.length];
}

// The closest words, nearest and most common first. Null if the word is fine:
// known, too short to judge, or the start of a known word (still being typed).
function near(word, words) {
  if (!/^[a-z]{4,}$/.test(word) || GENERIC.has(word) || words.has(word)) return null;
  for (const known of words.keys()) if (known.startsWith(word)) return null;
  const max = word.length >= 7 ? 2 : 1;
  let best = max + 1, found = [];
  for (const [known, count] of words) {
    const d = distance(word, known, max);
    if (d > max || d > best) continue;
    if (d < best) { best = d; found = []; }
    found.push([known, count]);
  }
  return found.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map((x) => x[0]);
}

// Up to three respellings of the query. Only a single one is safe to apply.
function respell(query, words) {
  let queries = [String(query).toLowerCase()], changed = false;
  for (const word of new Set(queries[0].split(/[^a-z0-9]+/))) {
    const options = near(word, words);
    if (!options?.length) continue;
    changed = true;
    queries = queries.flatMap((q) => options.map((o) => q.replace(new RegExp(`(?<![a-z0-9])${word}(?![a-z0-9])`, "g"), o))).slice(0, 3);
  }
  return changed ? queries : [];
}

let cached, loadedAt = 0;
async function load() {
  const words = new Map();
  for (const Model of [Rate, Product]) {
    const rows = Model.find({ trustLevel: { $exists: true } }, { normalizedName: 1, normalizedComposition: 1, _id: 0 }).lean().cursor();
    for await (const x of rows) {
      add(words, x.normalizedName);
      add(words, x.normalizedComposition);
    }
  }
  return words;
}
async function corrections(query) {
  if (!cached || Date.now() - loadedAt > TTL) {
    loadedAt = Date.now();
    cached = load().catch((e) => { cached = null; throw e; });
  }
  return respell(query, await cached);
}
module.exports = { corrections, respell, build, distance };
