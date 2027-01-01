import { useEffect, useRef, useState } from "react";
import { X, Mail } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { base, useApp, useLoad } from "./api";
import ProductInfo, { Candidates, Research } from "./ProductInfo";
import { WHY_IT_MATTERS, calculation, inr, scheme } from "./evidence";

export function RiskPill({ risk }) {
  return risk ? <span className={"badge " + risk}>{risk}</span> : null;
}

function Facts({ rows }) {
  return (
    <dl className="facts">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd className="tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Highlight({ box, url }) {
  const [size, set] = useState();
  return (
    <div className="relative mt-3">
      <img
        alt="Processed bill with this line highlighted"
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

export default function EvidenceDrawer({ a, row: f, close }) {
  const ref = useRef(null),
    nav = useNavigate(),
    { health } = useApp();
  const i = a.items.find((x) => x.id === f.itemId);
  const flagged = !!f.risk;
  useEffect(() => {
    const opener = document.activeElement;
    if (!ref.current.open) ref.current.showModal();
    return () => opener?.focus?.();
  }, []);
  const file = i?.document && a.documents.find((d) => d.id === i.document);
  const url =
    file && !file.expired
      ? base + "/audits/" + a.sessionId + "/documents/" + i.document + "/file"
      : null;
  const rate = i?.reference;
  // The catalogue entry supplies the pack size when the rate came from a product.
  const { data: listed } = useLoad(
    rate && i.product ? "/products/" + i.product : null,
  );
  const product =
    i &&
    (i.product || ["Medicine", "Consumable", "Implant", "Medical device"].includes(i.category));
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
  const titleId = "drawer-title";
  return (
    <dialog
      ref={ref}
      className="drawer"
      onClose={close}
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === ref.current && e.clientX < ref.current.getBoundingClientRect().left)
          ref.current.close();
      }}
    >
      <header className="drawer-head">
        <div className="min-w-0">
          <h2 id={titleId}>{f.name}</h2>
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <RiskPill risk={f.risk} />
            <span className="badge">{f.category}</span>
            <small>
              {(f.types || [f.type]).join(", ")}
              {f.confidence != null && " · " + Math.round(f.confidence * 100) + "% confidence"}
            </small>
          </div>
        </div>
        <button type="button" aria-label="Close details" className="icon" onClick={() => ref.current.close()}>
          <X aria-hidden="true" />
        </button>
      </header>
      <div className="drawer-body stack">
        <section className="callout">
          <h3>In plain English</h3>
          {(f.reasons || [f]).map((r) => (
            <div key={r.type}>
              <p>{r.why}{!flagged && "."}</p>
              {WHY_IT_MATTERS[r.type] && <p>{WHY_IT_MATTERS[r.type]}</p>}
            </div>
          ))}
          {purpose && <p>{purpose}</p>}
        </section>
        <div className="grid sm:grid-cols-2 gap-3">
          <section className="compare" aria-label="Your bill">
            <h3>Your Bill</h3>
            {i ? (
              <Facts
                rows={[
                  ["Billed qty", i.quantity ?? "Unreadable"],
                  ["Rate", inr(i.rate)],
                  ["Total", inr(i.total)],
                  ["Date", i.date || (a.header.date ? a.header.date + " (bill date)" : "Not printed")],
                  ["Source", file ? file.filename + " · page " + i.page : i.method || "Not available"],
                ]}
              />
            ) : (
              <Facts
                rows={[
                  ["Printed total", inr(a.header.total)],
                  ["Line amounts", inr(a.summary.subtotal)],
                  ["Date", a.header.date || "Not printed"],
                ]}
              />
            )}
          </section>
          <section className="compare" aria-label="Reference benchmark">
            <h3>Reference Benchmark</h3>
            {rate ? (
              <Facts
                rows={[
                  ["Scheme", scheme(rate.source)],
                  ["Benchmark rate", inr(rate.price)],
                  [
                    "Unit",
                    "per " + (i.unit || "billed unit") + (listed?.pack ? " · listed pack " + listed.pack : ""),
                  ],
                  ["Effective date", rate.date || "Not stated"],
                  ["Source", rate.source],
                ]}
              />
            ) : (
              <p>No reference price available for this item</p>
            )}
          </section>
        </div>
        <section>
          <h3>How it adds up</h3>
          <div className="math tabular-nums">
            {[...new Set((f.reasons || [f]).flatMap((r) => calculation(r, i, a)))].map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        </section>
        <section className="callout">
          <h3>Ask the billing desk</h3>
          {[...new Set((f.reasons || [f]).map((r) => r.question))].map((q) => (
            <p key={q}>{q}</p>
          ))}
        </section>
        {(i || f.type === "Supporting record missing") && (
          <section>
            <h3>Evidence</h3>
            {i?.source && <p className="break-words">{i.source}</p>}
            {url && (
              <a className="link" href={url + "#page=" + i.page} target="_blank" rel="noreferrer">
                View original · page {i.page} ↗
              </a>
            )}
            {file && !url && <small>The original file has expired.</small>}
            {i?.box && url && !file.filename.toLowerCase().endsWith(".pdf") && (
              <Highlight url={url} box={i.box} />
            )}
            {f.type === "Supporting record missing" &&
              a.documents
                .filter((x) => ["diagnostic", "prescription", "discharge"].includes(x.type))
                .map((x) => <small key={x.id}>Checked {x.filename}</small>)}
          </section>
        )}
        {!product && purpose && (
          <Research name={/mri/i.test(f.name) ? "MRI scan" : "Complete blood count"} />
        )}
        {!product && !purpose && safe && ["Diagnostic", "Surgery", "Procedure"].includes(i.category) && (
          <Research name={i.name} />
        )}
        {product && !i.product && safe && <Candidates name={i.name} />}
        {product &&
          (i.product || safe ? (
            <ProductInfo
              name={i.name}
              id={i.product}
              unit={i.unit}
              quantity={safe && i.unit ? i.quantity : null}
              paid={i.total}
            />
          ) : (
            <p>
              {health.research
                ? "Confirm this reading before looking up product details."
                : "Only local matches are shown for unconfirmed readings."}
            </p>
          ))}
        <details>
          <summary>How this was checked</summary>
          <p>
            {f.type} · {f.source || "Uploaded billing records and rule checks"}. Confidence is an
            estimate of the check, separate from priority. Uploaded evidence cannot establish
            medical necessity or prove a service was omitted.
          </p>
        </details>
        <Link className="link" to={"/audit/" + a.sessionId + "/review"}>
          Correct extracted information
        </Link>
      </div>
      <footer className="drawer-foot">
        <button
          type="button"
          className="btn w-full"
          onClick={() =>
            nav("/audit/" + a.sessionId + "/letter", {
              state: flagged ? { finding: f.id } : null,
            })
          }
        >
          <Mail aria-hidden="true" />
          {flagged ? "Include in Clarification Letter" : "Open Clarification Letter"}
        </button>
      </footer>
    </dialog>
  );
}
