import { useEffect, useState } from "react";
import { ChevronDown, ExternalLink, Flag, Globe, LocateFixed, MapPin, RefreshCw, Search } from "lucide-react";
import { api, form, money, useApp, useLoad } from "./api";
import SourceBadge from "./SourceBadge";
import DynamicLoader from "./components/common/DynamicLoader";

const Card = ({ icon: Icon, title, children }) => (
  <section className="pd-card stack">
    <h3 className="pd-title"><Icon size={20} aria-hidden="true" />{title}</h3>
    {children}
  </section>
);

export const Accordion = ({ title, children }) => (
  <details className="pd-card pd-acc">
    <summary><span>{title}</span><ChevronDown size={18} aria-hidden="true" /></summary>
    <div className="stack mt-3">{children}</div>
  </details>
);

export function Research({ name }) {
  const [state, set] = useState(null),
    [retry, again] = useState(0);
  useEffect(() => {
    let live = true;
    set(null);
    api("/products/research", { name })
      .then((r) => live && set(r))
      .catch(() => live && set({ status: "unavailable", facts: [], sources: [] }));
    return () => { live = false; };
  }, [name, retry]);
  return (
    <Card icon={Globe} title="Additional sources">
      {!state ? (
        <DynamicLoader mode="search" size="inline" />
      ) : state.status === "unavailable" ? (
        <p role="status" className="pd-pill">
          Showing local catalogue data · Live web check unavailable
          <button type="button" className="pd-refresh" aria-label="Refresh live web check" onClick={() => again(retry + 1)}><RefreshCw size={16} /></button>
        </p>
      ) : (
        <>
          {!state.facts.length && <p role="status">{state.message || "No additional sourced details found."}</p>}
          {state.facts.map((x, i) => <div key={i}><b>{x.field}</b><p>{x.value}</p></div>)}
          {state.facts.length > 0 && <div><SourceBadge live /></div>}
          <div className="pd-pills">
            {state.sources.map((s) => (
              <a key={s.url} className="pd-chip" href={s.url} target="_blank" rel="noreferrer">{s.title}<ExternalLink size={14} /></a>
            ))}
          </div>
          {state.suggestions && <iframe className="w-full" sandbox="allow-popups allow-popups-to-escape-sandbox" title="Google Search" srcDoc={state.suggestions} />}
          <small>Confirm current prices, product labels and availability directly with the seller.</small>
        </>
      )}
    </Card>
  );
}

const SELLERS = [
  ["Tata 1mg", "https://www.1mg.com/search/all?name="],
  ["PharmEasy", "https://pharmeasy.in/search/all?name="],
  ["Netmeds", "https://www.netmeds.com/products?q="],
  ["Apollo", "https://www.apollopharmacy.in/search-medicines/"],
];
export const SearchOnline = ({ query }) => (
  <Card icon={Search} title="Search online">
    <span className="pd-note">External search · confirm stock on site</span>
    <div className="pd-pills">
      {SELLERS.map(([n, url]) => (
        <a key={n} className="pd-chip" href={url + query} target="_blank" rel="noreferrer">{n}<ExternalLink size={14} /></a>
      ))}
    </div>
  </Card>
);

const PIN = /^[1-9][0-9]{5}$/;
export const validArea = (v) => {
  const s = v.trim();
  return /^\d+$/.test(s) ? PIN.test(s) : s.length >= 3 && /^[\p{L}][\p{L}\p{M}\d .,'-]*$/u.test(s);
};

export function Nearby({ offers = [] }) {
  const { user } = useApp();
  const saved = user?.preferences?.pin || user?.defaultPin || "";
  const [q, set] = useState(saved),
    [params, search] = useState(validArea(saved) ? "q=" + encodeURIComponent(saved) : ""),
    [touched, touch] = useState(false);
  const { data, error } = useLoad(params ? "/pharmacies/nearby?" + params : null);
  const ok = validArea(q);
  const invalid = q !== "" && !ok && (touched || q.length >= 6);
  return (
    <Card icon={MapPin} title="Nearby Jan Aushadhi stores">
      <form className="pd-join" noValidate onSubmit={(e) => { e.preventDefault(); touch(true); if (ok) search("q=" + encodeURIComponent(q.trim())); }}>
        <input
          aria-label="Area"
          aria-invalid={invalid}
          placeholder="PIN code, city or locality"
          inputMode="text"
          maxLength={/^\d+$/.test(q) ? 6 : 60}
          value={q}
          onBlur={() => touch(true)}
          onChange={(e) => { const v = e.target.value; set(/^\d/.test(v) ? v.replace(/\s/g, "").slice(0, 6) : v); touch(false); }}
        />
        <button className="btn" disabled={!ok}>Find Stores</button>
      </form>
      {invalid && <p role="alert" className="pd-error">Please enter a valid 6-digit Indian PIN code (e.g., 411005) or a city/locality name.</p>}
      <div className="pd-pills">
        {PIN.test(saved) && <button type="button" className="pd-chip" onClick={() => { set(saved); search("q=" + saved); }}>Use my PIN ({saved})</button>}
        {navigator.geolocation && (
          <button type="button" className="pd-chip" onClick={() => navigator.geolocation.getCurrentPosition(
            ({ coords }) => search("lat=" + coords.latitude.toFixed(2) + "&lng=" + coords.longitude.toFixed(2)),
            () => alert("Use a PIN code instead."),
          )}><LocateFixed size={14} />Use my location</button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {offers.filter((o) => o.pin && o.pin === q.trim()).map((o) => (
        <div key={o.key} className="pd-store">
          <b>{o.name} · {money(o.price)} for {o.count} {o.unit}</b>
          <small>{o.pin} · {o.source} · {o.date} · Confirm availability</small>
        </div>
      ))}
      {data && (
        <>
          <small>Directory dated {data.date}. Distances are approximate.</small>
          {data.match === "district" && <p>No store is listed at this PIN. These share its first three digits, so they are in the same postal area but may not be close.</p>}
          {!data.stores.length && <p>No listed store found. <a className="link" href={data.locator} target="_blank" rel="noreferrer">Check the official PMBJP site</a> and choose its store locator.</p>}
          {data.stores.slice(0, 5).map((s) => (
            <div key={s.code} className="pd-store">
              <div className="pd-pills"><b>{s.city}</b><span className="pd-badge">{s.pin}</span><span className="pd-note">Call store to confirm stock</span></div>
              <small>{s.address}</small>
              <a className="link" target="_blank" rel="noreferrer" href={"https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent("Jan Aushadhi " + s.address)}>
                Directions{s.km != null && " · ~" + s.km + " km"}
              </a>
            </div>
          ))}
        </>
      )}
    </Card>
  );
}

export function ReportProduct({ name }) {
  const { notify } = useApp();
  return (
    <Accordion title={<><Flag size={16} aria-hidden="true" /> Report a problem or request a product</>}>
      <form className="stack" onSubmit={async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        try {
          await api("/products/report", { name, ...form(e) });
          f.reset();
          notify("Sent for catalogue review.");
        } catch (err) { notify(err.message); }
      }}>
        <input name="note" aria-label="Problem details" required maxLength={600} placeholder="Product details only, no personal information" />
        <button className="secondary">Submit for review</button>
      </form>
    </Accordion>
  );
}
