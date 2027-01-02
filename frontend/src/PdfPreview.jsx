import { text } from "./i18n/text";
import { useEffect, useRef, useState } from "react";
import { Download, X } from "lucide-react";
import { api, download, money, useApp } from "./api";
import { potential } from "./evidence";

// An on-screen copy of the report's contents; the file itself comes from the server.
export default function PdfPreview({ a, url, close }) {
  const ref = useRef(null),
    [busy, set] = useState(false),
    { notify } = useApp(),
    h = a.header;
  useEffect(() => {
    const opener = document.activeElement;
    if (!ref.current.open) ref.current.showModal();
    return () => opener?.focus?.();
  }, []);
  const save = () => {
    set(true);
    api(url + "/report", undefined, "get", { responseType: "blob" })
      .then((d) => download(d, "BillLens.pdf"))
      .catch((e) => notify(e.message))
      .finally(() => set(false));
  };
  return (
    <dialog ref={ref} className="modal" onClose={close} aria-labelledby="preview-title">
      <header>
        <h2 id="preview-title">Report preview</h2>
        <button type="button" className="icon" aria-label="Close preview" onClick={() => ref.current.close()}>
          <X aria-hidden="true" />
        </button>
      </header>
      <div className="modal-body" tabIndex={0}>
        <div className="sheet">
          <h3>BillLens / Audit report</h3>
          {a.demo && <p><b>Synthetic demo · illustrative prices</b></p>}
          <p>
            <b>{h.hospital || "Hospital bill"}</b>
            <br />
            {[h.patient, h.number, h.date].filter(Boolean).join(" / ")}
          </p>
          <p>{`Total billed ${text(money(h.total))} · ${text(a.items.length)} items · ${text(a.findings.length)} flagged · Potential overcharge (unconfirmed) ${text(money(potential(a)))}`}
          </p>
          <h4>Findings</h4>
          {!a.findings.length && <p>No discrepancies found by the completed checks.</p>}
          {a.findings.map((f) => (
            <div key={f.id}>
              <b>
                {f.name} — {(f.types || [f.type]).join(", ")} ({f.risk})
              </b>
              {(f.reasons || [f]).map((r) => (
                <p key={r.type}>
                  {r.why} {r.question}
                </p>
              ))}
            </div>
          ))}
          <h4>Charges</h4>
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th>Qty × rate</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              {a.items.map((i) => (
                <tr key={i.id}>
                  <td>{i.name}</td>
                  <td>
                    {i.quantity ?? "?"} × {money(i.rate)}
                  </td>
                  <td>{money(i.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            Automated preliminary billing review. It is not a legal determination of overcharging, fraud or medical
            necessity. Verify flagged items with the hospital.
          </p>
        </div>
      </div>
      <footer>
        <button type="button" className="secondary" onClick={() => ref.current.close()}>
          Close
        </button>
        <button type="button" className="btn" disabled={busy} onClick={save}>
          <Download aria-hidden="true" />
          {busy ? "Preparing…" : "Download PDF"}
        </button>
      </footer>
    </dialog>
  );
}
