import { useEffect, useState, useSyncExternalStore } from "react";
import mr from "./mr.json";
import hi from "./hi.json";
import { api } from "../api";
import { createTranslator } from "./match";

const DICTIONARIES = { mr, hi };
const listeners = new Set();
let lang = localStorage.getItem("billlens.lang") || "en";
const subscribe = (f) => (listeners.add(f), () => listeners.delete(f));
export const useLang = () => useSyncExternalStore(subscribe, () => lang);

// Labels are keyed by their English text and swapped in place, so no request is needed.
const translators = { mr: createTranslator(mr), hi: createTranslator(hi) };
const ATTRIBUTES = ["placeholder", "aria-label", "title", "alt", "data-label"];
const SKIP = "script, style, [data-no-translate]";
const seen = new WeakMap();
// Returns what to show, remembering the English so the language can change again.
function swap(target, slot, current) {
  let slots = seen.get(target);
  if (!slots) seen.set(target, (slots = {}));
  const record = slots[slot];
  const english = record && current === record.shown ? record.english : current;
  const shown = translators[lang]?.(english) ?? english;
  slots[slot] = { english, shown };
  return shown;
}
function label(node) {
  // A text box holds the person's own writing.
  if (node.parentElement?.closest("textarea, " + SKIP)) return;
  const shown = swap(node, "text", node.nodeValue);
  if (shown !== node.nodeValue) node.nodeValue = shown;
}
function attributes(element, names = ATTRIBUTES) {
  if (element.closest(SKIP)) return;
  for (const name of names) {
    const value = element.getAttribute(name);
    if (value === null) continue;
    const shown = swap(element, name, value);
    if (shown !== value) element.setAttribute(name, shown);
  }
}
function walk(root) {
  if (root.nodeType === 3) return label(root);
  if (root.nodeType !== 1) return;
  attributes(root);
  const nodes = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  while (nodes.nextNode()) nodes.currentNode.nodeType === 3 ? label(nodes.currentNode) : attributes(nodes.currentNode);
}
new MutationObserver((changes) => {
  for (const c of changes)
    c.type === "characterData" ? label(c.target) : c.type === "attributes" ? attributes(c.target, [c.attributeName]) : c.addedNodes.forEach(walk);
}).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });

export function setLang(next) {
  lang = next;
  localStorage.setItem("billlens.lang", next);
  document.documentElement.lang = next;
  walk(document.body);
  listeners.forEach((f) => f());
}

export function LanguageSwitcher() {
  const current = useLang();
  return (
    <div className="lang" role="group" aria-label="Language" data-no-translate>
      {[["en", "EN"], ["mr", "मराठी"], ["hi", "हिंदी"]].map(([k, name]) => (
        <button key={k} type="button" aria-pressed={current === k} onClick={() => setLang(k)}>{name}</button>
      ))}
    </div>
  );
}

// Translations of findings and letters are kept for this session only.
const cache = new Map();
export function Translated({ text }) {
  const current = useLang();
  const [state, set] = useState({});
  const key = current + "\n" + text;
  useEffect(() => {
    if (current === "en" || !text || cache.has(key)) return;
    const timer = setTimeout(() => {
      api("/audits/translate", { texts: [text], lang: current })
        .then((r) => cache.set(key, r.translations[0]))
        .then(() => set({ key }))
        .catch(() => set({ key, failed: true }));
    }, 500);
    return () => clearTimeout(timer);
  }, [key]);
  if (current === "en") return text;
  return (
    <span data-no-translate style={{ whiteSpace: "pre-wrap" }}>
      {cache.get(key) || text}
      {!cache.has(key) && (
        <small className="inline-flex items-center gap-1.5 mt-1">
          {!(state.key === key && state.failed) && <span className="spinner" aria-hidden="true" />}
          {state.key === key && state.failed ? "Translation unavailable. Showing English." : "Translating…"}
        </small>
      )}
    </span>
  );
}
