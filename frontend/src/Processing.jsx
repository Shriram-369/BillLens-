import { text } from "./i18n/text";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Check, FileText } from "lucide-react";
import { api, useLoad } from "./api";
import Review from "./Review";

const STAGES = ["Files uploaded", "Reading document text", "Checking arithmetic & duplicates", "Comparing reference prices"];
// The server's own stage names, mapped to the step that is running.
const RUNNING = { "Reading documents": 1 };

export default function Processing({ url, id }) {
  const [s, set] = useState({}),
    [extracted, setExtracted] = useState(),
    nav = useNavigate();
  const { data: audit } = useLoad(url);
  useEffect(() => {
    let live = true,
      t;
    const poll = () =>
      api(url + "/status")
        .then((x) => {
          if (!live) return;
          set(x);
          // A short pause so the finished checklist can be seen.
          if (x.status === "Completed") t = setTimeout(() => nav("/audit/" + id + "/results", { replace: true }), 700);
          else if (x.status === "Processing") t = setTimeout(poll, 800);
          else if (x.status === "Review")
            t = setTimeout(() => api(url).then((data) => live && setExtracted(data)).catch((e) => live && set({ stage: e.message, status: "Failed" })), 500);
        })
        .catch((e) => live && set({ stage: e.message, status: "Failed" }));
    poll();
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, []);
  if (extracted)
    return (
      <Review
        a={extracted}
        url={url}
        onRun={() => nav("/audit/" + id + "/results", { replace: true })}
        onReread={() => location.reload()}
      />
    );
  const failed = s.status && !["Processing", "Review", "Completed"].includes(s.status);
  const done = s.status === "Completed";
  const at = done ? STAGES.length : s.status === "Review" ? 2 : (RUNNING[s.stage] ?? 1);
  const files = audit?.documents || [];
  return (
    <article className="process stack">
      <div className="text-center">
        <h2 role="status">
          {failed ? s.stage || "Processing stopped" : done ? "Your audit is ready" : "BillLens is reading your documents..."}
        </h2>
        {files.length > 0 && (
          <p>
            {files.length > 1 ? `${files.length} files uploaded` : `${files.length} file uploaded`}</p>
        )}
      </div>
      {files.length > 0 && (
        <ul className="process-files">
          {files.map((f) => (
            <li key={f.id}>
              <FileText aria-hidden="true" />
              <span className="break-all">{f.filename}</span>
            </li>
          ))}
        </ul>
      )}
      {failed ? (
        <div className="actions justify-center">
          <Link className="secondary" to="/analyze">
            New upload
          </Link>
          <button
            className="btn"
            onClick={() =>
              api(url + "/process", {})
                .then(() => location.reload())
                .catch((e) => set({ status: "Failed", stage: e.message }))
            }
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          <ol className="checklist">
            {STAGES.map((label, i) => (
              <li key={label} className={i < at ? "done" : i === at ? "active" : ""} aria-current={i === at ? "step" : undefined}>
                <span className="mark">{i < at ? <Check aria-hidden="true" /> : i === at ? <span className="spinner" /> : null}</span>
                {label}
                <span className="sr-only">{i < at ? " (done)" : i === at ? " (in progress)" : " (waiting)"}</span>
              </li>
            ))}
          </ol>
          <div className="bar" role="progressbar" aria-label="Audit progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow={(at / STAGES.length) * 100}>
            <i style={{ width: (at / STAGES.length) * 100 + "%" }} />
          </div>
          <div className="stack" aria-hidden="true">
            <div className="grid grid-cols-4 gap-2">
              {[0, 1, 2, 3].map((i) => (
                <div className="skeleton h-14" key={i} />
              ))}
            </div>
            {[0, 1, 2].map((i) => (
              <div className="skeleton h-6" key={i} />
            ))}
          </div>
        </>
      )}
    </article>
  );
}
