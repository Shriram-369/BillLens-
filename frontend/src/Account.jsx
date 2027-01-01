import { Link, useLocation } from "react-router-dom";
import { useState } from "react";
import { api, useApp, useLoad, money, form, fileData, download } from "./api";
import { Bars } from "./Charts";
import { ProductCard } from "./ProductInfo";
const SOURCES = { PMBI_JAN_AUSHADHI: "verified_official", NPPA_COMPENDIUM: "verified_official", NPPA_THERAPEUTIC: "verified_official", JUNIORALIVE_GITHUB: "community_snapshot", KAGGLE_AZ: "community_snapshot", KAGGLE_1MG: "community_snapshot", KAGGLE_ALL_INDIA: "community_snapshot", JANAUSHADHILIST_COMPILED: "secondary_compiled" };

function Settings() {
  const { user: u, setUser, health, notify } = useApp();
  const prefs = u.preferences;
  async function update(e) {
    e.preventDefault();
    const data = form(e);
    try {
      const updated = await api(
        "/account/profile",
        {
          ...data,
          preferences: {
            pin: data.pin,
            research: !!data.research,
            retention: +data.retention,
          },
        },
        "patch",
      );
      setUser(updated);
      notify("Profile saved.");
    } catch (e) {
      notify(e.message);
    }
  }
  async function exit(path, data, method) {
    try {
      await api(path, data, method);
      location.assign("/");
    } catch (e) {
      notify(e.message);
    }
  }
  return (
    <div className="cols">
      <article className="stack">
        <h2>Profile & preferences</h2>
        <form className="stack" onSubmit={update}>
          <label>
            Full name
            <input required name="name" defaultValue={u.name} />
          </label>
          <label>
            Email
            <input type="email" name="email" defaultValue={u.email} />
          </label>
          <label>
            Current password to change email
            <input type="password" name="password" />
          </label>
          <label>
            Default PIN code
            <input
              name="pin"
              defaultValue={prefs.pin}
              pattern="[1-9][0-9]{5}"
            />
          </label>
          <label>
            Keep new original files for this many days
            <input
              name="retention"
              type="number"
              min="1"
              max={health.retention || 30}
              defaultValue={prefs.retention || health.retention || 30}
              required
            />
          </label>
          <small>Extracted records remain until the audit is deleted.</small>
          <small>Privacy: BillLens uses AI-assisted processing, which may send uploaded documents (including visible names) to an external AI provider to read them.</small>
          <button className="btn">Save changes</button>
        </form>
        {!u.verified && (
          <button
            className="link"
            onClick={() =>
              api("/auth/send-verification", {})
                .then(() => notify("Check your inbox."))
                .catch((e) => notify(e.message))
            }
          >
            Verify email
          </button>
        )}
      </article>
      <article className="stack">
        <h2>Security</h2>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            exit("/auth/change-password", form(e));
          }}
        >
          <label>
            Current password
            <input required type="password" name="current" />
          </label>
          <label>
            New password
            <input type="password" minLength={8} required name="password" />
          </label>
          <button className="secondary">Change password and sign out</button>
        </form>
        <button className="link" onClick={() => exit("/auth/logout-all", {})}>
          Sign out everywhere
        </button>
        <button
          className="secondary"
          onClick={() =>
            api("/account/export", undefined, "get", { responseType: "blob" })
              .then((d) => download(d, "BillLens.json"))
              .catch((e) => notify(e.message))
          }
        >
          Export my data
        </button>
        <button
          className="link"
          onClick={() => {
            if (
              prompt(
                "Type DELETE to permanently remove your account, audits, documents and expenses.",
              ) === "DELETE"
            )
              exit("/account", { confirm: "DELETE" }, "delete");
          }}
        >
          Delete account
        </button>
      </article>
    </div>
  );
}
function Admin() {
  const [dataset, setDataset] = useState({ sourceName: "", effectiveDate: "" });
  const { data: d, error, reload } = useLoad("/admin/dashboard"),
    { notify } = useApp();
  const [file, set] = useState(),
    [preview, show] = useState();
  if (!d) return <p>{error || "Loading administration…"}</p>;
  async function upload(check) {
    try {
      const fd = fileData(file);
      fd.append("preview", check);
      if (dataset.sourceName) for (const [k, v] of Object.entries(dataset)) fd.append(k, v);
      const r = await api("/admin/datasets/import", fd);
      if (check) show(r);
      else {
        notify(r.count + " records imported.");
        show(null);
        reload();
      }
    } catch (e) {
      notify(e.message);
    }
  }
  return (
    <div className="stack">
      <h1>Administration</h1>
      <article>
        <h2>Operations</h2>
        <p>
          {d.users} users · {d.completed} completed · {d.failed} failed ·{" "}
          {d.products} products · {d.missing} without prices
        </p>
        <small>
          {d.usage.calls} AI requests this process · {d.usage.failures}{" "}
          failures
        </small>
      </article>
      <article className="stack">
        <h2>Import products and references</h2>
        <label>
          Dataset source
          <select value={dataset.sourceName} onChange={(e) => { setDataset({ ...dataset, sourceName: e.target.value }); show(null); }}>
            <option value="">BillLens template</option>
            {Object.keys(SOURCES).map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        {dataset.sourceName && (
          <>
            <p>Trust level: <b>{SOURCES[dataset.sourceName]}</b> (set by the source)</p>
            <label>Effective date<input type="date" value={dataset.effectiveDate} onChange={(e) => { setDataset({ ...dataset, effectiveDate: e.target.value }); show(null); }} /></label>
          </>
        )}
        <input
          type="file"
          accept=".csv,.json"
          onChange={(e) => {
            set(e.target.files[0]);
            show(null);
          }}
        />
        <button
          disabled={!file}
          onClick={() => upload(true)}
          className="secondary"
        >
          Validate & preview
        </button>
        {preview && (
          <>
            <pre className="scroll">
              {JSON.stringify(preview.preview, null, 2)}
            </pre>
            <button className="btn" onClick={() => upload(false)}>
              Publish {preview.count} records
            </button>
          </>
        )}
        {d.custom.map((p) => (
          <div key={p.key} className="row">
            {p.name}
            <button
              className="link"
              onClick={() =>
                api("/admin/products/" + p.key, { active: !p.active }, "patch")
                  .then(reload)
                  .catch((e) => notify(e.message))
              }
            >
              {p.active ? "Deactivate" : "Activate"}
            </button>
          </div>
        ))}
      </article>
      <article>
        <h2>Missing product queue</h2>
        <p>
          Searches with no catalogue match, most requested first. Verify against{" "}
          <a className="link" href="https://janaushadhi.gov.in/product-portfolio/product-mrp-list" target="_blank" rel="noreferrer">Jan Aushadhi</a>{" "}
          or{" "}
          <a className="link" href="https://nppaipdms.gov.in/NPPA/PharmaSahiDaam/searchMedicine" target="_blank" rel="noreferrer">NPPA</a>
          , import the verified record above, then mark it added.
        </p>
        {!d.requests.length && <p>No pending requests.</p>}
        {d.requests.map((r) => (
          <div className="row my-3" key={r._id}>
            <div>
              <b className="break-words">{r.query}</b>
              <small className="block">
                {r.requestCount} search{r.requestCount === 1 ? "" : "es"} · last {r.lastRequestedAt.slice(0, 10)}
              </small>
            </div>
            <div className="actions">
              {[["added", "Mark added"], ["dismissed", "Dismiss"]].map(([status, label]) => (
                <button
                  key={status}
                  className="secondary"
                  aria-label={label + ": " + r.query}
                  onClick={() =>
                    api("/admin/requests/" + r._id, { status }, "patch")
                      .then(reload)
                      .catch((e) => notify(e.message))
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </article>
      <article>
        <h2>Problem reports</h2>
        {!d.reports.length && <p>No reports.</p>}
        {d.reports.map((r) => (
          <div className="my-4" key={r._id}>
            <b>{r.name}</b>
            <p>{r.note}</p>
            <select
              aria-label={"Status of report on " + r.name}
              value={r.status}
              onChange={(e) =>
                api("/admin/reports/" + r._id, { status: e.target.value }, "patch")
                  .then(reload)
                  .catch((e) => notify(e.message))
              }
            >
              {["Pending", "Reviewed", "Rejected", "Published"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
        ))}
      </article>
      <article>
        <h2>Recent imports</h2>
        {d.logs.map((l) => (
          <p key={l._id}>
            {l.createdAt} · {l.count} records
          </p>
        ))}
      </article>
    </div>
  );
}
function Saved() {
  const { data, error } = useLoad("/saved-products");
  return (
    <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-4">
      {data?.length ? (
        data.map((p) => <ProductCard key={p.key} p={p} />)
      ) : (
        <p>{error || "Open a product and select Save to keep it here."}</p>
      )}
    </div>
  );
}
function totals(rows, k) {
  const map = new Map();
  for (const r of rows) {
    const entries =
      k === "category" && r.categories
        ? Object.entries(r.categories)
        : [[k === "month" ? r.date.slice(0, 7) : r[k], r.amount]];
    for (const [key, value] of entries)
      map.set(key, (map.get(key) || 0) + value);
  }
  return [...map].sort().map(([name, Amount]) => ({ name, Amount }));
}
export default function Account({ admin }) {
  const page = useLocation().pathname.split("/")[2] || "",
    { user, notify } = useApp();
  const {
    data: d,
    error,
    reload,
  } = useLoad(!admin ? "/account/dashboard" : null);
  const [q, search] = useState(""),
    [member, set] = useState("*"),
    [edit, change] = useState(null);
  if (admin) return <Admin />;
  if (!d) return <p>{error || "Opening your account…"}</p>;
  const family = d.family,
    match = (x) => member === "*" || (x.family || "") === member;
  const audits = d.audits
    .filter(match)
    .filter((a) =>
      [a.header?.hospital, a.header?.number, a.header?.date, a.createdAt]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
    );
  const rows = d.expenses.filter(match);
  const remove = async (url) => {
    if (confirm("Delete this record permanently?"))
      try {
        await api(url, {}, "delete");
        reload();
      } catch (e) {
        notify(e.message);
      }
  };
  const options = (
    <>
      <option value="">Myself</option>
      {family.map((f) => (
        <option key={f._id} value={f._id}>
          {f.name}
        </option>
      ))}
    </>
  );
  const sum = (prefix) =>
    money(
      rows
        .filter((r) => r.date.startsWith(prefix))
        .reduce((n, r) => n + r.amount, 0),
    );
  const now = new Date(),
    month = now.toISOString().slice(0, 7),
    previous = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1),
    )
      .toISOString()
      .slice(0, 7);
  const expense = page === "expenses";
  async function save(e) {
    e.preventDefault();
    const f = e.target,
      data = form(e);
    try {
      if (expense) data.amount = +data.amount;
      await api(
        "/" + page + (edit ? "/" + edit._id : ""),
        data,
        edit ? "patch" : "post",
      );
      f.reset();
      change(null);
      reload();
    } catch (e) {
      notify(e.message);
    }
  }
  return (
    <div className="stack">
      <div className="row">
        <h1>
          {page
            ? {
                expenses: "Medical expenses",
                audits: "My audits",
                saved: "Saved products",
                settings: "Settings",
                family: "Family profiles",
              }[page]
            : "Welcome, " + user.name}
        </h1>
        <Link className="btn" to="/analyze">
          Analyze new bill
        </Link>
      </div>
      <div className="actions">
        {["", "audits", "saved", "family", "expenses", "settings"].map(
          (v, i) => (
            <Link
              key={v}
              className={"chip " + (page === v ? "active" : "")}
              to={"/account/" + v}
            >
              {
                [
                  "Overview",
                  "My audits",
                  "Saved",
                  "Family",
                  "Expenses",
                  "Settings",
                ][i]
              }
            </Link>
          ),
        )}
      </div>
      {page === "settings" ? (
        <Settings />
      ) : page === "saved" ? (
        <Saved />
      ) : (
        <>
          {page !== "family" && (
            <div className="grid sm:grid-cols-2 gap-3">
              <select
                aria-label="Profile"
                value={member}
                onChange={(e) => set(e.target.value)}
              >
                <option value="*">All profiles</option>
                {options}
              </select>
              {!expense && (
                <input
                  placeholder="Search hospital, bill number or date"
                  value={q}
                  onChange={(e) => search(e.target.value)}
                />
              )}
            </div>
          )}
          {!page && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                [
                  "Bills reviewed",
                  audits.filter((a) => a.status === "Completed").length,
                ],
                ["Recorded expenses", sum("")],
                ["Saved products", user.saved.length],
              ].map(([k, v]) => (
                <article className="kpi" key={k}>
                  <small>{k}</small>
                  <strong>{v}</strong>
                </article>
              ))}
            </div>
          )}
          {(!page || page === "audits") && (
            <article>
              <h2>Recent audits</h2>
              {!audits.length && <p>No matching audits yet.</p>}
              {audits.slice(0, page ? undefined : 5).map((a) => (
                <div key={a._id} className="row border-b py-4">
                  <Link
                    to={
                      "/audit/" +
                      a.sessionId +
                      "/" +
                      (a.status === "Completed" ? "results" : "processing")
                    }
                  >
                    <b>
                      {a.demo ? "Sample · " : ""}
                      {a.header?.hospital || "Hospital bill"} ·{" "}
                      {money(a.header?.total)}
                    </b>
                    <small>
                      {a.header?.date || a.createdAt.slice(0, 10)} ·{" "}
                      {a.resolution?.status || a.status}{" "}
                      {a.resolution?.refund
                        ? " · refund " + money(a.resolution.refund)
                        : ""}
                    </small>
                  </Link>
                  <button
                    className="link"
                    onClick={() => remove("/audits/" + a.sessionId)}
                  >
                    Delete
                  </button>
                </div>
              ))}
            </article>
          )}
          {(!page || expense) && (
            <>
              <div className="cols">
                <article>
                  <h3>Monthly expenses</h3>
                  <p>
                    This month {sum(month)} · Previous {sum(previous)} · Year{" "}
                    {sum(month.slice(0, 4))}
                  </p>
                  <Bars rows={totals(rows, "month")} />
                </article>
                <article>
                  <h3>Category totals</h3>
                  <p>Line amounts before bill-wide adjustments</p>
                  <Bars rows={totals(rows, "category")} />
                </article>
              </div>
              {expense && (
                <article>
                  <h2>Expenses by provider</h2>
                  <Bars rows={totals(rows, "name")} />
                  {rows.map((r, i) => (
                    <div key={i} className="row py-3 border-b">
                      {r.name} · {r.date} · {money(r.amount)}
                      {!r.audit && (
                        <div className="actions">
                          <button className="link" onClick={() => change(r)}>
                            Edit
                          </button>
                          <button
                            className="link"
                            onClick={() => remove("/expenses/" + r._id)}
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </article>
              )}
            </>
          )}
          {page === "family" &&
            family.map((r) => (
              <article key={r._id} className="row">
                {r.name} · {r.relationship}
                <div className="actions">
                  <button className="link" onClick={() => change(r)}>
                    Edit
                  </button>
                  <button
                    className="link"
                    onClick={() => remove("/family/" + r._id)}
                  >
                    Remove profile
                  </button>
                </div>
              </article>
            ))}
          {(expense || page === "family") && (
            <article>
              <form key={edit?._id || "add"} onSubmit={save} className="stack">
                <h2>
                  {edit ? "Edit" : "Add"}{" "}
                  {expense ? "expense" : "family profile"}
                </h2>
                {(expense
                  ? ["name", "date", "category", "amount"]
                  : ["name", "relationship", "birth"]
                ).map((k) => (
                  <label className="capitalize" key={k}>
                    {k}
                    <input
                      name={k}
                      defaultValue={edit?.[k]}
                      required={k !== "birth"}
                      type={
                        k === "amount"
                          ? "number"
                          : ["birth", "date"].includes(k)
                            ? "date"
                            : "text"
                      }
                      step="any"
                    />
                  </label>
                ))}
                {expense && (
                  <label>
                    Profile
                    <select name="family" defaultValue={edit?.family}>
                      {options}
                    </select>
                  </label>
                )}
                <button className="btn">Save</button>
              </form>
            </article>
          )}
        </>
      )}
    </div>
  );
}
