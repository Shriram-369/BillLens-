import { useState, useEffect } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { FileUp, Check, Download, Mail, X } from "lucide-react";
import { api, useApp, money, useLoad, form, download } from "./api";
import Charts from "./Charts";
import Findings from "./Findings";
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
    [busy, status] = useState(""),
    [consent, toggle] = useState(false);
  const { data } = useLoad("/family");
  useEffect(() => {
    if (new URLSearchParams(location.search).has("demo")) demo();
  }, []);
  async function submit(e) {
    e.preventDefault();
    const { family } = form(e);
    try {
      status("Creating audit…");
      const a = await api("/audits", { consent, family }),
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
          {health.documentAI ? (
            <label>
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => toggle(e.target.checked)}
              />
              Allow Google Gemini to process this audit, including scans with
              visible personal information, extracted text, questions and
              letters.
            </label>
          ) : (
            <small>
              Local document reading is active. Review unclear scans in the
              results.
            </small>
          )}
          <button className="btn" disabled={!files.length || !!busy}>
            {busy || "Analyze My Bill"}
          </button>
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
        <h2 role="status">{s.stage || "Opening your audit…"}</h2>
        {s.status === "Processing" ? (
          <progress className="w-2/3 mt-5" />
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
function Review({ a, url }) {
  const [items, set] = useState(a.items),
    { notify } = useApp(),
    nav = useNavigate();
  function patch(i, update) {
    set(items.map((r, j) => (i === j ? { ...r, ...update } : r)));
  }
  async function save(e) {
    e.preventDefault();
    const header = form(e);
    for (const k of ["tax", "discount", "total"])
      header[k] = header[k] === "" ? null : +header[k];
    try {
      await api(
        url + "/extracted-data",
        {
          items,
          revision: a.revision,
          header: { ...header, exTax: !!header.exTax },
        },
        "put",
      );
      nav("../results", { relative: "path" });
    } catch (e) {
      notify(e.message);
    }
  }
  return (
    <article className="stack">
      <h2>Correct bill details</h2>
      <p>
        Saving recalculates all findings and clears the old letter and
        conversation.
      </p>
      <details>
        <summary>Document types · changing one rereads the originals</summary>
        {a.documents.map((d) => (
          <div key={d.id}>
            {d.filename}
            <select
              value={d.type}
              onChange={async (e) => {
                try {
                  await api(
                    url + "/documents/" + d.id,
                    { type: e.target.value, primary: true },
                    "patch",
                  );
                  nav("../processing", { relative: "path" });
                } catch (e) {
                  notify(e.message);
                }
              }}
            >
              {[
                "bill",
                "pharmacy",
                "estimate",
                "prescription",
                "discharge",
                "diagnostic",
                "other",
              ].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </div>
        ))}
      </details>
      <form className="stack" onSubmit={save}>
        <div className="grid sm:grid-cols-3 gap-4">
          {[
            "hospital",
            "patient",
            "number",
            "date",
            "total",
            "tax",
            "discount",
            "scope",
          ].map((k) => (
            <label key={k} className="capitalize">
              {k}
              <input
                name={k}
                defaultValue={a.header[k] ?? ""}
                placeholder={
                  k === "scope"
                    ? "Optional import scope"
                    : k === "date"
                      ? "YYYY-MM-DD"
                      : ""
                }
              />
            </label>
          ))}
        </div>
        <details>
          <summary>Optional benchmark eligibility</summary>
          {Object.entries({
            scheme: ["CGHS"],
            tier: ["tier1_x_city", "tier2_y_city", "tier3_z_city"],
            classification: [
              "rate_non_nabh",
              "rate_nabh",
              "rate_super_speciality",
            ],
            ward: ["Semi-private"],
          }).map(([k, options]) => (
            <label key={k}>
              {k}
              <select name={k} defaultValue={a.header[k]}>
                <option value="">Unknown</option>
                {options.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          ))}
          <label>
            <input
              name="exTax"
              type="checkbox"
              defaultChecked={a.header.exTax}
            />
            Medicine rates exclude tax
          </label>
        </details>
        {items.map((r, i) => (
          <div
            key={r.id || i}
            className="grid grid-cols-2 md:grid-cols-6 gap-2 border-t pt-3"
          >
            {["name", "quantity", "rate", "total", "unit", "category"].map(
              (k) => (
                <label key={k}>
                  {k}
                  {k === "category" ? (
                    <select
                      value={r.category}
                      onChange={(e) => patch(i, { category: e.target.value })}
                    >
                      {[
                        "Medicine",
                        "Diagnostic",
                        "Procedure",
                        "Consumable",
                        "Medical device",
                        "Room",
                        "Consultation",
                        "Nursing",
                        "Surgery",
                        "Implant",
                        "Administration",
                        "Other",
                      ].map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={r[k] ?? ""}
                      onChange={(e) =>
                        patch(i, {
                          [k]: ["quantity", "rate", "total"].includes(k)
                            ? e.target.value === ""
                              ? null
                              : +e.target.value
                            : e.target.value,
                        })
                      }
                      placeholder={k === "unit" ? "tablet, pair…" : ""}
                    />
                  )}
                </label>
              ),
            )}
            <label>
              <input
                type="checkbox"
                checked={!!r.confirmed}
                onChange={(e) => patch(i, { confirmed: e.target.checked })}
              />
              Verified
            </label>
            <button
              type="button"
              className="link"
              onClick={() => set(items.filter((_, j) => i !== j))}
            >
              Remove
            </button>
          </div>
        ))}
        <div className="row">
          <button
            type="button"
            className="secondary"
            onClick={() =>
              set([
                ...items,
                {
                  category: "Other",
                  name: "",
                  quantity: null,
                  rate: null,
                  total: null,
                },
              ])
            }
          >
            Add line
          </button>
          <button className="btn">Save & recalculate</button>
        </div>
      </form>
    </article>
  );
}
function Letter({ a, url }) {
  const [draft, set] = useState(a.letter),
    [ids, select] = useState(a.findings.map((f) => f.id)),
    { notify } = useApp();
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
        if (opts.save) notify("Letter saved.");
      }
    } catch (e) {
      notify(e.message);
    }
  }
  useEffect(() => {
    if (!draft) generate();
  }, []);
  return (
    <article className="stack">
      <h2>Clarification letter</h2>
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
        {a.consent && (
          <button className="secondary" onClick={() => generate({ ai: true })}>
            Polish questions with Gemini
          </button>
        )}
      </div>
      <textarea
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
      <details>
        <summary>Track a clarification or refund</summary>
        <form
          className="stack mt-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const d = form(e);
            try {
              await api(
                url + "/resolution",
                {
                  ...d,
                  revised: d.revised ? +d.revised : null,
                  refund: +d.refund,
                },
                "patch",
              );
              notify("Outcome saved.");
            } catch (e) {
              notify(e.message);
            }
          }}
        >
          <select name="status" defaultValue={a.resolution?.status}>
            {[
              "Pending review",
              "Clarification requested",
              "Hospital responded",
              "Bill revised",
              "Refund received",
              "Resolved",
              "Closed without changes",
            ].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          {["date", "note", "revised", "refund"].map((k) => (
            <label key={k}>
              {k}
              <input
                name={k}
                type={k === "date" ? "date" : k === "note" ? "text" : "number"}
                step="any"
                defaultValue={a.resolution?.[k]}
              />
            </label>
          ))}
          <button className="secondary">Save outcome</button>
        </form>
      </details>
    </>
  );
}
export default function Audit() {
  const { id, page } = useParams(),
    url = "/audits/" + id,
    { data: a, error } = useLoad(id && page !== "processing" ? url : null),
    { notify, health } = useApp();
  if (!id) return <Upload />;
  if (page === "processing") return <Processing url={url} id={id} />;
  if (!a) return <p>{error || "Opening audit…"}</p>;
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
      {page !== "results" && (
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
                <Download />
                Download PDF report
              </button>
              <Link className="btn" to={root + "letter"}>
                <Mail />
                Generate clarification letter
              </Link>
            </div>
          </div>
          {a.warnings.length > 0 && (
            <div className="warn">
              {[...new Set(a.warnings)].map((w) => (
                <div key={w}>{w}</div>
              ))}
            </div>
          )}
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
          {health.research && (
            <small>
              Opening a product can send its label to Google for additional
              sources. Manage this in Settings.
            </small>
          )}
          <Findings a={a} />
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
