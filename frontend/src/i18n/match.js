// Finds the translation of a piece of screen text. Dictionary keys are English
// sentences; "{0}" stands for a number or name that is filled in at run time.
const literal = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const marks = /\{(\d)\}/g;

export function createTranslator(dictionary) {
  const templates = Object.keys(dictionary)
    .filter((key) => /\{\d\}/.test(key))
    .map((key) => {
      const order = [...key.matchAll(marks)].map((m) => m[1]);
      return {
        key,
        order,
        pattern: new RegExp("^" + key.split(/\{\d\}/).map(literal).join("(.*?)") + "$"),
        opens: /^\{\d\}/.test(key) ? 0 : 1,
        weight: key.replace(marks, "").length,
      };
    })
    // Sentences that start with fixed words come first, so a leading blank cannot
    // swallow them; then the most specific sentence wins.
    .sort((a, b) => b.opens - a.opens || b.weight - a.weight);

  function find(text, depth) {
    if (Object.hasOwn(dictionary, text)) return dictionary[text];
    if (depth > 2) return null;
    for (const { key, order, pattern } of templates) {
      const found = pattern.exec(text);
      if (!found) continue;
      const values = {};
      order.forEach((n, i) => (values[n] = translate(found[i + 1], depth + 1) ?? found[i + 1]));
      return dictionary[key].replace(marks, (_, n) => values[n]);
    }
    return null;
  }
  // Null when there is nothing to change. Surrounding space is kept.
  function translate(english, depth = 0) {
    const [, before, body, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(english);
    if (!body) return null;
    const found = find(body.replace(/\s+/g, " "), depth);
    return found === null ? null : before + found + after;
  }
  return translate;
}
