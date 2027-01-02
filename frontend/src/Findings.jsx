import { text } from "./i18n/text";
import { Fragment, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown, ShieldCheck } from "lucide-react";
import { levels } from "./Charts";
import EvidenceDrawer, { RiskPill } from "./EvidenceDrawer";
import { FILTERS, calculation, inr, scheme, summaryLine } from "./evidence";

const COLUMNS = [
  ["name", "Item / Charge"],
  ["category", "Category"],
  ["amount", "Billed Amount"],
  ["risk", "Risk / Status"],
  ["reason", "Finding / Reason"],
  ["over", "Potential Overcharge"],
];
const rank = (r) => (r.finding ? levels.indexOf(r.finding.risk) : levels.length);

// One table row per bill line, plus one for the bill total when it is flagged.
function toRows(a) {
  const byId = new Map(a.items.map((i) => [i.id, i]));
  const notes = a.summary.notes || [];
  const make = (item, finding) => {
    const reasons = finding?.reasons || [];
    return {
      id: item?.id || finding.id,
      item,
      finding,
      name: item?.name || finding.name,
      category: item?.category || finding.category,
      amount: item ? item.total : a.header.total,
      over: finding?.overcharge || 0,
      reason: finding
        ? summaryLine(reasons[0] || finding, item) + (reasons.length > 1 ? ` · +${reasons.length - 1} more` : "")
        : item.reference
          ? "Rate is within the matched reference"
          : "No discrepancy; rate not compared (no matching reference)",
      note: notes.filter((n) => n.itemId === item?.id && item).map((n) => n.text).join(" "),
    };
  };
  const flagged = a.findings.map((f) => make(byId.get(f.itemId), f));
  const lines = a.items.map((i) => make(i, a.findings.find((f) => f.itemId === i.id)));
  return { flagged, all: [...lines, ...flagged.filter((r) => !r.item)] };
}

