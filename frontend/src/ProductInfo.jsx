import { text } from "./i18n/text";
import DynamicLoader from "./components/common/DynamicLoader";
import ItemThumbnail from "./components/common/ItemThumbnail";
import SourceBadge from "./SourceBadge";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, useApp, useLoad, money, form } from "./api";
import { Bookmark, MapPin, ExternalLink } from "lucide-react";
// The same page with tracking, "www" or a trailing slash is one link.
const samePage = (url) => String(url).replace(/^https?:\/\/(www\.)?/i, "").replace(/[?#].*$/, "").replace(/\/+$/, "").toLowerCase();

// `shown` lists links already on the page. With price cards there, only other
// reading pages are left to list, and nothing at all if there are none.
export function Research({ name, shown, waiting }) {
  const { health, user } = useApp();
  const [state, set] = useState(null),
    [retry, again] = useState(0);
  const enabled = health.research;
  useEffect(() => {
    if (!enabled || !name) return;
    let live = true;
    set(null);
    api("/products/research", { name })
      .then((r) => live && set(r))
      .catch((e) => live && set({ message: e.message, facts: [] }));
    return () => {
      live = false;
    };
  }, [name, retry, enabled]);
  if (!enabled)
    return (
      <small>
        Showing BillLens records.
      </small>
    );
  const listed = new Set((shown?.urls || []).map(samePage));
  const sources = (state?.sources || []).filter((s) => !listed.has(samePage(s.url)) && !(shown?.cards && s.product));
  if (waiting) return null;
  if (shown?.cards && !sources.length && !state?.facts?.length) return null;
  return (
    <section className="stack">
      <h3>Additional sources</h3>
      {!shown?.cards && (
        <div>
          <SourceBadge live />
        </div>
      )}
      {!state ? (
        <DynamicLoader mode="search" size="inline" />
      ) : (
        <>
          {state.message && (
            <small>
              {state.message}{" "}
              <button className="link" onClick={() => again(retry + 1)}>
                Retry
              </button>
            </small>
          )}
          {sources.map((s) => (
            <div key={s.url}>
              <a className="link" href={s.url} target="_blank" rel="noopener noreferrer">
                {s.title}
                <ExternalLink />
              </a>
              <small className="block">{s.domain}</small>
              <p data-no-translate>{s.snippet}</p>
            </div>
          ))}
          {state.facts.map((x, i) => (
            <div key={i}>
              <b>{x.field}</b>
              <p>{x.value}</p>
              <a className="link" href={x.url} target="_blank" rel="noreferrer">
                {x.site} · {x.date}
                <ExternalLink />
              </a>
            </div>
          ))}
          {state.suggestions && (
            <iframe
              className="w-full"
              sandbox="allow-popups allow-popups-to-escape-sandbox"
              title="Google Search"
              srcDoc={state.suggestions}
            />
          )}
          <small>
            Confirm current prices, product labels and availability directly
            with the seller.
          </small>
        </>
      )}
    </section>
  );
}
export function Nearby({ offers = [] }) {
  const { user } = useApp();
  const [q, set] = useState(user?.preferences?.pin || ""),
    [params, search] = useState(q ? "q=" + q : "");
  const { data, error } = useLoad(
    params ? "/pharmacies/nearby?" + params : null,
  );
  return (
    <div className="stack">
      <h3>Nearby Jan Aushadhi stores</h3>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          search("q=" + encodeURIComponent(q));
        }}
      >
        <input
          aria-label="Area"
          required
          placeholder="PIN code, city or locality"
          value={q}
          onChange={(e) => set(e.target.value)}
        />
        <button className="secondary">Find</button>
        {navigator.geolocation && (
          <button
            className="icon"
            type="button"
            title="Use my location"
            onClick={() =>
              navigator.geolocation.getCurrentPosition(
                ({ coords }) =>
                  search(
                    "lat=" +
                      coords.latitude.toFixed(2) +
                      "&lng=" +
                      coords.longitude.toFixed(2),
                  ),
                () => alert("Use a PIN code instead."),
              )
            }
          >
            <MapPin />
          </button>
        )}
      </form>
      {error && <p>{error}</p>}
      {offers
        .filter((o) => o.pin && o.pin === q.trim())
        .sort((a, b) => a.price / a.count - b.price / b.count)
        .map((o) => (
          <div key={o.key}>
            <b>
              {`${text(o.name)} · ${text(money(o.price))} for ${text(o.count)} ${text(o.unit)}`}
            </b>
            <small>
              {`${text(o.pin)} · ${text(o.source)} · ${text(o.date)} · Confirm availability`}</small>
          </div>
        ))}
      {data && (
        <>
          <small>{`Directory dated ${text(data.date)}. Approximate PIN distances. Call to confirm stock.`}</small>
          {!data.stores.length && <p>No listed outlet found here.</p>}
          {data.stores.slice(0, 5).map((s) => (
            <div key={s.code}>
              <b>
                {s.city} · {s.pin}
              </b>
              <small>{s.address}</small>
              <a
                href={
                  "https://www.google.com/maps/search/?api=1&query=" +
                  encodeURIComponent("Jan Aushadhi " + s.address)
                }
                className="link"
                target="_blank"
                rel="noreferrer"
              >{`Directions ${text(s.km != null && " · ~" + s.km + " km")}`}
              </a>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
export function ReportProduct({ name }) {
  const { notify } = useApp();
  return (
    <details>
      <summary>Report a problem or request a product</summary>
      <form
        className="stack mt-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = e.currentTarget;
          try {
            await api("/products/report", { name, ...form(e) });
            f.reset();
            notify("Sent for catalogue review.");
          } catch (err) {
            notify(err.message);
          }
        }}
      >
        <input
          name="note"
          required
          maxLength={600}
          placeholder="Product details only, no personal information"
        />
        <button className="secondary">Submit for review</button>
      </form>
    </details>
  );
}
export function ProductCard({ p, children }) {
  return (
    <article className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <SourceBadge item={p} />
        <ItemThumbnail form={p.form || p.pack || p.name} type={p.kind} size="sm" />
      </div>
      <small>
        {p.kind} · {p.source}
          {p.historicalPrice && <><br />{`Old listed price ₹${text(p.historicalPrice.toFixed(2))} per pack. Undated, so not used in comparisons.`}</>}
          {p.ingredientGuides?.map((g) => <span key={g.name} style={{ display: "block" }}><br /><b>{`${text(g.name)} (ingredient information, not specific to this product)`}</b><br />{`Uses: ${text([].concat(g.uses || []).join(" "))}`}<br />{`Side effects: ${text([].concat(g.sideEffects || []).join(" "))}`}<br />{`Warnings: ${text([].concat(g.warnings || []).join(" "))}`}</span>)}
      </small>
      <Link
        className="hover:underline grow"
        to={"/check-price/product/" + p.key}
      >
        <h3>{p.name}</h3>
        <small>
          {p.composition || p.group} {p.maker}
        </small>
      </Link>
      <div className="row">
        <b>{p.price ? money(p.price) + " / " + p.pack : "Check details"}</b>
        {children}
      </div>
    </article>
  );
}
export function Candidates({ name }) {
  const { data } = useLoad("/products/search?q=" + encodeURIComponent(name));
  if (!data?.length) return null;
  return (
    <div className="stack">
      <h3>Similar listings</h3>
      <small>
        Confirm type, size and pack. These prices are excluded from the audit.
      </small>
      {data.slice(0, 3).map((x) => (
        <ProductCard key={x.key} p={x} />
      ))}
    </div>
  );
}
export default function ProductInfo({ id, name, quantity, paid, unit, shown, waiting }) {
  const { user, setUser, notify } = useApp();
  const { data: p, error } = useLoad(id ? "/products/" + id : null);
  if (!id)
    return (
      <div className="stack">
        <Research name={name} shown={shown} waiting={waiting} />
        <Nearby />
        <ReportProduct name={name} />
      </div>
    );
  if (!p) return <p>{error || "Opening catalogue…"}</p>;
  const saved = user?.saved.includes(id),
    info = p.info;
  const save = async () => {
    try {
      setUser(
        await api(
          "/saved-products" + (saved ? "/" + id : ""),
          { key: id },
          saved ? "delete" : "post",
        ),
      );
    } catch (e) {
      notify(e.message);
    }
  };
  const q = encodeURIComponent(p.name);
  const billedUnit = unit?.trim().toLowerCase().replace(/s$/, "");
  const individual =
    p.form?.endsWith("|" + billedUnit) ||
    (p.kind === "Supply" && billedUnit === "pair" && /^pair$/i.test(p.pack));
  const options = [p, ...p.related, ...p.offers.filter((o) => !o.pin)]
    .filter((x) => x.price)
    .sort((a, b) => a.price / (a.count || 1) - b.price / (b.count || 1));
  return (
    <div className="stack">
      <div className="row">
        <small>
          {p.source} {p.date}
        </small>
        {user ? (
          <button onClick={save} className="secondary">
            <Bookmark fill={saved ? "currentColor" : "none"} />
            {saved ? "Saved" : "Save"}
          </button>
        ) : (
          <Link className="link" to="/login">
            Sign in to save
          </Link>
        )}
      </div>
      <div>
        <h2>{p.name}</h2>
      {p.kind === "Medicine" && !p.info && !p.ingredientGuides?.length && (
        <p role="note" className="callout">No usage guide for this medicine yet. Ask a doctor or pharmacist about its use and safety.</p>
      )}
        <SourceBadge item={p} />
        <p>
          {[p.composition, p.maker, p.pack, p.group, info?.chemicalName]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {p.purpose && <p>{p.purpose}</p>}
        {p.archived && (
          <p>
            Historical product record. Check composition and availability on the
            current pack. Related listings are for discussion with a pharmacist.
          </p>
        )}
        {p.price && (
          <div className="notice">{`Listed pack price ${text(money(p.price))} ${text(p.count > 1 ? " · " + money(p.price / p.count) + " each" : "")} · Stock unknown`}</div>
        )}
      </div>
      {info && (
        <div className="stack">
          {[
            ["Common uses", "uses"],
            ["Possible side effects", "sideEffects"],
            ["Precautions", "warnings"],
            ["Interactions", "interactions"],
            ["Storage", "storage"],
            ["Prescription", "prescriptionRequired"],
          ].map(
            ([label, k]) =>
              info[k] && (
                <div key={k}>
                  <h3>{label}</h3>
                  <p>{[].concat(info[k]).join(" ")}</p>
                </div>
              ),
          )}
          <small>{`BillLens ingredient guide · ${text(info.genericName)}. Check the exact product label and ask a pharmacist or doctor before changing treatment.`}</small>
        </div>
      )}
      {options.length > 0 && (
        <section>
          <h3>Price options</h3>
          {options.map((x, i) => {
            const cost =
              individual &&
              Number.isInteger(quantity) &&
              quantity > 0 &&
              x.count &&
              (!x.unit ||
                x.unit.toLowerCase().replace(/s$/, "") === billedUnit) &&
              x.date &&
              Date.now() - Date.parse(x.date) < 180 * 86400000 &&
              Date.parse(x.date) <= Date.now()
                ? Math.ceil(quantity / x.count) * x.price
                : null;
            return (
              <div className="py-3 border-b border-slate-200" key={i}>
                <b>
                  {x.name} · {money(x.price)}
                </b>
                <small>
                  {x.pack || x.count + " " + x.unit} · {x.source} · {x.date}{" "}
                  {x.pin && " · " + x.pin}
                </small>
                {cost != null && (
                  <p>
                    {`${text(money(cost))} for ${text(Math.ceil(quantity / x.count))} pack(s) covering ${text(quantity)} ${text(billedUnit)}(s) ${text(cost < paid
                      ? " · " + money(paid - cost) + " below the billed amount"
                      : "")}`}
                    {x.key !== p.key && x.product !== p.key && (
                      <small>
                        Related formulation only. Ask a pharmacist to confirm
                        suitability. Excluded from audit differences.
                      </small>
                    )}
                  </p>
                )}
                {x.url && (
                  <a
                    className="link"
                    href={x.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View source
                  </a>
                )}
              </div>
            );
          })}
          <small>
            Reference prices exclude delivery. Confirm the exact variant, final
            price and stock.
          </small>
        </section>
      )}
      {p.history.length > 1 && (
        <details>
          <summary>Price history</summary>
          {p.history.map((x) => (
            <div className="row mt-2" key={x.date}>
              {x.date}
              <b>{money(x.price)}</b>
            </div>
          ))}
        </details>
      )}
      {p.kind === "Medicine" && (
        <details>
          <summary>Regulatory records and ceilings</summary>
          {p.ceilings.map((x) => (
            <p key={x.no}>{`NPPA snapshot · ${text(x.order)} · ${text(x.inForce)} · ${text(money(x.ceiling))} per ${text(x.unit)} before GST`}</p>
          ))}
          {p.usa.map((x) => (
            <p key={x[0] + x[1]}>{`US formulation record · ${text(x[4])} · ${text(x[2])} ${text(x[0])} · ${text(x[8])}`}
            </p>
          ))}
          <p>
            Indian product approval remains unverified in the local catalogue.
            US formulation records do not establish Indian approval.
          </p>
          <div className="actions">
            <a
              className="link"
              href="https://cdsco.gov.in/"
              target="_blank"
              rel="noreferrer"
            >
              CDSCO
            </a>
            <a
              className="link"
              href="https://www.accessdata.fda.gov/scripts/cder/daf/"
              target="_blank"
              rel="noreferrer"
            >
              Drugs@FDA
            </a>
          </div>
        </details>
      )}
      <Research
        name={[p.name, p.composition, p.pack].filter(Boolean).join(" ")}
      />
      <div>
        <h3>Search online</h3>
        <small>Search links only · no confirmed stock</small>
        <div className="actions mt-2">
          {[
            ["Tata 1mg", "https://www.1mg.com/search/all?name="],
            ["PharmEasy", "https://pharmeasy.in/search/all?name="],
            ["Netmeds", "https://www.netmeds.com/products?q="],
            ["Apollo", "https://www.apollopharmacy.in/search-medicines/"],
          ].map(([n, url]) => (
            <a
              key={n}
              href={url + q}
              className="link"
              target="_blank"
              rel="noreferrer"
            >
              {n} ↗
            </a>
          ))}
        </div>
      </div>
      <Nearby offers={p.offers} />
      <ReportProduct name={p.name} />
    </div>
  );
}
