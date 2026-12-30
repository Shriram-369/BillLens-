import LivePrices from "./LivePrices";
import DynamicLoader from "./components/common/DynamicLoader";
import Upload from "./Upload";
import Prescription from "./Prescription";
import { useEffect, useState } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { Camera, ChevronDown, FileText } from "lucide-react";
import { api, useApp, useLoad, money, fileData } from "./api";
import ProductInfo, { ProductCard } from "./ProductInfo";
function Scan({ rx }) {
  const { health } = useApp();
  const [busy, setBusy] = useState(false),
    [data, set] = useState(),
    [error, err] = useState(""),
    [estimate, price] = useState();
  const send = async (file) => {
    if (!file) return;
    setBusy(true);
    err("");
    set(null);
    price(null);
    try {
      set(
        await api(
          rx ? "/prescriptions/scan" : "/products/scan",
          fileData(file),
        ),
      );
    } catch (e) {
      err(e.message);
    } finally {
      setBusy(false);
    }
  };
  function update(i, field, value) {
    set({
      ...data,
      lines: data.lines.map((x, j) => (i === j ? { ...x, [field]: value } : x)),
    });
    price(null);
  }
  const valid = data?.lines.filter((l) => l.key && l.quantity > 0);
  return (
    <div className="stack">
      {busy && !rx ? (
        <div className="rounded-xl border-2 border-dashed border-[#0F766E]">
          <DynamicLoader mode="package" size="inline" />
        </div>
      ) : (
        <Upload onFile={send} disabled={busy} />
      )}
      {busy && rx && <DynamicLoader mode="prescription" />}
      {error && <p role="alert">{error}</p>}
      {data && rx && <Prescription key={data.raw} lines={data.lines.map((l) => ({ ...l, product: l.choices.find((c) => c.key === l.key)?.name }))} />}
      {data && !rx && (
        <>
          <p>
            {[data.code && "Code " + data.code, data.mrp && "MRP ₹" + data.mrp, data.batch && "Batch " + data.batch, data.expiry && "Expiry " + data.expiry].filter(Boolean).join(" · ")}
          </p>
          {!data.choices.length && <p>No confident match. Try a clearer label or search by name.</p>}
          {data.choices.map((p) => <ProductCard key={p.key} p={p} />)}
        </>
      )}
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
    [params, set] = useSearchParams(),
    query = params.get("q") || "";
  const [input, change] = useState(query),
    [suggest, update] = useState(""),
    [selected, pick] = useState([]);
  const { health, user } = useApp();
  const { data, error } = useLoad(
    query ? "/products/search?q=" + encodeURIComponent(query) : null,
  );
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
      <div className="max-w-3xl mx-auto">
        {back}
        <article>
          <h1>Prescription cost estimator</h1>
          <p>
            Upload or take a photo of your prescription.
          </p>
          <Scan rx />
        </article>
      </div>
    );
  const run = (q) => {
    change(q);
    set({ q });
  };
  return (
    <div className="stack max-w-5xl mx-auto">
      <div>
        <h1>Check Price</h1>
        <p>Search by brand, ingredient, product, size or barcode.</p>
      </div>
      <article className="stack">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(input.trim());
          }}
        >
          <input
            required
            maxLength={160}
            aria-label="Search products"
            value={input}
            onChange={(e) => change(e.target.value)}
            placeholder="Dolo 650, gloves, IV cannula…"
          />
          <button className="btn">Search</button>
        </form>
        {hints?.length > 0 && (
          <div className="grid gap-2">
            {hints.map((p) => (
              <Link
                className="hover:underline"
                key={p.key}
                to={"/check-price/product/" + p.key}
              >
                {p.name}
              </Link>
            ))}
          </div>
        )}
        <div className="actions">
          {[
            "Dolo 650",
            "PCM",
            "ORS",
            "Sterile gloves",
            "Crepe bandage",
            "IV cannula 20G",
          ].map((q) => (
            <button key={q} className="chip" onClick={() => run(q)}>
              {q}
            </button>
          ))}
        </div>
        <details className="group scan">
          <summary className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 hover:border-[#0F766E] hover:bg-teal-50/70 dark:hover:bg-slate-800">
            <Camera aria-hidden="true" className="text-[#0F766E] dark:text-teal-300" />
            <span>Scan a label or barcode</span>
            <small className="ml-auto text-right">Photo or barcode</small>
            <ChevronDown aria-hidden="true" className="transition-transform group-open:rotate-180" />
          </summary>
          <div className="mt-3">
            <Scan />
          </div>
        </details>
      </article>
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
      {error && <p role="alert">{error}</p>}
      {selected.length > 0 && (
        <div className="row">
          <button className="link" onClick={() => pick([])}>
            Clear selection
          </button>
          <button
            className="btn"
            disabled={selected.length < 2}
            onClick={() =>
              nav(
                "/check-price/compare?" +
                  selected.map((k) => "id=" + k).join("&"),
              )
            }
          >
            Compare ({selected.length}/3)
          </button>
        </div>
      )}
      {query && <LivePrices key={query} query={query} />}
      {query &&
        data &&
        (data.length ? (
          <>
            <h2>Matches for “{query}”</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.map((p) => (
                <ProductCard key={p.key} p={p}>
                  <button
                    className="link"
                    disabled={selected.length >= 3 && !selected.includes(p.key)}
                    onClick={() =>
                      pick(
                        selected.includes(p.key)
                          ? selected.filter((k) => k !== p.key)
                          : [...selected, p.key],
                      )
                    }
                  >
                    {selected.includes(p.key) ? "✓ Selected" : "+ Compare"}
                  </button>
                </ProductCard>
              ))}
            </div>
          </>
        ) : (
          <article>
            <h2>No local match for “{query}”</h2>
            <Queued key={query} query={query} />
            <ProductInfo key={query} name={query} />
          </article>
        ))}
    </div>
  );
}
