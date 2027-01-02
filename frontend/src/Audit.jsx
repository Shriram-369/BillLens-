import { text } from "./i18n/text";
import { Translated, useLang } from "./i18n";
import Review from "./Review";
import DropZone, { FileRow } from "./Upload";
import AiConsent, { consentHeader, useConsent } from "./AiConsent";
import Processing from "./Processing";
import PdfPreview from "./PdfPreview";
import { useState, useEffect, useRef } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Check, Download, ArrowRight, Pencil, ChartPie } from "lucide-react";
import { api, useApp, money, useLoad, form, download } from "./api";
import Charts from "./Charts";
import Findings from "./Findings";
import Summary, { ResultsSkeleton } from "./Summary";
const steps = [
  "Upload documents",
  "Read & analyze",
  "Audit results",
  "Clarification letter",
];
function Steps({ step }) {
  return (
    <ol className="steps">
      {steps.map((x, i) => (
        <li
          key={x}
          aria-current={i === step ? "step" : undefined}
          className={i < step ? "done" : ""}
        >
          <b>{i < step ? <Check /> : i + 1}</b>
          {x}
        </li>
      ))}
    </ol>
  );
}
function Upload() {
  const { notify } = useApp(),
    nav = useNavigate();
  const [files, set] = useState([]),
    [progress, setProgress] = useState(null);
  const { data } = useLoad("/family"),
    consent = useConsent();
  const busy = progress != null;
  async function submit(e) {
    e.preventDefault();
    const { family } = form(e);
    try {
      setProgress(0);
      const a = await api("/audits", { family }),
        url = "/audits/" + a.sessionId;
      const d = new FormData();
      files.forEach((f) => d.append("files", f));
      await api(url + "/upload", d, "post", {
        ...consentHeader(consent.agreed),
        // 100% is shown only once the server has accepted the files.
        onUploadProgress: (p) => setProgress(Math.min(99, Math.round((p.loaded * 100) / (p.total || p.loaded || 1)))),
      });
      setProgress(100);
      await new Promise((done) => setTimeout(done, 350));
      await api(url + "/process", {});
      nav("/audit/" + a.sessionId + "/processing");
    } catch (e) {
      notify(e.message);
      setProgress(null);
    }
  }
  const add = (list) => {
    const incoming = Array.from(list);
    if (
      incoming.some(
        (f) =>
          ![
            "application/pdf",
            "image/png",
            "image/jpeg",
            "image/webp",
          ].includes(f.type),
      )
    )
      return notify("Choose a PDF, PNG, JPG or WebP.");
    set((f) => [...f, ...incoming]);
  };
  return (
    <div className="stack max-w-4xl mx-auto">
      <Steps step={0} />
      <div className="row">
        <h1>Analyze Your Bill</h1>
      </div>
      <article>
        <form onSubmit={submit} className="stack">
          <div>
            <h3>Documents from one hospital visit</h3>
            <p>
              Include the final bill. Add receipts, an estimate, a discharge
              summary or reports together.
            </p>
          </div>
          <DropZone
            multiple
            disabled={busy}
            accept=".pdf,image/jpeg,image/png,image/webp"
            label="Drop files here or browse"
            hint="PDF, JPG, PNG or WebP · up to 10 files, 10 MB each by default"
            onFiles={add}
          />
          <AiConsent agreed={consent.agreed} onChange={consent.set} />
          {files.map((f, j) => (
            <div key={j}>
              <FileRow file={f} onRemove={busy ? null : () => set(files.filter((_, i) => i !== j))} />
              {busy && (
                <div className="bar bar-slim" aria-hidden="true">
                  <i style={{ width: progress + "%" }} />
                </div>
              )}
            </div>
          ))}
          <label>
            Profile
            <select name="family">
              <option value="">Myself</option>
              {data?.map((f) => (
                <option value={f._id} key={f._id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          <button className="btn upload-btn" disabled={!files.length || busy || consent.blocked}>
            {busy && <i aria-hidden="true" style={{ width: progress + "%" }} />}
            <span>{busy ? (progress < 100 ? `Uploading ${progress}%` : "Uploaded 100%") : "Analyze My Bill"}</span>
          </button>
          {busy && (
            <span className="sr-only" role="progressbar" aria-label="Upload progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow={progress} />
          )}
        </form>
      </article>
    </div>
  );
}
function Translation({ text }) {
  const lang = useLang();
  if (lang === "en" || !text) return null;
  return (
    <section className="callout">
      <p data-no-translate>{lang === "mr" ? "वाचण्यासाठी भाषांतर. पाठवायचे पत्र इंग्रजीत आहे." : "पढ़ने के लिए अनुवाद। भेजने वाला पत्र अंग्रेज़ी में है।"}</p>
      <Translated text={text} />
    </section>
  );
}
function Letter({ a, url }) {
  const [draft, set] = useState(a.letter),
    [ids, select] = useState(a.findings.map((f) => f.id)),
    [missing, setMissing] = useState(false),
    [busyAction, setBusyAction] = useState(""),
    { notify, health } = useApp(),
    box = useRef(null),
    wanted = a.findings.find((f) => f.id === useLocation().state?.finding);
  const heading = wanted && wanted.name + " – " + (wanted.types || [wanted.type]).join(", ");
  async function generate(opts = {}, action = "rebuild") {
    setBusyAction(action);
    try {
      const r = await api(
        url + "/clarification-letter",
        { selected: ids, ...opts },
        "post",
        opts.pdf ? { responseType: "blob" } : {},
      );
      if (opts.pdf) download(r, "Clarification.pdf");
      else {
        set(r.draft);
        setMissing(!!heading && !r.draft.includes(heading));
        if (opts.save) notify("Letter saved.");
      }
    } catch (e) {
      notify(e.message);
    } finally {
      setBusyAction("");
    }
  }
  useEffect(() => {
    if (!draft) generate();
  }, []);
  // Jump to the finding once a draft is on screen.
  const jumped = useRef(false);
  useEffect(() => {
    if (!wanted || !draft || jumped.current) return;
    jumped.current = true;
    const at = draft.indexOf(heading);
    if (at < 0) return setMissing(true);
    const t = box.current;
    t.focus();
    t.setSelectionRange(at, at + heading.length);
    const lines = draft.slice(0, at).split("\n").length - 1;
    t.scrollTop = Math.max(0, lines - 2) * parseFloat(getComputedStyle(t).lineHeight || 22);
    t.scrollIntoView({ block: "center" });
  }, [draft]);
  return (
    <article className="stack">
      <h2>Clarification letter</h2>
      {wanted && missing && (
        <div className="warn" role="status">
          {`${text(wanted.name)} is not in this draft. Keep it ticked and choose Rebuild from selection to add it. Rebuilding replaces your edits.`}</div>
      )}
      {a.findings.map((f) => (
        <label key={f.id}>
          <input
            type="checkbox"
            checked={ids.includes(f.id)}
            onChange={(e) =>
              select(
                e.target.checked
                  ? [...ids, f.id]
                  : ids.filter((i) => i !== f.id),
              )
            }
          />
          {f.name} · {(f.types || [f.type]).join(", ")}
        </label>
      ))}
      <div className="actions">
        <button className="secondary" disabled={!!busyAction} onClick={() => generate({}, "rebuild")}>
          {busyAction === "rebuild" && <span className="spinner" aria-hidden="true" />}
          {busyAction === "rebuild" ? "Drafting…" : "Rebuild from selection"}
        </button>
        {health.documentAI && (
          <button className="secondary" disabled={!!busyAction} onClick={() => generate({ ai: true }, "ai")}>
            {busyAction === "ai" && <span className="spinner" aria-hidden="true" />}
            {busyAction === "ai" ? "Drafting…" : "Polish questions with AI"}
          </button>
        )}
      </div>
        <Translation text={draft} />
      <textarea
        ref={box}
        rows="16"
        aria-label="Letter"
        value={draft}
        onChange={(e) => set(e.target.value)}
      />
      <div className="actions">
        <button className="btn" disabled={!!busyAction} onClick={() => generate({ draft, save: true }, "save")}>
          {busyAction === "save" && <span className="spinner" aria-hidden="true" />}
          {busyAction === "save" ? "Saving…" : "Save draft"}
        </button>
        <button
          className="secondary"
          disabled={!!busyAction}
          onClick={() =>
            navigator.clipboard.writeText(draft).then(() => notify("Copied"))
          }
        >
          Copy
        </button>
        <button
          className="secondary"
          disabled={!!busyAction}
          onClick={() => generate({ draft, pdf: true }, "pdf")}
        >
          {busyAction === "pdf" && <span className="spinner" aria-hidden="true" />}
          {busyAction === "pdf" ? "Preparing…" : "Download PDF"}
        </button>
      </div>
    </article>
  );
}
function FollowUp({ a, url }) {
  const { notify } = useApp(),
    [chat, set] = useState(a.chat),
    [busy, wait] = useState(false);
  const ask = async (e) => {
    e.preventDefault();
    const f = e.target;
    wait(true);
    try {
      set(await api(url + "/ask", form(e)));
      f.reset();
    } catch (e) {
      notify(e.message);
    } finally {
      wait(false);
    }
  };
  return (
    <>
      <article className="stack">
        <h2>Ask BillLens</h2>
        {chat.map((c, i) => (
          <div key={i}>
            <b>{c.q}</b>
            <p className="whitespace-pre-line">{c.answer}</p>
            <small>{c.source}</small>
          </div>
        ))}
        <form className="flex gap-2" onSubmit={ask}>
          <input
            name="question"
            maxLength="160"
            required
            placeholder="Ask about a charge, such as MRI Brain Plain"
          />
          <button className="btn" disabled={busy}>
            {busy ? "Reading…" : "Ask"}
          </button>
        </form>
      </article>
    </>
  );
}
export default function Audit() {
  const { id, page } = useParams(),
    url = "/audits/" + id,
    { data: a, error, reload } = useLoad(id && page !== "processing" ? url : null),
    { notify, health } = useApp(),
    [preview, setPreview] = useState(false),
    [visuals, setVisuals] = useState(false);
  if (!id) return <Upload />;
  const waiting = (
    <>
      <Steps step={1} />
      <Processing url={url} id={id} />
    </>
  );
  if (page === "processing") return waiting;
  if (!a)
    return error ? (
      <div role="alert">
        {error}{" "}
        <button className="link" onClick={reload}>
          Retry
        </button>
      </div>
    ) : (
      <ResultsSkeleton />
    );
  if (a.status !== "Completed") return waiting;
  const h = a.header,
    root = "/audit/" + id + "/";
  return (
    <div className="stack">
      <Steps step={page === "letter" ? 3 : 2} />
      {a.demo && (
        <div className="notice">
          Synthetic demonstration · illustrative rates · excluded from expenses
        </div>
      )}
      {page === "letter" && (
        <Link className="link" to={root + "results"}>
          ← Audit results
        </Link>
      )}
      {page === "letter" ? (
        <Letter a={a} url={url} />
      ) : page === "review" ? (
        <Review a={a} url={url} />
      ) : (
        <>
          <div className="row">
            <div>
              <h1>Audit Results Dashboard</h1>
              <p>
                {[h.hospital, h.number, h.patient, h.date]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <div className="actions">
              <Link className="btn" to={root + "letter"}>
                Generate Clarification Letter
                <ArrowRight aria-hidden="true" />
              </Link>
              <button type="button" className="secondary" onClick={() => setPreview(true)}>
                <Download aria-hidden="true" />
                Download PDF Report
              </button>
              <Link className="secondary" to={root + "review"}>
                <Pencil aria-hidden="true" />
                Review / Edit Bill
              </Link>
            </div>
          </div>
          <Summary a={a} />
          {(a.warnings.filter((w) => !/Used local table|check uncertain text/.test(w)).length > 0 || a.summary.notes?.length > 0) && (
            <details className="quality-notes">
              <summary>{`Data quality notes (${text(new Set(a.warnings.filter((w) => !/Used local table|check uncertain text/.test(w))).size + (a.summary.notes?.length || 0))}) · not counted as findings`}</summary>
              <ul>
                {[...new Set(a.warnings.filter((w) => !/Used local table|check uncertain text/.test(w)))].map((w) => (
                  <li key={w}>{w}</li>
                ))}
                {a.summary.notes?.map((n, i) => (
                  <li key={i}>
                    {n.name}: {n.text}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {health.research && (
            <small>
              Opening a product can send its label to a search service for
              additional sources. Manage this in Settings.
            </small>
          )}
          <Findings a={a} />
          <div>
            <button type="button" className="secondary" aria-expanded={visuals} onClick={() => setVisuals(!visuals)}>
              <ChartPie aria-hidden="true" />
              {visuals ? "Hide Visuals" : "Show Visuals"}
            </button>
          </div>
          {visuals && <Charts audit={a} />}
          <article>
            <h3>Bill reconciliation</h3>
            <p>{`Extracted subtotal ${text(money(a.summary.subtotal))} · Discount ${text(money(h.discount))} · Tax ${text(money(h.tax))} · Calculated ${text(money(a.summary.expected))} · Balance ${text(money(a.summary.balance))}`}
            </p>
            {a.summary.estimate != null && (
              <details>
                <summary>{`Estimate ${text(money(a.summary.estimate))} · Change ${text(h.total != null ? money(h.total - a.summary.estimate) : "—")} ${text(h.total != null &&
                    a.summary.estimate > 0 &&
                    " (" +
                      ((h.total / a.summary.estimate - 1) * 100).toFixed(1) +
                      "%)")}`}
                </summary>
                {a.summary.changes.map((x) => (
                  <div className="row py-2" key={x.name}>
                    {x.name}
                    <b>
                      {money(x.before)} → {money(x.after)}
                    </b>
                  </div>
                ))}
                <small>
                  Changes can include different quantities, services and
                  adjustments.
                </small>
              </details>
            )}
            <Link className="link" to={root + "review"}>
              Review or correct details →
            </Link>
          </article>
          <small>
            Automated preliminary review. Confirm flagged items with the
            hospital. A missing record does not establish that care was omitted.
          </small>
          <FollowUp a={a} url={url} />
          {preview && <PdfPreview a={a} url={url} close={() => setPreview(false)} />}
        </>
      )}
    </div>
  );
}
