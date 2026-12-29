import { useEffect, useState } from "react";
import { api, money } from "./api";
import DynamicLoader from "./components/common/DynamicLoader";

const price = (r) => (r.mrp ? money(r.mrp) + (r.old ? " (old listed price)" : "") : "Not available");
const unit = (r) => (r.perUnit ? money(r.perUnit) + " per unit" : "—");

export default function LivePrices({ query }) {
  const [local, setLocal] = useState();
  const [live, setLive] = useState();
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let on = true;
    (async () => {
      try {
        const group = await api("/products/alternatives?q=" + encodeURIComponent(query));
        if (!on) return;
        setLocal(group);
        if (group.needsLive) {
          const result = await api("/products/live", { name: query });
          if (on) result.message ? setMessage(result.message) : setLive(result);
        }
      } catch {
        if (on) setMessage("Live price lookup is temporarily unavailable.");
      } finally {
        if (on) setBusy(false);
      }
    })();
    return () => { on = false; };
  }, [query]);
  const primary = live?.primary || local?.primary;
  const rows = [...(live?.alternatives || []), ...(local?.alternatives || [])];
  return (
    <section className="stack">
      {busy && <DynamicLoader mode="search" size="inline" />}
      {message && <p role="status">{message}{primary && " Showing BillLens records."}</p>}
      {primary && (
        <article>
          <h2>{primary.name}</h2>
          <p>{[primary.composition, primary.manufacturer, primary.pack].filter(Boolean).join(" · ")}</p>
          <p><b>{price(primary)}</b> · {unit(primary)}{primary.live && " · Web-reported, not verified"}</p>
          <h3>Same Composition Alternatives in India</h3>
          {rows.length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Medicine</th><th>Type</th><th>MRP per pack</th><th>Per unit</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.key}>
                      <td>{r.name}<br /><small>{[r.manufacturer, r.pack].filter(Boolean).join(" · ")}{r.live && " · web-reported"}</small></td>
                      <td>{r.jan ? "Jan Aushadhi" : "Branded"}</td>
                      <td>{price(r)}</td>
                      <td>{unit(r)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p>No alternative with exactly the same composition was found.</p>}
          {live && (
            <>
              <small>Checked {live.checkedAt.slice(0, 10)}. Confirm the price on the pack and ask a doctor or pharmacist before switching.</small>
              <ul>{live.sources.map((s, i) => <li key={i}><a className="link" href={s.url} target="_blank" rel="noreferrer">{s.title}</a></li>)}</ul>
              {live.suggestions && <iframe title="Google Search suggestions" sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={'<base target="_blank">' + live.suggestions} style={{ width: "100%", height: 70, border: 0 }} />}
            </>
          )}
        </article>
      )}
    </section>
  );
}
