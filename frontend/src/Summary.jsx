import { CheckCircle2 } from "lucide-react";
import { inr, potential } from "./evidence";

export default function Summary({ a }) {
  const over = potential(a);
  const flagged = new Set(a.findings.map((f) => f.itemId));
  const clean = a.items.filter((i) => !flagged.has(i.id));
  const compared = clean.filter((i) => i.reference).length;
  const cards = [
    ["Total Billed", inr(a.header.total), `${a.items.length} items on the bill`, ""],
    [
      "Potential Overcharge",
      inr(over),
      over > 0 ? "Unconfirmed · repeated lines counted once" : "None found by these checks",
      over > 0 ? "kpi-warn" : "kpi-ok",
    ],
    ["Verified Items", clean.length, `No flag raised · ${compared} had a reference price`, ""],
    ["Needs Review", a.findings.length, (a.findings.length === 1 ? "flagged row" : "flagged rows") + " · one per charge", ""],
  ];
  return (
    <section aria-label="Bill summary" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {cards.map(([label, value, note, tone]) => (
        <article className={"kpi " + tone} key={label}>
          <small>{label}</small>
          <strong className="tabular-nums flex items-center gap-2">
            {value}
            {label === "Verified Items" && clean.length > 0 && (
              <CheckCircle2 className="accent" aria-hidden="true" />
            )}
          </strong>
          <small>{note}</small>
        </article>
      ))}
    </section>
  );
}

export function ResultsSkeleton() {
  return (
    <div className="stack" role="status" aria-label="Loading audit results">
      <div className="skeleton h-16" />
      <div className="skeleton h-10 w-2/3" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div className="skeleton h-28" key={i} />
        ))}
      </div>
      {[0, 1, 2].map((i) => (
        <div className="skeleton h-20" key={i} />
      ))}
      <span className="sr-only">Loading audit results…</span>
    </div>
  );
}
