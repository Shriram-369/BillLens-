import { useEffect, useState, useSyncExternalStore } from "react";
import mr from "./mr.json";
import hi from "./hi.json";
import { api } from "../api";

const DICTIONARIES = { mr, hi };
const listeners = new Set();
let lang = localStorage.getItem("billlens.lang") || "en";
const subscribe = (f) => (listeners.add(f), () => listeners.delete(f));
export const useLang = () => useSyncExternalStore(subscribe, () => lang);

// Labels are keyed by their English text and swapped in place, so no request is needed.
const seen = new WeakMap();
function label(node) {
  if (node.parentElement?.closest("textarea, input, script, style, [data-no-translate]")) return;
  const record = seen.get(node);
  const english = record && node.nodeValue === record.shown ? record.english : node.nodeValue;
  const word = english.trim();
  const found = DICTIONARIES[lang]?.[word];
  const shown = found ? english.replace(word, found) : english;
  if (shown !== node.nodeValue) node.nodeValue = shown;
  seen.set(node, { english, shown });
}
function walk(root) {
  if (root.nodeType === 3) return label(root);
  const nodes = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (nodes.nextNode()) label(nodes.currentNode);
}
new MutationObserver((changes) => {
  for (const c of changes) c.type === "characterData" ? label(c.target) : c.addedNodes.forEach(walk);
}).observe(document.body, { subtree: true, childList: true, characterData: true });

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
      {!cache.has(key) && <small className="block">{state.key === key && state.failed ? "Translation unavailable. Showing English." : "Translating…"}</small>}
    </span>
  );
}
