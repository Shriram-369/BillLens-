import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createTranslator } from "../src/i18n/match.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../src/i18n/${name}.json`, import.meta.url)));
const [en, mr, hi] = ["en", "mr", "hi"].map(read);
const marks = (s) => (s.match(/\{\d\}/g) || []).sort().join();

test("every label has Marathi and Hindi with the same blanks", () => {
  for (const [lang, dictionary] of [["mr", mr], ["hi", hi]]) {
    assert.deepEqual(Object.keys(dictionary).sort(), Object.keys(en).sort(), lang);
    for (const [key, value] of Object.entries(dictionary)) {
      assert.ok(value.trim(), `${lang}: ${key}`);
      assert.equal(marks(value), marks(key), `${lang}: ${key}`);
    }
  }
});

test("sentences with numbers and names are translated whole", () => {
  const t = createTranslator(mr);
  assert.equal(t("Page 3"), "पान 3");
  assert.equal(t("  Upload   documents "), "  " + mr["Upload documents"] + " ");
  assert.equal(t("Matched line: CBC test 1 450 450 — scroll to locate on this scanned page"),
    "जुळलेली ओळ: CBC test 1 450 450 — या स्कॅन केलेल्या पानावर शोधण्यासाठी स्क्रोल करा");
  // A translated sentence may sit inside another, and may be empty.
  assert.match(t("No discrepancies found in this bill. 2 of 5 lines had no reference price, so their rates were not compared."), /5 पैकी 2/);
  assert.doesNotMatch(t("No discrepancies found in this bill."), /\{0\}/);
  // Data is left as it is.
  assert.equal(t("Zerodol 100 Tablet"), null);
  assert.equal(t(""), null);
});

test("text put together from several parts is translated", () => {
  const t = createTranslator(hi);
  assert.doesNotMatch(t("86% above the Synthetic demo rate per unit · +1 more"), /[a-z]{3}/);
  assert.doesNotMatch(t("₹650 charged again, matching line 2 (no date given)"), /[a-z]{3}/);
  assert.doesNotMatch(t("Take 1 in the morning and half in the night after food"), /[a-z]{3}/i);
  // A medicine name containing "and" or "in" stays as printed.
  assert.equal(t("Aceclofenac 100mg and Paracetamol 325mg Tablets"), null);
});

test("every sentence the audit engine writes on a finding has a translation", () => {
  const audit = readFileSync(new URL("../../backend/services/audit/audit.js", import.meta.url), "utf8");
  const sentences = [...audit.matchAll(/^\s+"([A-Z][^"]* [^"]*[.?])",$/gm)].map((m) => m[1]);
  assert.ok(sentences.length > 10);
  // Lines of the English clarification letter are not screen labels.
  for (const s of sentences) if (!/^(Dear|Please|I would|To the|Subject)/.test(s)) assert.ok(s in en, s);
});
