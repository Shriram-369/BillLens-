import { useRef, useState } from "react";
import DynamicLoader from "./components/common/DynamicLoader";
import { Link } from "react-router-dom";
import { api, money } from "./api";

const WHEN = ["morning", "afternoon", "night", "bedtime"];
const CODES = { OD: 1, BD: 2, BID: 2, TDS: 3, TID: 3, QID: 4, HS: 1 };
const list = (a) => (a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a.at(-1) : a[0]);

export function plain(l) {
  const code = Object.keys(CODES).find((c) => new RegExp(`\\b${c}\\b`, "i").test(l.timing));
  const parts = l.dose ? l.dose.split("-").map((d) => (d.trim() === "½" ? 0.5 : Number(d))) : [];
  const perDay = /sos/i.test(l.timing) ? 0 : parts.reduce((a, b) => a + b, 0) || CODES[code] || 0;
  const unit = /cap/i.test(l.form) ? "capsule" : /tab/i.test(l.form + " " + (l.product || "")) ? "tablet" : "";
  const food = /after (food|meal)/i.test(l.timing) ? " after food" : /before (food|meal)/i.test(l.timing) ? " before food" : "";
  const times = parts.map((n, i) => n && `${n === 0.5 ? "half" : n} in the ${parts.length === 3 && i === 2 ? "night" : WHEN[i]}`).filter(Boolean);
  const how = /sos/i.test(l.timing) ? "Take only when needed, as your doctor advised"
    : times.length ? `Take ${list(times)}`
    : perDay ? (code === "HS" ? "Take once at bedtime" : `Take ${perDay} time${perDay > 1 ? "s" : ""} a day`)
    : "How often to take it could not be read";
  return { perDay, unit, text: how + food };
}
const quantityOf = (l) => {
  const { perDay, unit } = plain(l);
  return l.quantity || (unit && perDay && l.days ? Math.ceil(perDay * l.days) : null);
};

export default function Prescription({ lines }) {
  const [rows, setRows] = useState(lines);
  const [result, setResult] = useState();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);
  const calculate = (current) => {
    const wanted = current.map((l, i) => ({ i, key: l.key, quantity: quantityOf(l) })).filter((x) => x.key && x.quantity);
    setResult(undefined);
    setError("");
    const run = ++latest.current;
    setBusy(false);
    if (!wanted.length) return;
    setBusy(true);
    api("/prescriptions/estimate", { lines: wanted.map(({ key, quantity }) => ({ key, quantity })) })
      .then((r) => run === latest.current && setResult(Object.fromEntries(wanted.map((x, n) => [x.i, r.lines[n]]))))
      .catch((e) => run === latest.current && setError(e.message))
      .finally(() => run === latest.current && setBusy(false));
  };
  useState(() => calculate(lines));
  const costs = Object.values(result || {});
  const sum = (k) => costs.reduce((n, c) => n + (c[k] ?? 0), 0);
  const count = (k) => costs.filter((c) => c[k] != null).length;
  if (!rows.length) return <p role="status">No medicines could be read. Try a clearer, well-lit photo.</p>;
  return (
    <div className="stack">
      {rows.map((l, i) => {
        const p = plain(l), q = quantityOf(l), c = result?.[i];
        return (
          <article key={i}>
            <b>{l.name}</b>
            {c?.purpose && <p>{c.purpose} (general use of this ingredient)</p>}
            <p>{p.text}{l.days ? ` for ${l.days} days` : ""}{q ? ` (${q} ${p.unit || "unit"}${q > 1 ? "s" : ""} total)` : ""}.</p>
            {l.unclear && <p>This line was hard to read. Check it with your pharmacist.</p>}
            {!lines[i].days && !lines[i].quantity && p.perDay > 0 && (
              <label>Edit days
                <input type="number" min="1" max="365" value={l.days || ""} onChange={(e) => {
                  const next = rows.map((r, n) => (n === i ? { ...r, days: Math.min(365, Math.floor(+e.target.value)) || null } : r));
                  setRows(next); calculate(next);
                }} />
              </label>
            )}
            {c ? (
              <p>
                Matched: {c.name}. Branded: {money(c.branded)}{c.brandedOld ? " (old listed price)" : ""} · Jan Aushadhi: {money(c.generic)}
                {c.packs ? ` · ${c.packs} pack(s)` : ""}
              </p>
            ) : !l.key && (
              <p>Not priced: no confident match. <Link className="link" to={"/check-price?q=" + encodeURIComponent(l.name)}>Search this medicine</Link></p>
            )}
          </article>
        );
      })}
      {error && <p role="alert">{error}</p>}
      {busy ? <DynamicLoader mode="prescription" /> : (
      <article>
        <h2>Total Estimated Cost</h2>
        <p>Jan Aushadhi: <b>{count("generic") ? money(sum("generic")) : "Not available"}</b> ({count("generic")} of {rows.length} medicines)</p>
        <p>Branded: <b>{count("branded") ? money(sum("branded")) : "Not available"}</b> ({count("branded")} of {rows.length} medicines{costs.some((c) => c.brandedOld) ? ", includes old prices" : ""})</p>
      </article>
      )}
      <small>Explanations and cost estimates are for information only. Follow your doctor’s instructions and ask a pharmacist before changing any medicine.</small>
    </div>
  );
}
