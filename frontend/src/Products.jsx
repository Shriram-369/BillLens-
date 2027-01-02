import { text } from "./i18n/text";
import LivePrices from "./LivePrices";
import DropZone, { FileRow } from "./Upload";
import AiConsent, { consentHeader, useConsent } from "./AiConsent";
import Prescription from "./Prescription";
import { useEffect, useState } from "react";
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { Camera, ChevronDown, FileText, Search } from "lucide-react";
import { api, useLoad, money, fileData } from "./api";
import ProductInfo, { ProductCard } from "./ProductInfo";
// Label or barcode: choose a picture, check the preview, then search.
function Scan() {
  const [file, setFile] = useState(null),
    [busy, setBusy] = useState(false),
    [data, set] = useState(),
    [error, err] = useState(""),
    consent = useConsent();
  const choose = ([f]) => {
    set(undefined);
    err("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) return err("Choose a JPG, PNG or WebP picture.");
    setFile(f);
  };
  const send = async () => {
    setBusy(true);
    err("");
    set(undefined);
    try {
      set(await api("/products/scan", fileData(file), "post", consentHeader(consent.agreed)));
    } catch (e) {
      err(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="stack">
      {!file ? (
        <DropZone compact onFiles={choose} accept="image/jpeg,image/png,image/webp" label="Drop a label or barcode photo here, or browse" hint="JPG, PNG, WebP" />
      ) : (
        <FileRow
          file={file}
          onRemove={
            busy
              ? null
              : () => {
                  setFile(null);
                  set(undefined);
                  err("");
                }
          }
        >
          <button type="button" className="btn" disabled={busy || consent.blocked} onClick={send}>
            {busy && <span className="spinner" aria-hidden="true" />}
            {busy ? "Reading…" : "Search"}
          </button>
        </FileRow>
      )}
      <AiConsent agreed={consent.agreed} onChange={consent.set} />
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <p>
            {[data.code && "Code " + data.code, data.mrp && "MRP ₹" + data.mrp, data.batch && "Batch " + data.batch, data.expiry && "Expiry " + data.expiry].filter(Boolean).join(" · ")}
          </p>
          {!data.choices.length && <p>No confident match. Try a clearer label or search by name.</p>}
          <div className="grid sm:grid-cols-2 gap-4">
            {data.choices.map((p) => <ProductCard key={p.key} p={p} />)}
          </div>
        </>
      )}
    </div>
  );
}
function SearchBar({ input, change, run, busy, hints }) {
  return (
    <div className="search-wrap">
      <form
        className="search-bar"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (input.trim()) run(input.trim());
        }}
      >
        <Search aria-hidden="true" />
        <input
          required
          maxLength={160}
          aria-label="Search products"
          value={input}
          onChange={(e) => change(e.target.value)}
          placeholder="Dolo 650, gloves, IV cannula…"
        />
        <button className="btn">
          {busy && <span className="spinner" aria-hidden="true" />}
          Search
        </button>
      </form>
      {hints?.length > 0 && (
        <ul className="hints">
          {hints.map((p) => (
            <li key={p.key}>
              <Link to={"/check-price/product/" + p.key}>{p.name}</Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
function Results({ query, input, change, run, hints }) {
  const nav = useNavigate();
  const [selected, pick] = useState([]),
    [kind, setKind] = useState(""),
    [sort, setSort] = useState(""),
    [looking, setLooking] = useState(false),
    [shownLinks, setShownLinks] = useState(),
    [limit, setLimit] = useState(9);
  const { data, error } = useLoad("/products/search?q=" + encodeURIComponent(query));
  const unit = (p) => (p.price ? p.price : Infinity);
  const shown = (data || [])
    .filter((p) => !kind || (kind === "priced" ? p.price : p.kind === kind))
    .sort((x, y) => (sort === "price" ? unit(x) - unit(y) : sort === "name" ? x.name.localeCompare(y.name) : 0));
  const single = shown.filter((p) => !p.combination),
    combined = shown.filter((p) => p.combination);
  const grid = (list) => (
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {list.map((p) => (
        <ProductCard key={p.key} p={p}>
          {p.exact && <span className="badge quality">{p.key.startsWith("ja-") ? "Exact match · Jan Aushadhi" : "Exact match"}</span>}
          <button
            className="link"
            disabled={selected.length >= 3 && !selected.includes(p.key)}
            onClick={() => pick(selected.includes(p.key) ? selected.filter((k) => k !== p.key) : [...selected, p.key])}
          >
            {selected.includes(p.key) ? "✓ Selected" : "+ Compare"}
          </button>
        </ProductCard>
      ))}
    </div>
  );
  return (
    <div className="stack max-w-5xl mx-auto">
      <Link to="/check-price" className="link justify-self-start">
        ← Back to Check Price
      </Link>
      <SearchBar input={input} change={change} run={run} busy={looking || (!data && !error)} hints={hints} />
      <div className="row">
        <h1>{`Results for “${text(query)}”`}</h1>
        <div className="flex gap-2">
          <select aria-label="Filter results" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">All results</option>
            <option value="Medicine">Medicines</option>
            <option value="Supply">Supplies</option>
            <option value="priced">With a current price</option>
          </select>
          <select aria-label="Sort results" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="">Best match</option>
            <option value="price">Pack price: low to high</option>
            <option value="name">Name A–Z</option>
          </select>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {selected.length > 0 && (
        <div className="row">
          <button className="link" onClick={() => pick([])}>
            Clear selection
          </button>
          <button
            className="btn"
            disabled={selected.length < 2}
            onClick={() => nav("/check-price/compare?" + selected.map((k) => "id=" + k).join("&"))}
          >{`Compare (${text(selected.length)}/3)`}</button>
        </div>
      )}
      <LivePrices key={query} query={query} onBusy={setLooking} onLinks={setShownLinks} />
      {!data && !error && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div className="skeleton h-36" key={i} />
          ))}
        </div>
      )}
      {data &&
        (data.length ? (
          <>
            <h2>Catalogue matches</h2>
            {!shown.length && <p role="status">No results match this filter.</p>}
            {grid(single.slice(0, limit))}
            {single.length > limit && <button type="button" className="secondary" onClick={() => setLimit(limit + 9)}>{`Show more (${text(single.length - limit)})`}</button>}
            {combined.length > 0 && (
              <details>
                <summary>{`Combination medicines containing this (${text(combined.length)})`}</summary>
                {grid(combined.slice(0, limit))}
                {combined.length > limit && <button type="button" className="secondary" onClick={() => setLimit(limit + 9)}>Show more</button>}
              </details>
            )}
          </>
        ) : (
          <article>
            <h2>{`No local match for “${text(query)}”`}</h2>
            <Queued key={"queued-" + query} query={query} />
            <ProductInfo key={"info-" + query} name={query} shown={shownLinks} waiting={looking} />
          </article>
        ))}
    </div>
  );
}
function Compare({ keys }) {
  const [data, set] = useState(),
    [err, error] = useState();
  useEffect(() => {
    api("/products/compare", { keys })
      .then(set)
      .catch((e) => error(e.message));
  }, []);
  if (!data) return <p>{err || "Loading products…"}</p>;
  return (
    <div className="stack">
      <h1>Compare products</h1>
      <p>
        {data.same
          ? "Matching formulation keys. Verify pack and release before comparing."
          : "Different or unverified specifications. No savings calculation."}
      </p>
      <div className="scroll box">
        <table>
          <tbody>
            {[
              "name",
              "composition",
              "maker",
              "pack",
              "price",
              "unit price",
              "uses",
              "sideEffects",
              "warnings",
              "source",
              "date",
            ].map((k) => (
              <tr key={k}>
                <th>{k}</th>
                {data.products.map((p) => (
                  <td key={p.key} className="min-w-52">
                    {k === "price"
                      ? money(p.price)
                      : k === "unit price"
                        ? money(p.count && p.price ? p.price / p.count : null)
                        : p[k] || p.info?.[k]?.join(" ") || "—"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
// Sends only the typed words; the server decides whether they are really missing.
function Queued({ query }) {
  const [queued, set] = useState(false);
  useEffect(() => {
    api("/products/missing", { query })
      .then((r) => set(r.queued))
      .catch(() => {});
  }, [query]);
  return queued ? (
    <p role="status">
      <small>Not in our catalogue yet. Your search words have been queued so the team can verify and add it.</small>
    </p>
  ) : null;
}
export default function Products() {
  const path = useLocation().pathname.split("/")[2],
    nav = useNavigate(),
    [params] = useSearchParams(),
    query = params.get("q") || "";
  const [input, change] = useState(query),
    [suggest, update] = useState("");
  const { data: hints } = useLoad(
    suggest && suggest !== query
      ? "/products/suggest?q=" + encodeURIComponent(suggest)
      : null,
  );
  useEffect(() => {
    const timer = setTimeout(
      () => update(input.trim().length >= 2 ? input.trim() : ""),
      280,
    );
    return () => clearTimeout(timer);
  }, [input]);
  useEffect(() => change(query), [query]);
  const back = (
    <Link to="/check-price" className="link mb-5">
      ← Back to search
    </Link>
  );
  if (path === "product")
    return (
      <div className="max-w-3xl mx-auto">
        {back}
        <article>
          <ProductInfo id={location.pathname.split("/")[3]} />
        </article>
      </div>
    );
  if (path === "compare")
    return (
      <>
        {back}
        <Compare keys={params.getAll("id")} />
      </>
    );
  if (path === "prescription")
    return (
      <div className="max-w-5xl mx-auto stack">
        {back}
        <div>
          <h1>Prescription cost estimator</h1>
          <p>Add a photo or PDF of your prescription, then check the names that were read.</p>
        </div>
        <Prescription />
      </div>
    );
  const run = (q) => {
    change(q);
    update("");
    nav("/check-price/results?q=" + encodeURIComponent(q));
  };
  const shownHints = suggest && suggest === input.trim() && input.trim() !== query ? hints : null;
  if (path === "results")
    return query ? (
      <Results key={query} query={query} input={input} change={change} run={run} hints={shownHints} />
    ) : (
      <Navigate to="/check-price" replace />
    );
  // Older links carried the search on the home view.
  if (query) return <Navigate to={"/check-price/results?q=" + encodeURIComponent(query)} replace />;
  return (
    <div className="stack max-w-3xl mx-auto">
      <div>
        <h1>Check Price</h1>
        <p>Search by brand, ingredient, product, size or barcode.</p>
      </div>
      <SearchBar input={input} change={change} run={run} hints={shownHints} />
      <div className="actions">
        {["Dolo 650", "PCM", "ORS", "Sterile gloves", "Crepe bandage", "IV cannula 20G"].map((q) => (
          <button key={q} className="chip" onClick={() => run(q)}>
            {q}
          </button>
        ))}
      </div>
      <details className="group scan">
        <summary className="flex items-center gap-3 py-2">
          <Camera aria-hidden="true" className="text-[#0F766E] dark:text-teal-300" />
          <span>Scan a label or barcode</span>
          <ChevronDown aria-hidden="true" className="ml-auto transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-3">
          <Scan />
        </div>
      </details>
      <Link
        to="/check-price/prescription"
        aria-label="Prescription Cost Estimator: estimate cost from a prescription"
        className="group bg-teal-50/70 dark:bg-slate-800 border border-teal-200/80 dark:border-slate-700 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-[#0F766E]"
      >
        <span className="flex items-start sm:items-center gap-4 min-w-0">
          <span className="w-10 h-10 shrink-0 rounded-xl bg-white dark:bg-slate-700 text-[#0F766E] dark:text-teal-300 flex items-center justify-center shadow-sm">
            <FileText aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <b className="block">Prescription Cost Estimator</b>
            <small>Upload a doctor's prescription to understand your medicines and estimate total cost.</small>
          </span>
        </span>
        <span className="shrink-0 self-start sm:self-auto rounded-full bg-[#0F766E] group-hover:bg-[#115E59] text-white text-sm font-semibold px-4 py-2">
          Estimate Cost <span aria-hidden="true">→</span>
        </span>
      </Link>
    </div>
  );
}
