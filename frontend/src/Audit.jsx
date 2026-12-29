import Review from "./Review";
import DynamicLoader from "./components/common/DynamicLoader";
import { useState, useEffect, useRef } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { FileUp, Check, Download, ArrowRight, Pencil, X } from "lucide-react";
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
  const { health, demo, notify } = useApp(),
    nav = useNavigate();
  const [files, set] = useState([]),
    [busy, status] = useState("");
  const { data } = useLoad("/family");
  useEffect(() => {
    if (new URLSearchParams(location.search).has("demo")) demo();
  }, []);
  async function submit(e) {
    e.preventDefault();
    const { family } = form(e);
    try {
      status("Creating audit…");
      const a = await api("/audits", { family }),
        url = "/audits/" + a.sessionId;
      const d = new FormData();
      files.forEach((f) => d.append("files", f));
      await api(url + "/upload", d, "post", {
        onUploadProgress: (p) =>
          status(
            "Uploading " +
              Math.round((p.loaded * 100) / (p.total || p.loaded || 1)) +
              "%",
          ),
      });
      await api(url + "/process", {});
      nav("/audit/" + a.sessionId + "/processing");
    } catch (e) {
      notify(e.message);
      status("");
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
        <button className="secondary" onClick={demo}>
          Try a sample bill
        </button>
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
          <label
            className="drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              add(e.dataTransfer.files);
            }}
          >
            <FileUp />
            <b>Drop files here or browse</b>
            <small>
              PDF, JPG, PNG or WebP · up to 10 files, 10 MB each by default
            </small>
            <input
              className="sr-only"
              type="file"
              multiple
              accept=".pdf,image/jpeg,image/png,image/webp"
              onChange={(e) => {
                add(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
          <label className="link cursor-pointer">
            Take a photo
            <input
              type="file"
              capture="environment"
              className="sr-only"
              accept="image/*"
              onChange={(e) => add(e.target.files)}
            />
          </label>
          {files.map((f, j) => (
            <div className="row" key={j}>
              <a
                className="link break-all"
                onClick={() => {
                  const url = URL.createObjectURL(f);
                  window.open(url, "_blank", "noopener");
                  setTimeout(() => URL.revokeObjectURL(url), 60000);
                }}
              >
                {f.name} · {(f.size / 1048576).toFixed(2)} MB
              </a>
              <button
                type="button"
                className="icon"
                aria-label="Remove file"
                onClick={() => set(files.filter((_, i) => i !== j))}
              >
                <X />
              </button>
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
          <button className="btn" disabled={!files.length || !!busy}>
            {busy || "Analyze My Bill"}
          </button>
          {busy && <DynamicLoader mode="bill" />}
        </form>
      </article>
    </div>
  );
}
function Processing({ url, id }) {
  const [s, set] = useState({}),
    nav = useNavigate();
  useEffect(() => {
    let live = true,
      t;
    const poll = () =>
      api(url + "/status")
        .then((x) => {
          if (!live) return;
          set(x);
          if (x.status === "Completed")
            nav("/audit/" + id + "/results", { replace: true });
          else if (x.status === "Processing") t = setTimeout(poll, 1200);
        })
        .catch((e) => set({ stage: e.message, status: "Failed" }));
    poll();
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, []);
  return (
    <>
      <Steps step={1} />
      <article className="text-center">
        {s.status && s.status !== "Processing" && <h2 role="status">{s.stage}</h2>}
        {!s.status || s.status === "Processing" ? (
          <DynamicLoader mode="bill" />
        ) : (
          <div className="actions justify-center mt-5">
            <Link className="secondary" to="/analyze">
              New upload
            </Link>
            <button
              className="btn"
              onClick={() =>
                api(url + "/process", {})
                  .then(() => location.reload())
                  .catch((e) => set({ stage: e.message }))
              }
            >
              Retry
            </button>
          </div>
        )}
      </article>
    </>
  );
}
function Letter({ a, url }) {
  const [draft, set] = useState(a.letter),
    [ids, select] = useState(a.findings.map((f) => f.id)),
    [missing, setMissing] = useState(false),
    { notify, health } = useApp(),
    box = useRef(null),
    wanted = a.findings.find((f) => f.id === useLocation().state?.finding);
  const heading = wanted && wanted.name + " – " + wanted.type;
  async function generate(opts = {}) {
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
          {wanted.name} is not in this draft. Keep it ticked and choose Rebuild from selection to
          add it. Rebuilding replaces your edits.
        </div>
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
          {f.name} · {f.type}
        </label>
      ))}
      <div className="actions">
        <button className="secondary" onClick={() => generate()}>
          Rebuild from selection
        </button>
        {health.documentAI && (
          <button className="secondary" onClick={() => generate({ ai: true })}>
            Polish questions with AI
          </button>
        )}
      </div>
      <textarea
        ref={box}
        rows="16"
        aria-label="Letter"
        value={draft}
        onChange={(e) => set(e.target.value)}
      />
      <div className="actions">
        <button className="btn" onClick={() => generate({ draft, save: true })}>
          Save draft
        </button>
        <button
          className="secondary"
          onClick={() =>
            navigator.clipboard.writeText(draft).then(() => notify("Copied"))
          }
        >
          Copy
        </button>
        <button
          className="secondary"
          onClick={() => generate({ draft, pdf: true })}
        >
          Download PDF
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
    { notify, health } = useApp();
  if (!id) return <Upload />;
  if (page === "processing") return <Processing url={url} id={id} />;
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
  if (a.status !== "Completed") return <Processing url={url} id={id} />;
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
      {page !== "results" && page !== "review" && (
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
              <button
                className="secondary"
                onClick={() =>
                  api(url + "/report", undefined, "get", {
                    responseType: "blob",
                  })
                    .then((d) => download(d, "BillLens.pdf"))
                    .catch((e) => notify(e.message))
                }
              >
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
          {a.warnings.length > 0 && (
            <div className="warn">
              {[...new Set(a.warnings)].map((w) => (
                <div key={w}>{w}</div>
              ))}
            </div>
          )}
          {health.research && (
            <small>
              Opening a product can send its label to Google for additional
              sources. Manage this in Settings.
            </small>
          )}
          <Findings a={a} />
          <Charts audit={a} />
          <article>
            <h3>Bill reconciliation</h3>
            <p>
              Extracted subtotal {money(a.summary.subtotal)} · Discount{" "}
              {money(h.discount)} · Tax {money(h.tax)} · Calculated{" "}
              {money(a.summary.expected)} · Balance {money(a.summary.balance)}
            </p>
            {a.summary.estimate != null && (
              <details>
                <summary>
                  Estimate {money(a.summary.estimate)} · Change{" "}
                  {h.total != null ? money(h.total - a.summary.estimate) : "—"}{" "}
                  {h.total != null &&
                    a.summary.estimate > 0 &&
                    " (" +
                      ((h.total / a.summary.estimate - 1) * 100).toFixed(1) +
                      "%)"}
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
          <Link className="link" to={root + "report"}>
            Report preview
          </Link>
          {page === "report" && (
            <button className="secondary" onClick={() => print()}>
              Print
            </button>
          )}
        </>
      )}
    </div>
  );
}
