import { useEffect, useState } from "react";
import { api, money } from "./api";
import DynamicLoader from "./components/common/DynamicLoader";
import SourceBadge from "./SourceBadge";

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
  // Catalogue records and web results are shown in separate cards, never mixed.
  return (
    <section className="stack">
      {local?.primary && <Group data={local} />}
      {busy && <DynamicLoader mode="search" size="inline" />}
      {message && <p role="status">{message}{local?.primary && " Showing BillLens records."}</p>}
      {live && (
        <Group data={live} live>
          <small>Checked {live.checkedAt.slice(0, 10)}. Not saved by BillLens. Confirm the price on the pack and ask a doctor or pharmacist before switching.</small>
          <ul>{live.sources.map((s, i) => <li key={i}><a className="link" href={s.url} target="_blank" rel="noreferrer">{s.title}</a></li>)}</ul>
          {live.suggestions && <iframe title="Google Search suggestions" sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={'<base target="_blank">' + live.suggestions} style={{ width: "100%", height: 70, border: 0 }} />}
        </Group>
      )}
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
        <div className="table-wrap">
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
