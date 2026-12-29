import { useState } from "react";
import { ChevronRight, ShieldCheck } from "lucide-react";
import { levels } from "./Charts";
import EvidenceDrawer, { RiskPill } from "./EvidenceDrawer";
import { FILTERS, impact, inr, summaryLine } from "./evidence";

function Row({ f, item, open }) {
  const flagged = !!f.risk;
  const amount = flagged ? impact(f, item) : null;
  const summary = flagged ? summaryLine(f, item) : f.why;
  const shown = amount ? (amount > 0 ? "+" : "") + inr(amount) : null;
  return (
    <li>
      <button
        type="button"
        className="finding"
        onClick={() => open(f)}
        aria-haspopup="dialog"
        aria-label={[
          f.name,
          f.category,
          f.risk && f.risk + " risk",
          summary,
          shown && "difference " + shown,
          "Open evidence",
        ]
          .filter(Boolean)
          .join(", ")}
      >
        <span className="finding-main">
          <span className="flex flex-wrap items-center gap-2">
            <b>{f.name}</b>
            <span className="badge">{f.category}</span>
            <RiskPill risk={f.risk} />
          </span>
          <span className="finding-note">{summary}</span>
        </span>
        <span className="finding-money tabular-nums">
          {shown ? (
            <span className={"amount " + (amount > 0 ? "amount-over" : "")}>{shown}</span>
          ) : (
            !flagged && <span>{inr(item?.total)}</span>
          )}
        </span>
        <ChevronRight className="chevron" aria-hidden="true" />
      </button>
    </li>
  );
}

export default function Findings({ a }) {
  const [filter, setFilter] = useState("all"),
    [every, showEvery] = useState(false),
    [cat, setCat] = useState(""),
    [sort, setSort] = useState(""),
    [q, setQ] = useState(""),
    [selected, open] = useState(null);
  const byId = new Map(a.items.map((i) => [i.id, i]));
  const lines = a.items.map((i) => ({
    id: i.id,
    itemId: i.id,
    name: i.name,
    category: i.category,
    type: i.reference ? "Unit comparison" : "Unchecked price",
    why: i.reference
      ? "The billed unit rate is compared with a dated reference"
      : "No compatible reference price was applied",
    question: "Can you confirm the quantity, pack size and applicable rate?",
  }));
  const value = (f) =>
    sort === "amount"
      ? (byId.get(f.itemId)?.total ?? f.paid ?? 0)
      : (impact(f, byId.get(f.itemId)) ?? -Infinity);
  const narrow = (rows) =>
    rows
      .filter(
        (f) =>
          (!cat || f.category === cat) &&
          f.name.toLowerCase().includes(q.trim().toLowerCase()),
      )
      .sort((x, y) =>
        sort === "risk"
          ? levels.indexOf(x.risk) - levels.indexOf(y.risk)
          : sort
            ? value(y) - value(x)
            : 0,
      );
  const list = narrow(a.findings.filter(FILTERS.find(([id]) => id === filter)[2]));
  const categories = [...new Set([...a.items, ...a.findings].map((x) => x.category))];
  const unpriced = a.items.filter((i) => !i.reference).length;
  return (
    <section className="stack" aria-labelledby="findings-title">
      <h2 id="findings-title">Flagged findings</h2>
      {a.findings.length > 0 && (
        <div className="actions" role="group" aria-label="Filter findings">
          {FILTERS.map(([id, label, match]) => (
            <button
              type="button"
              key={id}
              className={"pill " + (filter === id ? "active" : "")}
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
            >
              {label} <span className="tabular-nums">{a.findings.filter(match).length}</span>
            </button>
          ))}
        </div>
      )}
      <div className="grid sm:grid-cols-3 gap-2">
        <input
          aria-label="Search charges"
          placeholder="Search charges"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">All categories</option>
          {categories.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="">Bill order</option>
          <option value="risk">Highest risk</option>
          <option value="amount">Largest charge</option>
          <option value="diff">Largest difference</option>
        </select>
      </div>
      {!a.findings.length ? (
        <div className="empty">
          <ShieldCheck aria-hidden="true" />
          <h3>No discrepancies found in this bill</h3>
          <p>
            The completed checks raised nothing.
            {unpriced > 0 &&
              ` ${unpriced} of ${a.items.length} lines had no reference price, so their rates were not compared.`}
          </p>
        </div>
      ) : list.length ? (
        <ul className="finding-list">
          {list.map((f) => (
            <Row key={f.id} f={f} item={byId.get(f.itemId)} open={open} />
          ))}
        </ul>
      ) : (
        <p role="status">No findings match this filter.</p>
      )}
      <div>
        <button
          type="button"
          className="secondary"
          aria-expanded={every}
          onClick={() => showEvery(!every)}
        >
          {every ? "Hide all bill items" : `All bill items (${a.items.length})`}
        </button>
      </div>
      {every && (
        <ul className="finding-list" aria-label="All bill items">
          {narrow(lines).map((f) => (
            <Row key={f.id} f={f} item={byId.get(f.itemId)} open={open} />
          ))}
        </ul>
      )}
      {selected && <EvidenceDrawer a={a} row={selected} close={() => open(null)} />}
    </section>
  );
}
