import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, money } from "./api";
import SourceBadge from "./SourceBadge";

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
export default function LivePrices({ query, onBusy = () => {} }) {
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
        if (group.needsLive && !imported?.results.length) await lookup(() => on);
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
  // Catalogue records and web results are shown in separate cards, never mixed.
  return (
    <section className="stack">
      {snapshots?.results.length > 0 && (
        <article>
          <h3>Imported price lists</h3>
          {[...snapshots.results, ...snapshots.generics.map((g) => ({ ...g, generic: true }))].map((r) => (
            <p key={r.key + (r.generic ? "g" : "")}>
              <b>{r.name}</b> · {money(r.mrp)} {r.pack && "for " + r.pack}
              <br />
              <small>{r.generic && "Jan Aushadhi generic equivalent · "}{r.trustLevel === "verified_official" ? (r.ceiling ? "Official ceiling price" : "Official list") : r.trustLevel === "secondary_compiled" ? "Compiled list, not cross-checked" : "Catalogue snapshot (dated)"} · {r.source} · {r.date}</small>
            </p>
          ))}
        </article>
      )}
      {busy === "web" && (
        <p role="status" className="status-pill">
          <span className="spinner" aria-hidden="true" />
          Checking live web prices...
        </p>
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
      {(live?.corrected || local?.suggestion) && (
        <p role="status" className="notice">
          {live?.corrected ? (
            <>Showing web results for <b>{live.corrected}</b> (you typed “{live.typed}”). Check this is the medicine you meant. <Link className="link" to={"/check-price/results?q=" + encodeURIComponent(live.corrected)}>See BillLens records for {live.corrected}</Link></>
          ) : (
            <>Did you mean <Link className="link" to={"/check-price/results?q=" + encodeURIComponent(local.suggestion)}>{local.suggestion}</Link>?</>
          )}
        </p>
      )}
      {live?.unconfirmed && <Unconfirmed data={live} />}
      {live?.primary && (
        <Group data={live} live>
          <small>Checked {live.checkedAt.slice(0, 10)}. Not saved by BillLens. Confirm the price on the pack and ask a doctor or pharmacist before switching.</small>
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
function Unconfirmed({ data }) {
  const { low, high } = data.range;
  return (
    <article aria-label="Unconfirmed web prices">
      <span className="badge quality">Unconfirmed live estimate</span>
      <h2>{low === high ? money(low) : money(low) + " – " + money(high)}</h2>
      <p><b>Live estimate — pack sizes vary</b></p>
      <p>These prices were printed on the pages below, but BillLens could not match them to an exact strength and pack. Open a page and check before relying on a figure.</p>
      <ul>
        {data.mentions.map((m) => (
          <li key={m.url}>
            <a className="link" href={m.url} target="_blank" rel="noreferrer">{m.title} ↗</a> · {money(m.price)}
          </li>
        ))}
      </ul>
      <small>Checked {data.checkedAt.slice(0, 10)}. Not saved by BillLens.</small>
    </article>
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
