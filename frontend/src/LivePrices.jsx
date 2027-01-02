import { text } from "./i18n/text";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, money } from "./api";
import SourceBadge from "./SourceBadge";
import ItemThumbnail from "./components/common/ItemThumbnail";
import ProductDetailDrawer from "./components/common/ProductDetailDrawer";

const price = (r) => (r.mrp ? money(r.mrp) + (r.old ? " (old listed price)" : "") : "Not available");
const unit = (r) => (r.perUnit ? money(r.perUnit) + " per unit" : "—");
const PHARMACIES = [
  ["1mg", "https://www.1mg.com/search/all?name="],
  ["PharmEasy", "https://pharmeasy.in/search/all?name="],
  ["Netmeds", "https://www.netmeds.com/products?q="],
  ["Apollo", "https://www.apollopharmacy.in/search-medicines/"],
];

// Catalogue records come first. The web is asked only when nothing current is
// listed, or when the person asks for it.
export default function LivePrices({ query, onBusy = () => {}, onLinks = () => {} }) {
  const [local, setLocal] = useState();
  const [snapshots, setSnapshots] = useState();
  const [live, setLive] = useState();
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const lookup = async (on = () => true) => {
    setBusy("web");
    setMessage("");
    try {
      const result = await api("/products/live", { name: query });
      if (on()) result.message ? setMessage(result.message) : setLive(result);
    } catch (e) {
      if (on()) setMessage(e.message);
    } finally {
      if (on()) setBusy("");
    }
  };
  useEffect(() => {
    let on = true;
    (async () => {
      setBusy("local");
      try {
        const group = await api("/products/alternatives?q=" + encodeURIComponent(query));
        if (!on) return;
        setLocal(group);
        const imported = await api("/products/snapshots?q=" + encodeURIComponent(query)).catch(() => null);
        if (!on) return;
        setSnapshots(imported);
        // A respelt match is a guess, so the web is still asked about the typed name.
        if (group.needsLive && (!imported?.results.length || imported.corrected)) await lookup(() => on);
        else setBusy("");
      } catch {
        if (on) {
          setMessage("Price lookup is temporarily unavailable.");
          setBusy("");
        }
      }
    })();
    return () => { on = false; };
  }, [query]);
  useEffect(() => {
    onBusy(!!busy);
  }, [busy]);
  // The page below does not list again what is already linked here.
  useEffect(() => {
    onLinks({ urls: ((live?.unconfirmed ? live.cards : live?.sources) || []).map((x) => x.url), cards: live?.cards?.length || 0 });
  }, [live]);
  // Catalogue records and web results are shown in separate cards, never mixed.
  return (
    <section className="stack">
      {snapshots?.corrected && (
        <p role="status" className="warn">
          {`Showing results for “${snapshots.corrected}” instead of “${snapshots.typed}”. Check that this is the medicine you meant.`}
        </p>
      )}
      {snapshots?.didYouMean?.length > 0 && (
        <p role="status" className="notice">
          <span>Did you mean one of these?</span>{" "}
          {snapshots.didYouMean.map((q) => (
            <Link key={q} className="link mr-3" data-no-translate to={"/check-price/results?q=" + encodeURIComponent(q)}>{q}</Link>
          ))}
        </p>
      )}
      {snapshots?.results.length > 0 && (
        <article>
          <h3>Imported price lists</h3>
          {[...snapshots.results, ...snapshots.generics.map((g) => ({ ...g, generic: true }))].map((r) => (
            <p key={r.key + (r.generic ? "g" : "")}>
              <b>{r.name}</b> · {money(r.mrp)} {r.pack && `for ${r.pack}`}
              <br />
              <small>{r.generic && "Jan Aushadhi generic equivalent · "}{r.trustLevel === "verified_official" ? (r.ceiling ? "Official ceiling price" : "Official list") : r.trustLevel === "secondary_compiled" ? "Compiled list, not cross-checked" : "Catalogue snapshot (dated) · may be out of date, confirm on the pack"} · {r.source} · {r.date}</small>
            </p>
          ))}
        </article>
      )}
      {busy === "web" && (
        <div className="stack">
          <p role="status" className="status-pill">
            <span className="spinner" aria-hidden="true" />
            Checking live web prices...
          </p>
          <div className="live-grid" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="live-card">
                <div className="flex items-start justify-between gap-2">
                  <div className="skeleton h-5 w-24" />
                  <div className="skeleton h-12 w-12" />
                </div>
                <div className="skeleton h-6 w-3/4" />
                <div className="skeleton h-10 w-full" />
                <div className="flex items-center justify-between gap-2 mt-2">
                  <div className="skeleton h-6 w-16" />
                  <div className="skeleton h-9 w-28" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {message && (
        <div role="status" className="warn">
          {message}
          {local?.primary && " Showing BillLens records."}
          <div className="actions mt-2">
            <span>Check a pharmacy:</span>
            {PHARMACIES.map(([n, url]) => (
              <a key={n} className="link" href={url + encodeURIComponent(query)} target="_blank" rel="noreferrer">
                {n} ↗
              </a>
            ))}
          </div>
        </div>
      )}
      {(live?.corrected || (local?.suggestion && local.suggestion.toLowerCase() !== snapshots?.corrected)) && (
        <p role="status" className="notice">
          {live?.corrected ? (
            <>Showing web results for <b>{live.corrected}</b>{` (you typed “${text(live.typed)}”). Check this is the medicine you meant. `}<Link className="link" to={"/check-price/results?q=" + encodeURIComponent(live.corrected)}>{`See BillLens records for ${text(live.corrected)}`}</Link></>
          ) : (
            <>Did you mean <Link className="link" to={"/check-price/results?q=" + encodeURIComponent(local.suggestion)}>{local.suggestion}</Link>?</>
          )}
        </p>
      )}
      {live?.unconfirmed && <Listings data={live} />}
      {live?.primary && (
        <Group data={live} live>
          <small>{`Checked ${text(live.checkedAt.slice(0, 10))}. Not saved by BillLens. Confirm the price on the pack and ask a doctor or pharmacist before switching.`}</small>
          <ul>{live.sources.map((s, i) => <li key={i}><a className="link" href={s.url} target="_blank" rel="noreferrer">{s.title}</a></li>)}</ul>
          {live.suggestions && <iframe title="Google Search suggestions" sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={'<base target="_blank">' + live.suggestions} style={{ width: "100%", height: 70, border: 0 }} />}
        </Group>
      )}
      {local?.primary && !local.needsLive && !live && !busy && (
        <div>
          <button type="button" className="secondary" onClick={() => lookup()}>
            Check live web price
          </button>
        </div>
      )}
    </section>
  );
}

// Prices read straight off listing pages: pack and strength were not checked.
function Listings({ data }) {
  const [activeCard, setActiveCard] = useState(null);
  const cards = data.cards || [];
  const priced = cards.filter((c) => c.pricePaise);
  const prices = priced.map((c) => c.pricePaise / 100);
  const low = Math.min(...prices), high = Math.max(...prices);
  return (
    <section aria-label="Live web prices" className="stack">
      {priced.length > 1 && (
        <p className="price-range">
          {low === high
            ? `Found ${cards.length} live listings · ${money(low)} (pack sizes vary)`
            : `Found ${cards.length} live listings · ${money(low)} – ${money(high)} (pack sizes vary)`}
        </p>
      )}
      <div className="live-grid">
        {cards.map((c) => (
          <article
            key={c.url}
            className="live-card live-card-clickable"
            role="button"
            tabIndex={0}
            onClick={() => setActiveCard(c)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setActiveCard(c);
              }
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="badge medium normal-case">Live web price</span>
              <ItemThumbnail form={c.dosageForm} type={c.dosageForm} imageUrl={c.imageUrl} alt={c.cleanTitle} />
            </div>
            <h3 className="clamp-2" title={c.cleanTitle} data-no-translate>{c.cleanTitle}</h3>
            <div>
              {(c.packSize || c.dosageForm) && (
                <span className="badge normal-case" data-no-translate>
                  {[c.packSize, c.packSize.includes(c.dosageForm.toLowerCase().replace(/s$/, "")) ? "" : c.dosageForm].filter(Boolean).join(" ")}
                </span>
              )}
              {c.details && <p className="clamp-2" data-no-translate>{c.details}</p>}
            </div>
            <div className="live-foot">
              {c.displayPrice ? <b>{c.displayPrice}</b> : <small>No clear price</small>}
              <div className="flex items-center gap-2 ml-auto">
                <span className="link text-xs">View details</span>
                <a
                  className="secondary"
                  href={c.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span>{c.canBuy ? `Buy on ${c.merchantName}` : `View on ${c.merchantName}`}</span>
                  <span aria-hidden="true">↗</span>
                </a>
              </div>
            </div>
          </article>
        ))}
      </div>
      <small>Prices fetched from pharmacy listings — confirm pack size & MRP on seller page</small>
      <small>{`Checked ${text(data.checkedAt.slice(0, 10))}. Not saved by BillLens.`}</small>
      {activeCard && <ProductDetailDrawer card={activeCard} onClose={() => setActiveCard(null)} />}
    </section>
  );
}

function Group({ data, live, children }) {
  const { primary, alternatives } = data;
  return (
    <article aria-label={live ? "Live lookup result" : "Catalogue result"}>
      <div><SourceBadge item={primary} live={live} /></div>
      <h2>{primary.name}</h2>
      <p>{[primary.composition, primary.manufacturer, primary.pack].filter(Boolean).join(" · ")}</p>
      <p><b>{price(primary)}</b> · {unit(primary)}</p>
      <h3>Same Composition Alternatives in India</h3>
      {alternatives.length ? (
        <div className="scroll">
          <table>
            <thead><tr><th>Medicine</th><th>Type</th><th>MRP per pack</th><th>Per unit</th></tr></thead>
            <tbody>
              {alternatives.map((r) => (
                <tr key={r.key}>
                  <td>{r.name}<br /><small>{[r.manufacturer, r.pack].filter(Boolean).join(" · ")}</small>{!live && <><br /><SourceBadge item={r} /></>}</td>
                  <td>{r.jan ? "Jan Aushadhi" : "Branded"}</td>
                  <td>{price(r)}</td>
                  <td>{unit(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p>No alternative with exactly the same composition was found.</p>}
      {children}
    </article>
  );
}
