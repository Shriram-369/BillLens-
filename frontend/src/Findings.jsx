import { useState, useRef, useEffect } from "react";
import { X } from "lucide-react";
import { Link } from "react-router-dom";
import { base, money, useApp } from "./api";
import { levels } from "./Charts";
import ProductInfo, { Candidates, Research } from "./ProductInfo";
function Drawer({ a, row: f, close }) {
  const ref = useRef(null),
    i = a.items.find((x) => x.id === f.itemId);
  const { health } = useApp();
  useEffect(() => {
    ref.current.showModal();
  }, []);
  const url =
    i?.document &&
    !a.documents.some((d) => d.id === i.document && d.expired) &&
    base + "/audits/" + a.sessionId + "/documents/" + i.document + "/file";
  const product =
    i &&
    (i.product ||
      ["Medicine", "Consumable", "Implant", "Medical device"].includes(
        i.category,
      ));
  const safe =
    i &&
    (!i.uncertain || i.confirmed) &&
    ![a.header.patient, a.header.hospital, a.header.number].some(
      (x) => x && i.name.toLowerCase().includes(x.toLowerCase()),
    );
  const purpose = /mri/i.test(f.name)
    ? "MRI uses a magnetic field and radio waves to produce detailed images. Ask for the radiology report."
    : /cbc|blood count/i.test(f.name)
      ? "A complete blood count measures several types of blood cells. The lab report lists the individual results."
      : null;
  return (
    <dialog
      ref={ref}
      onClose={close}
      aria-label={f.name}
      onClick={(e) => {
        if (e.clientX < ref.current.getBoundingClientRect().left)
          ref.current.close();
      }}
    >
      <div className="stack">
        <div className="row">
          <div className="actions">
            {f.risk && <span className={"badge " + f.risk}>{f.risk}</span>}
            <small>
              {f.type}{" "}
              {f.confidence != null
                ? " · " + Math.round(f.confidence * 100) + "% confidence"
                : ""}
            </small>
          </div>
          <button
            aria-label="Close details"
            className="icon"
            onClick={() => ref.current.close()}
          >
            <X />
          </button>
        </div>
        <h2>{f.name}</h2>
        <div>
          <h3>What this means</h3>
          <p>{f.why}</p>
          {purpose && <p>{purpose}</p>}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {["Billed", "Reference", "Difference"].map((k, j) => (
            <div key={k}>
              <small>{k}</small>
              <strong>{money([f.paid, f.ref, f.diff][j])}</strong>
            </div>
          ))}
        </div>
        <div>
          <h3>Evidence & source</h3>
          {i && (
            <>
              <p>
                {i.category} · {i.quantity ?? "?"} × {money(i.rate)} ·{" "}
                {i.method}
              </p>
              <p className="break-words">{i.source}</p>
              {url && (
                <a
                  className="link"
                  href={url + "#page=" + i.page}
                  target="_blank"
                  rel="noreferrer"
                >
                  View original · page {i.page} ↗
                </a>
              )}
              {i.document && !url && (
                <small>The original file has expired.</small>
              )}
              {i.box &&
                url &&
                !a.documents
                  .find((d) => d.id === i.document)
                  ?.filename.toLowerCase()
                  .endsWith(".pdf") && <Evidence url={url} box={i.box} />}
            </>
          )}
          <p>
            {f.source} {f.date}
          </p>
          {f.type === "Supporting record missing" &&
            a.documents
              .filter((x) =>
                ["diagnostic", "prescription", "discharge"].includes(x.type),
              )
              .map((x) => <small key={x.id}>Checked {x.filename}</small>)}
        </div>
        <div className="notice">
          <div>
            <h3>Ask the hospital</h3>
            <p>{f.question}</p>
          </div>
        </div>
        {!product && purpose && (
          <Research
            name={/mri/i.test(f.name) ? "MRI scan" : "Complete blood count"}
          />
        )}
        {!product &&
          !purpose &&
          safe &&
          a.consent &&
          ["Diagnostic", "Surgery", "Procedure"].includes(i.category) && (
            <Research name={i.name} />
          )}
        {product && !i.product && safe && <Candidates name={i.name} />}
        {product &&
          (i.product || (safe && a.consent) ? (
            <ProductInfo
              name={i.name}
              id={i.product}
              unit={i.unit}
              quantity={safe && i.unit ? i.quantity : null}
              paid={i.total}
            />
          ) : (
            <p>
              Only local matches are shown for unconfirmed readings or when
              document AI is off.
            </p>
          ))}
        <details>
          <summary>How this was checked</summary>
          <p>
            {f.type} · {f.source || "Uploaded billing records and rule checks"}.
            Confidence is an estimate of the check, separate from priority.
            Uploaded evidence cannot establish medical necessity or prove a
            service was omitted.
          </p>
        </details>
        <Link className="link" to={"/audit/" + a.sessionId + "/review"}>
          Correct extracted information
        </Link>
      </div>
    </dialog>
  );
}
function Evidence({ box, url }) {
  const [size, set] = useState();
  return (
    <div className="relative mt-3">
      <img
        alt="Processed bill"
        src={url + "?processed=1"}
        onLoad={(e) => set([e.target.naturalWidth, e.target.naturalHeight])}
      />
      {size && (
        <span
          className="absolute border-2 border-amber-500 bg-amber-300/25"
          style={{
            left: (100 * box.x0) / size[0] + "%",
            top: (100 * box.y0) / size[1] + "%",
            width: (100 * (box.x1 - box.x0)) / size[0] + "%",
            height: (100 * (box.y1 - box.y0)) / size[1] + "%",
          }}
        />
      )}
    </div>
  );
}
export default function Findings({ a }) {
  const [filter, set] = useState(
      a.findings.length ? "All findings" : "All bill items",
    ),
    [cat, category] = useState(""),
    [sort, order] = useState(""),
    [q, search] = useState(""),
    [selected, open] = useState();
  const lines = a.items.map((i) => ({
    id: i.id,
    itemId: i.id,
    name: i.name,
    category: i.category,
    type: i.reference ? "Unit comparison" : "Unchecked price",
    why: i.reference
      ? "The billed unit rate is compared with the dated reference."
      : "No compatible benchmark was applied. Check the billed unit, product variant and date.",
    paid: i.reference ? i.rate : i.total,
    ref: i.reference?.price,
    diff: i.reference ? i.rate - i.reference.price : null,
    source: i.reference?.source,
    date: i.reference?.date,
    question: "Can you confirm the quantity, pack size and applicable rate?",
  }));
  const list = (
    filter === "All bill items"
      ? lines
      : filter === "Unchecked"
        ? lines.filter((i) => !i.ref)
        : a.findings.filter(
            (f) => filter === "All findings" || filter === f.risk,
          )
  )
    .filter(
      (f) =>
        (!cat || cat === f.category) &&
        f.name.toLowerCase().includes(q.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "risk"
        ? levels.indexOf(a.risk) - levels.indexOf(b.risk)
        : sort
          ? (b[sort] ?? -Infinity) - (a[sort] ?? -Infinity)
          : 0,
    );
  return (
    <div className="stack">
      <div className="row">
        <h2>Detailed audit findings</h2>
        <div className="actions">
          {["All findings", ...levels, "All bill items", "Unchecked"].map(
            (v) => (
              <button
                className={"chip capitalize " + (filter === v ? "active" : "")}
                key={v}
                onClick={() => set(v)}
              >
                {v}
                {levels.includes(v) && " risk"}
              </button>
            ),
          )}
        </div>
      </div>
      <div className="grid sm:grid-cols-3 gap-2">
        <input
          placeholder="Search charges"
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Category"
          onChange={(e) => category(e.target.value)}
        >
          <option value="">All categories</option>
          {Object.keys(a.summary.categories).map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select aria-label="Sort by" onChange={(e) => order(e.target.value)}>
          <option value="">Bill order</option>
          <option value="risk">Highest risk</option>
          <option value="paid">Largest charge</option>
          <option value="diff">Largest difference</option>
        </select>
      </div>
      <div className="scroll rounded-xl border border-slate-200">
        <table style={{ background: "var(--paper)" }}>
          <thead>
            <tr>
              {[
                "Item & classification",
                "Category",
                "Hospital charge",
                "Reference",
                "Difference",
                "Risk",
                "Confidence",
                "Summary",
              ].map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map((f) => (
              <tr
                key={f.id}
                className="selectable"
                tabIndex={0}
                onClick={() => open(f)}
                onKeyDown={(e) => {
                  if (["Enter", " "].includes(e.key)) {
                    e.preventDefault();
                    open(f);
                  }
                }}
              >
                <td className="min-w-44">
                  <b>{f.name}</b>
                  <small>{f.type}</small>
                </td>
                <td>{f.category}</td>
                <td>{money(f.paid)}</td>
                <td>{money(f.ref)}</td>
                <td>
                  {money(f.diff)}
                  {f.percent != null && <small>{f.percent}%</small>}
                </td>
                <td>
                  {f.risk ? (
                    <span className={"badge " + f.risk}>{f.risk}</span>
                  ) : (
                    "—"
                  )}
                </td>
                <td>
                  {f.confidence ? Math.round(f.confidence * 100) + "%" : "—"}
                </td>
                <td className="max-w-56 truncate">{f.why}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && (
          <p className="p-5">
            No matching rows. Choose All bill items to inspect the complete
            bill.
          </p>
        )}
      </div>
      {selected && <Drawer row={selected} a={a} close={() => open(null)} />}
    </div>
  );
}
