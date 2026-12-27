import { useEffect, useState } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { api, useApp, useLoad, money, fileData } from "./api";
import ProductInfo, { ProductCard } from "./ProductInfo";
function Scan({ rx }) {
  const { health } = useApp();
  const [ai, consent] = useState(false),
    [busy, setBusy] = useState(false),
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
          fileData(file, ai),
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
      {health.documentAI && (
        <label>
          <input
            type="checkbox"
            checked={ai}
            onChange={(e) => consent(e.target.checked)}
          />
          Send scans including any visible names to Google Gemini for reading.
        </label>
      )}
      {rx && !health.documentAI && (
        <p>
          Handwriting is often misread without Gemini. Set up Gemini document
          reading, or check every line yourself.
        </p>
      )}
      <label>
        Choose a clear {rx ? "prescription" : "package photograph"}
        <input
          type="file"
          accept="image/*,application/pdf"
          onChange={(e) => send(e.target.files[0])}
        />
      </label>
      <label className="secondary cursor-pointer">
        Use camera
        <input
          className="sr-only"
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => send(e.target.files[0])}
        />
      </label>
      {busy && <p>Reading document…</p>}
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <details>
            <summary>Extracted text · check against the original</summary>
            <pre className="whitespace-pre-wrap break-words">{data.raw}</pre>
          </details>
          <p>
            {[
              data.code && "Code " + data.code,
              data.mrp && "MRP ₹" + data.mrp,
              data.batch && "Batch " + data.batch,
              data.expiry && "Expiry " + data.expiry,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {!data.choices.length && (
            <p>No confident match. Try a clearer label or search by name.</p>
          )}
          {rx ? (
            <>
              <p>
                Check every product and individual quantity against your
                prescription. Missing or unclear lines are excluded.
              </p>
              {data.lines.map((l, i) => (
                <div key={i}>
                  <b>{l.name}</b>
                  <p>
                    {[["Strength", l.strength], ["Dose", l.dose], ["When", l.timing], ["Days", l.days]]
                      .map(([k, v]) => k + ": " + (v || "not read"))
                      .join(" · ")}
                    {l.unclear && " · Hard to read, check carefully"}
                    {l.calculated && " · Quantity calculated from dose × days"}
                  </p>
                  <div className="rx-row">
                    <select
                      aria-label="Match"
                      value={l.key}
                      onChange={(e) => update(i, "key", e.target.value)}
                    >
                      <option value="">Skip this line</option>
                      {l.choices.map((p) => (
                        <option value={p.key} key={p.key}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <div>
                      <input
                        type="number"
                        min="1"
                        aria-label="Quantity"
                        value={l.quantity ?? ""}
                        placeholder="Units"
                        onChange={(e) =>
                          update(i, "quantity", Number(e.target.value))
                        }
                      />
                    </div>
                  </div>
                </div>
              ))}
              <button
                disabled={!valid.length}
                className="btn"
                onClick={() =>
                  api("/prescriptions/estimate", { lines: valid })
                    .then(price)
                    .catch((e) => err(e.message))
                }
              >
                Estimate {valid.length} products
              </button>
              {estimate && (
                <>
                  <h2>Priced subtotal · {money(estimate.total)}</h2>
                  {estimate.lines.map((l, i) => (
                    <p key={i}>
                      {l.name} · {l.packs || "Unknown"} packs · {money(l.cost)}{" "}
                      {l.offers
                        .map((o) => o.name + " " + money(o.cost))
                        .join(", ")}
                    </p>
                  ))}
                  <small>
                    {estimate.missing} selected lines have no usable price.
                  </small>
                </>
              )}
            </>
          ) : (
            data.choices.map((p) => <ProductCard key={p.key} p={p} />)
          )}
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
export default function Products() {
  const path = useLocation().pathname.split("/")[2],
    nav = useNavigate(),
    [params, set] = useSearchParams(),
    query = params.get("q") || "";
  const [input, change] = useState(query),
    [suggest, update] = useState(""),
    [selected, pick] = useState([]),
    [online, toggle] = useState(localStorage.web !== "off");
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
            Upload a prescription with product names and quantities. We
            calculate the cost of whole packs.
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
        <details>
          <summary>Scan a label or barcode</summary>
          <Scan />
        </details>
        <Link className="link" to="/check-price/prescription">
          Estimate a prescription →
        </Link>
        {health.research && user?.preferences?.research !== false && (
          <label>
            <input
              type="checkbox"
              checked={online}
              onChange={(e) => {
                localStorage.web = e.target.checked ? "on" : "off";
                toggle(e.target.checked);
              }}
            />
            Research missing product details with Google Gemini. Enter product
            names only.
          </label>
        )}
      </article>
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
            <ProductInfo key={query + online} name={query} />
          </article>
        ))}
    </div>
  );
}