function Details({ r, a, open }) {
  const nav = useNavigate(),
    { item, finding } = r,
    reasons = finding?.reasons || (finding ? [finding] : []),
    ref = item?.reference;
  const sums = finding ? [...new Set(reasons.flatMap((x) => calculation(x, item, a)))] : [];
  return (
    <div className="row-details">
      {reasons.map((x) => (
        <div key={x.type}>
          <b>{x.type}</b>
          <p>{x.why}</p>
        </div>
      ))}
      {!finding && <p>{r.reason}.</p>}
      {sums.length > 0 && (
        <div className="math tabular-nums">
          {sums.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}
      {item && (
        <p>
          {item.quantity ?? "?"} × {inr(item.rate)} = {inr(item.total)}
          {ref && ` · Reference ${inr(ref.price)} (${scheme(ref.source)}${ref.date ? ", " + ref.date : ""})`}
          {item.source && <span className="block break-words">{`Bill line: ${text(item.source)}`}</span>}
        </p>
      )}
      {r.note && <p>{`Data quality: ${text(r.note)}`}</p>}
      <div className="actions">
        <button type="button" className="secondary" onClick={() => open(finding || plainRow(item))}>
          Full evidence
        </button>
        {finding && (
          <button type="button" className="btn" onClick={() => nav("/audit/" + a.sessionId + "/letter", { state: { finding: finding.id } })}>
            Include in letter
          </button>
        )}
      </div>
    </div>
  );
}
// The drawer also opens for lines that have no finding.
const plainRow = (i) => ({
  id: i.id,
  itemId: i.id,
  name: i.name,
  category: i.category,
  type: i.reference ? "Unit comparison" : "Unchecked price",
  why: i.reference ? "The billed unit rate is compared with a dated reference" : "No compatible reference price was applied",
  question: "Can you confirm the quantity, pack size and applicable rate?",
});

export default function Findings({ a }) {
  const [filter, setFilter] = useState("items"),
    [cat, setCat] = useState(""),
    [sort, setSort] = useState({ key: "", dir: 1 }),
    [q, setQ] = useState(""),
    [expanded, expand] = useState(null),
    [selected, open] = useState(null);
  const { flagged, all } = toRows(a);
  const match = (id) => (id === "items" ? () => true : FILTERS.find(([x]) => x === id)[2]);
  const count = (id) => (id === "items" ? all.length : flagged.filter((r) => match(id)(r.finding)).length);
  const value = (r) => (sort.key === "risk" ? rank(r) : sort.key === "amount" ? (r.amount ?? 0) : r[sort.key]);
  const rows = (filter === "items" ? all : flagged.filter((r) => match(filter)(r.finding))).filter(
    (r) => (!cat || r.category === cat) && r.name.toLowerCase().includes(q.trim().toLowerCase()),
  );
  // Unless a column is chosen, flagged rows come first, highest priority on top.
  if (!sort.key) rows.sort((x, y) => rank(x) - rank(y));
  else
    rows.sort((x, y) => {
      const [a1, b1] = [value(x), value(y)];
      return sort.dir * (typeof a1 === "number" ? a1 - b1 : String(a1).localeCompare(String(b1)));
    });
  const by = (key) => setSort({ key, dir: sort.key === key ? -sort.dir : ["amount", "over"].includes(key) ? -1 : 1 });
  const unpriced = a.items.filter((i) => !i.reference).length;
  return (
    <section className="table-card" aria-labelledby="findings-title">
      <div className="table-tools">
        <h2 id="findings-title">Bill lines</h2>
        <div className="actions" role="group" aria-label="Filter rows">
          {[...FILTERS.map(([id, label]) => [id, id === "all" ? "All flagged" : label]), ["items", "All Items"]].map(([id, label]) => (
            <button type="button" key={id} className={"pill " + (filter === id ? "active" : "")} aria-pressed={filter === id} onClick={() => setFilter(id)}>
              {label} <span className="tabular-nums">{count(id)}</span>
            </button>
          ))}
        </div>
        <div className="grid sm:grid-cols-2 gap-2">
          <input aria-label="Search charges" placeholder="Search charges" value={q} onChange={(e) => setQ(e.target.value)} />
          <select aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">All categories</option>
            {[...new Set(all.map((r) => r.category))].map((x) => (
              <option key={x} value={x}>{x}</option>
            ))}
          </select>
        </div>
      </div>
      {!a.findings.length && filter === "items" && (
        <p role="status" className="p-4">{`No discrepancies found in this bill.${text(unpriced > 0 && ` ${unpriced} of ${a.items.length} lines had no reference price, so their rates were not compared.`)}`}
        </p>
      )}
      {!a.findings.length && filter === "all" ? (
        <div className="empty">
          <ShieldCheck aria-hidden="true" />
          <h3>No discrepancies found in this bill</h3>
          <p>{`The completed checks raised nothing.${text(unpriced > 0 && ` ${unpriced} of ${a.items.length} lines had no reference price, so their rates were not compared.`)}`}
          </p>
        </div>
      ) : rows.length ? (
        <table className="audit-table">
          <thead>
            <tr>
              {COLUMNS.map(([key, label]) => (
                <th key={key} aria-sort={sort.key === key ? (sort.dir > 0 ? "ascending" : "descending") : "none"}>
                  <button type="button" onClick={() => by(key)}>
                    {label}
                    <span aria-hidden="true">{sort.key === key ? (sort.dir > 0 ? " ↑" : " ↓") : " ↕"}</span>
                  </button>
                </th>
              ))}
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <Fragment key={r.id}>
                <tr className="selectable" onClick={() => expand(expanded === r.id ? null : r.id)}>
                  <td data-label="Item">
                    <b>{r.name}</b>
                  </td>
                  <td data-label="Category">{r.category}</td>
                  <td data-label="Billed" className="num">{inr(r.amount)}</td>
                  <td data-label="Status">
                    {r.finding ? <RiskPill risk={r.finding.risk} /> : <span className="badge low">No issue</span>}
                    {r.note && (
                      <span className="badge quality" title={r.note}>
                        Check reading
                      </span>
                    )}
                  </td>
                  <td data-label="Finding">{r.reason}</td>
                  <td data-label="Overcharge" className="num">{r.over > 0 ? <span className="amount amount-over">{inr(r.over)}</span> : "—"}</td>
                  <td className="act">
                    <button
                      type="button"
                      className="icon"
                      aria-expanded={expanded === r.id}
                      aria-label={(expanded === r.id ? "Hide" : "Show") + " details for " + r.name}
                      onClick={(e) => {
                        e.stopPropagation();
                        expand(expanded === r.id ? null : r.id);
                      }}
                    >
                      <ChevronDown aria-hidden="true" className={expanded === r.id ? "rotate-180" : ""} />
                    </button>
                  </td>
                </tr>
                {expanded === r.id && (
                  <tr className="detail-row">
                    <td colSpan={COLUMNS.length + 1}>
                      <Details r={r} a={a} open={open} />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      ) : (
        <p role="status" className="p-4">No rows match this filter.</p>
      )}
      {selected && <EvidenceDrawer a={a} row={selected} close={() => open(null)} />}
    </section>
  );
}
