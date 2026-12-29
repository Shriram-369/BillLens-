import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Trash2 } from "lucide-react";
import { api, useApp, money, form } from "./api";

const TYPES = ["bill", "pharmacy", "estimate", "prescription", "discharge", "diagnostic", "other"];
const CATEGORIES = ["Medicine", "Diagnostic", "Procedure", "Consumable", "Medical device", "Room", "Consultation", "Nursing", "Surgery", "Implant", "Administration", "Other"];
const BENCHMARK = [
  ["scheme", "Scheme", ["CGHS"]],
  ["tier", "City tier", ["tier1_x_city", "tier2_y_city", "tier3_z_city"]],
  ["classification", "Hospital classification", ["rate_non_nabh", "rate_nabh", "rate_super_speciality"]],
  ["ward", "Ward", ["Semi-private"]],
];
const COLUMNS = [["name", "Item Name"], ["quantity", "Qty"], ["rate", "Rate (₹)"], ["total", "Total (₹)"], ["unit", "Unit"], ["category", "Category"]];
const NUMERIC = ["quantity", "rate", "total"];
const mismatch = (r) => NUMERIC.every((k) => r[k] != null) && Math.abs(r.quantity * r.rate - r.total) > 0.01;

export default function Review({ a, url }) {
  const [items, set] = useState(() => a.items.map((r, i) => ({ ...r, rowKey: r.id || "row" + i }))),
    [amounts, setAmounts] = useState({ total: a.header.total ?? "", tax: a.header.tax ?? "", discount: a.header.discount ?? "" }),
    [busy, setBusy] = useState(false),
    { notify } = useApp(),
    nav = useNavigate();
  const patch = (i, update) => set(items.map((r, j) => (i === j ? { ...r, ...update } : r)));
  const subtotal = items.reduce((n, r) => n + (r.total || 0), 0);
  const entered = amounts.total === "" ? null : +amounts.total;
  const matches = entered != null && [subtotal, subtotal - +amounts.discount + +amounts.tax].some((v) => Math.abs(v - entered) <= 1);
  async function save(e) {
    e.preventDefault();
    const header = form(e);
    for (const k of ["tax", "discount", "total"]) header[k] = header[k] === "" ? null : +header[k];
    setBusy(true);
    try {
      await api(url + "/extracted-data", { items: items.map(({ rowKey, ...r }) => r), revision: a.revision, header: { ...header, exTax: !!header.exTax } }, "put");
      nav("../results", { relative: "path" });
    } catch (e) {
      notify(e.message);
      setBusy(false);
    }
  }
  const saveButton = <button className="btn" form="review-form" disabled={busy}>{busy ? "Saving…" : "Save & recalculate"}</button>;
  const field = (name, label, props = {}) => (
    <label key={name}>
      {label}
      <input name={name} {...(name in amounts
        ? { type: "number", step: "any", value: amounts[name], onChange: (e) => setAmounts({ ...amounts, [name]: e.target.value }) }
        : { defaultValue: a.header[name] ?? "" })} {...props} />
    </label>
  );
  return (
    <div className="stack">
      <Link className="link" to="../results" relative="path">← Back to Audit results</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2>Correct bill details</h2>
          <p>Saving recalculates all findings and resets the old clarification letter and conversation.</p>
        </div>
        {saveButton}
      </div>
      <details className="rv-card">
        <summary>Document types</summary>
        <p>Changing a type rereads the original files straight away. Unsaved edits on this page are lost.</p>
        {a.documents.map((d) => (
          <label key={d.id}>
            {d.filename}
            <select value={d.type} onChange={async (e) => {
              try {
                await api(url + "/documents/" + d.id, { type: e.target.value, primary: true }, "patch");
                nav("../processing", { relative: "path" });
              } catch (e) { notify(e.message); }
            }}>
              {TYPES.map((v) => <option key={v} value={v}>{v[0].toUpperCase() + v.slice(1)}</option>)}
            </select>
          </label>
        ))}
      </details>
      <form id="review-form" className="stack" onSubmit={save}>
        <article>
          <h3>Bill Summary</h3>
          <div className="grid sm:grid-cols-3 gap-4">
            {field("hospital", "Hospital Name")}
            {field("patient", "Patient Name")}
            {field("number", "Bill Number")}
            {field("date", "Bill Date", { placeholder: "YYYY-MM-DD" })}
            {field("total", "Total Amount (₹)")}
            {field("tax", "Tax (₹)")}
            {field("discount", "Discount (₹)")}
            {field("scope", "Import Scope (optional)")}
          </div>
        </article>
        <details className="rv-card">
          <summary>Optional benchmark eligibility</summary>
          <p>Set these only if you know them. They decide which government reference rates can be compared with your bill.</p>
          <div className="grid sm:grid-cols-2 gap-4">
            {BENCHMARK.map(([k, label, options]) => (
              <label key={k}>
                {label}
                <select name={k} defaultValue={a.header[k]}>
                  <option value="">Unknown</option>
                  {options.map((x) => <option key={x}>{x}</option>)}
                </select>
              </label>
            ))}
          </div>
          <label className="rv-check"><input name="exTax" type="checkbox" defaultChecked={a.header.exTax} /> Medicine rates exclude tax</label>
        </details>
        <article>
          <h3>Line Items</h3>
          <div className="rv-row rv-head" aria-hidden="true">
            {[...COLUMNS.map((c) => c[1]), "Verified", "Actions"].map((h, i) => <span key={h} className={i > 0 && i < 4 ? "rv-num" : ""}>{h}</span>)}
          </div>
          {items.map((r, i) => (
            <div key={r.rowKey} className={"rv-row" + (mismatch(r) ? " rv-warn" : "")}>
              {COLUMNS.map(([k, label]) => (
                <label key={k}>
                  <span>{label}</span>
                  {k === "category" ? (
                    <select value={r.category} onChange={(e) => patch(i, { category: e.target.value })}>
                      {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                    </select>
                  ) : NUMERIC.includes(k) ? (
                    <input className="rv-num" type="number" step="any" value={r[k] ?? ""} onChange={(e) => patch(i, { [k]: e.target.value === "" ? null : +e.target.value })} />
                  ) : (
                    <input value={r[k] ?? ""} title={r[k] ?? ""} placeholder={k === "unit" ? "tablet, pair…" : ""} onChange={(e) => patch(i, { [k]: e.target.value })} />
                  )}
                </label>
              ))}
              <label className="rv-check">
                <span>Verified</span>
                <input type="checkbox" checked={!!r.confirmed} onChange={(e) => patch(i, { confirmed: e.target.checked })} />
              </label>
              <button type="button" className="rv-trash" aria-label={"Remove " + (r.name || "line " + (i + 1))} onClick={() => set(items.filter((_, j) => i !== j))}>
                <Trash2 size={18} aria-hidden="true" />
              </button>
              {mismatch(r) && <small>Qty × Rate is {money(r.quantity * r.rate)}, not {money(r.total)}.</small>}
            </div>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-3 mt-3">
            <button type="button" className="secondary" onClick={() => set([...items, { rowKey: "new" + Date.now(), category: "Other", name: "", quantity: null, rate: null, total: null }])}>+ Add line</button>
            <p role="status" className={"rv-pill" + (matches ? " rv-ok" : "")}>
              Calculated Subtotal <b>{money(subtotal)}</b> vs Entered Bill Total <b>{entered == null ? "not entered" : money(entered)}</b>
              {entered != null && (matches ? " · Matches" : " · Differs")}
            </p>
          </div>
        </article>
        <div className="rv-bar">{saveButton}</div>
      </form>
    </div>
  );
}
