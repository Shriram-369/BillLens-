import { text } from "./i18n/text";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw, Trash2 } from "lucide-react";
import DropZone, { Thumb } from "./Upload";
import { api, fileData, money } from "./api";
import AiConsent, { consentHeader, useConsent } from "./AiConsent";

const WHEN = ["morning", "afternoon", "night", "bedtime"];
const CODES = { OD: 1, BD: 2, BID: 2, TDS: 3, TID: 3, QID: 4, HS: 1 };
const list = (a) => (a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a.at(-1) : a[0]);

export function plain(l) {
  const code = Object.keys(CODES).find((c) => new RegExp(`\\b${c}\\b`, "i").test(l.timing));
  const parts = l.dose ? l.dose.split("-").map((d) => (d.trim() === "½" ? 0.5 : Number(d))) : [];
  const perDay = /sos/i.test(l.timing) ? 0 : parts.reduce((a, b) => a + b, 0) || CODES[code] || 0;
  const unit = /cap/i.test(l.form) ? "capsule" : /tab/i.test(l.form + " " + (l.product || "")) ? "tablet" : "";
  const food = /after (food|meal)/i.test(l.timing || "") ? " after food" : /before (food|meal)/i.test(l.timing || "") ? " before food" : "";
  const times = parts.map((n, i) => n && `${n === 0.5 ? "half" : n} in the ${parts.length === 3 && i === 2 ? "night" : WHEN[i]}`).filter(Boolean);
  const how = /sos/i.test(l.timing) ? "Take only when needed, as your doctor advised"
    : times.length ? `Take ${list(times)}`
    : perDay ? (code === "HS" ? "Take once at bedtime" : perDay > 1 ? `Take ${perDay} times a day` : "Take once a day")
    : "";
  // Nothing is said when the prescription gives no frequency.
  return { perDay, unit, text: how && how + food };
}
const packSize = (l) => l.choices?.find((c) => c.key === l.key)?.count || null;
// What the local records say a row costs. A missing or zero figure is no price.
const localValue = (c) => {
  if (!c) return null;
  if (c.cost > 0 && c.trust) return { amount: c.cost, note: (c.ceiling ? "Official ceiling price, before tax" : c.jan ? "Jan Aushadhi" : c.trust === "Verified Official" ? "Official price" : "Snapshot price") + (c.date ? " · " + c.date : ""), old: c.old };
  if (c.cost > 0) return { amount: c.cost, note: c.jan ? "Jan Aushadhi" : "Listed price" };
  if (c.generic > 0) return { amount: c.generic, note: "Jan Aushadhi equivalent" };
  if (c.branded > 0) return { amount: c.branded, note: c.brandedOld ? "Old listed price" : "Listed price", old: c.brandedOld };
  return null;
};
// The web is asked for any row with no priced local record: none is selected,
// or the selected one has no price. `c` is the selected record's quote.
const needsWeb = (l, c) => {
  if (l.type === "Lab/Test") return false;
  if (l.key) return c?.key === l.key && !localValue(c);
  return true;
};
const webOf = (l, c) => (needsWeb(l, c) && l.web?.price ? l.web : null);
const fromDays = (l) => {
  const { perDay, unit } = plain(l);
  return !l.asNeeded && unit && perDay && l.days ? Math.ceil(perDay * l.days) : null;
};
// A priced row with no count of its own is priced as one pack.
const assumedPack = (l, c) => l.type !== "Lab/Test" && (!!l.key || !!webOf(l, c)) && !l.quantity && !fromDays(l);
const quantityOf = (l, c) => {
  if (l.type === "Lab/Test") return null;
  if (l.quantity || fromDays(l)) return l.quantity || fromDays(l);
  return assumedPack(l, c) ? (webOf(l, c) ? webOf(l, c).units : packSize(l)) || 1 : null;
};
// "PO" is prescription shorthand for a medicine swallowed.
const route = (s) => String(s || "").replace(/\b(p\.o\.|po\b)/gi, "Oral");
const STRENGTH = /\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)(?![a-z])/gi;
const READING = ["Reading document pages...", "Checking line items...", "Preparing summary..."];

function Reading({ file, progress }) {
  const [step, set] = useState(0);
  const uploading = progress != null && progress < 100;
  useEffect(() => {
    if (uploading) return;
    set(0);
    const t = setInterval(() => set((n) => Math.min(n + 1, READING.length - 1)), 1500);
    return () => clearInterval(t);
  }, [uploading]);
  return (
    <article className="reading">
      <Thumb file={file} />
      <div className="grow min-w-0">
        <b className="block break-all">{file.name}</b>
        <p role="status">
          {uploading ? `Uploading ${progress}%` : READING[step]}
        </p>
        {uploading ? (
          <div className="bar" role="progressbar" aria-label="Upload progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow={progress}>
            <i style={{ width: progress + "%" }} />
          </div>
        ) : (
          <div className="bar bar-busy" aria-hidden="true"><i /></div>
        )}
      </div>
    </article>
  );
}

// Kept for this tab only, so leaving the page does not lose edited rows.
const STORE = "billlens.prescription";
const restore = () => {
  try {
    return JSON.parse(sessionStorage.getItem(STORE)) || null;
  } catch {
    return null;
  }
};

export default function Prescription() {
  const [saved] = useState(restore);
  const [file, setFile] = useState(saved ? { name: saved.name } : null),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState(null),
    [data, setData] = useState(saved?.data),
    [rows, setRows] = useState(saved?.rows || []),
    [prices, setPrices] = useState({}),
    [working, setWorking] = useState(null),
    [searching, setSearching] = useState([]),
    [error, setError] = useState("");
  const consent = useConsent();
  const latest = useRef(0),
    next = useRef(Math.max(-1, ...(saved?.rows || []).map((r) => r.id)) + 1);
  useEffect(() => {
    try {
      if (data) sessionStorage.setItem(STORE, JSON.stringify({ name: file?.name, data: { method: data.method }, rows }));
      else sessionStorage.removeItem(STORE);
    } catch {
      // Private browsing can block storage; the page still works.
    }
  }, [data, rows]);

  // Every row is priced for its quantity, or for one unit when none is known.
  const price = (current) => {
    const wanted = current.filter((r) => r.key).map((r) => ({ id: r.id, key: r.key, quantity: quantityOf(r) || 1 }));
    const run = ++latest.current;
    if (!wanted.length) return setPrices({});
    api("/prescriptions/estimate", { lines: wanted.map(({ key, quantity }) => ({ key, quantity })) })
      .then((r) => run === latest.current && setPrices(Object.fromEntries(wanted.map((x, n) => [x.id, r.lines[n]]))))
      .catch((e) => run === latest.current && setError(e.message));
  };
  const commit = (current) => {
    setRows(current);
    price(current);
  };
  const patch = (id, change) => commit(rows.map((r) => (r.id === id ? { ...r, ...change } : r)));

  useEffect(() => {
    if (saved) price(saved.rows);
  }, []);

  // Rows the local records cannot price are looked up online, two at a time.
  const asked = useRef(new Set());
  useEffect(() => {
    for (const r of rows) {
      if (asked.current.size >= 2) break;
      const tag = r.id + "|" + r.name;
      if (r.web !== undefined || !needsWeb(r, prices[r.id]) || asked.current.has(tag)) continue;
      asked.current.add(tag);
      setSearching((s) => [...s, r.id]);
      const done = (web) => {
        asked.current.delete(tag);
        setSearching((s) => s.filter((id) => id !== r.id));
        setRows((current) => current.map((x) => (x.id === r.id && x.name === r.name ? { ...x, web } : x)));
      };
      api("/prescriptions/live", { name: r.name, strength: r.strength || "", form: r.form || r.dosageForm || "", type: r.type })
        .then((res) => done(res.found || { none: true, message: res.message || "", off: res.off }))
        .catch((e) => done({ none: true, message: e.message }));
    }
  }, [rows, prices]);

  async function scan([f]) {
    setFile(f);
    setData(undefined);
    setError("");
    setBusy(true);
    setProgress(0);
    try {
      const result = await api("/prescriptions/scan", fileData(f), "post", {
        ...consentHeader(consent.agreed),
        onUploadProgress: (p) => {
          const pct = Math.round((p.loaded * 100) / (p.total || p.loaded || 1));
          setProgress(p.total && p.loaded >= p.total ? 100 : Math.min(99, pct));
        },
      });
      setProgress(100);
      setData(result);
      commit(result.lines.map((l) => ({ ...l, id: next.current++, draft: l.corrected || l.name, product: l.choices.find((c) => c.key === l.key)?.name })));
    } catch (e) {
      setError(e.message);
      setFile(null);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }
  async function rematch(row, change = {}) {
    const name = (change.draft ?? row.draft).trim();
    if (name.length < 2) return;
    setWorking(row.id);
    setError("");
    try {
      const strength = (name.match(STRENGTH) || []).join(" + ") || row.strength || "";
      const found = await api("/prescriptions/match", { name, strength, form: row.form || "", dose: row.dose || "", type: change.type });
      setRows((current) => {
        const updated = current.map((r) =>
          r.id === row.id ? { ...r, ...change, ...found, name: found.name || name, strength, draft: found.corrected || found.name || name, unclear: false, product: found.choices.find((c) => c.key === found.key)?.name, quantity: r.quantity, web: undefined } : r,
        );
        price(updated);
        return updated;
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setWorking(null);
    }
  }

  if (busy) return <Reading file={file} progress={progress} />;
  if (!data)
    return (
      <div className="stack">
        <DropZone onFiles={scan} accept="image/jpeg,image/png,image/webp,application/pdf" label="Drop your prescription here, or browse" hint="JPG, PNG, WebP, PDF" disabled={consent.blocked} />
        <AiConsent agreed={consent.agreed} onChange={consent.set} />
        {error && <p role="alert">{error}</p>}
      </div>
    );

  // What one row costs, and where that figure comes from.
  const value = (r) => {
    const web = webOf(r, prices[r.id]);
    if (web) {
      const packs = web.units ? Math.ceil(quantityOf(r, prices[r.id]) / web.units) : 1;
      const times = (n) => Math.round(n * 100 * packs) / 100;
      return {
        amount: times(web.price),
        high: times(web.high || web.price),
        web,
        note: web.units ? `${packs} × ${web.units}` : web.high > web.price ? "Price of one pack · pack sizes vary" : "Pack size not stated — one pack shown",
      };
    }
    return localValue(prices[r.id]);
  };
  const counted = rows.filter((r) => quantityOf(r, prices[r.id])).map(value).filter(Boolean);
  const sum = (pick) => counted.reduce((n, v) => n + Math.round(pick(v) * 100), 0) / 100;
  const total = sum((v) => v.amount), upper = sum((v) => v.high || v.amount);
  const span = (low, high) => (high > low ? `${money(low)} – ${money(high)}` : money(low));
  const unpriced = rows.length - counted.length;

  return (
    <div className="stack">
      <div className="reading">
        {file instanceof Blob && <Thumb file={file} />}
        <span className="grow min-w-0">
          <b className="block break-all">{file.name}</b>
          <small>{data.method}</small>
        </span>
        <button type="button" className="secondary" onClick={() => { setData(undefined); setFile(null); commit([]); }}>
          Clear / Start Over
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!rows.length ? (
        <p role="status">No medicines or supplies could be read. Try a clearer, well-lit photo.</p>
      ) : (
        <>
          <section className="estimate-total" aria-label="Total estimated cost">
            <small>Total Estimated Cost</small>
            <strong className="tabular-nums">{counted.length ? span(total, upper) : "Not available"}</strong>
            <small>
              {`${text(counted.length)} of ${text(rows.length)} items priced · ${text(unpriced)} unpriced${text(counted.some((v) => v.old) && " · includes old listed prices")}`}
            </small>
            {counted.some((v) => v.web) && <small>Includes live web prices — confirm on the seller page.</small>}
          </section>
          <div className="table-card">
            <table className="audit-table rx-table">
              <thead>
                <tr>
                  <th>Item Name (editable)</th>
                  <th>Type</th>
                  <th>Dosage / Duration</th>
                  <th>Qty</th>
                  <th>Matched Reference</th>
                  <th>Estimated Price (₹)</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const q = quantityOf(r, prices[r.id]),
                    v = value(r),
                    label = r.name;
                  return (
                    <tr key={r.id}>
                      <td data-label="Item">
                        <input
                          aria-label={"Item name for " + label}
                          value={r.draft}
                          onChange={(e) => setRows(rows.map((x) => (x.id === r.id ? { ...x, draft: e.target.value } : x)))}
                          onKeyDown={(e) => e.key === "Enter" && rematch(r)}
                        />
                        {(r.strength || r.dosageForm) && <small>{[r.strength, r.dosageForm].filter(Boolean).join(" · ")}</small>}
                        {r.composition && <small>{r.composition}{r.compositionSource === "inferred" ? " (inferred from the name)" : ""}</small>}
                        {r.corrected && <small>Spelling corrected</small>}
                        {r.readAs && <small>{`Read as “${text(r.readAs)}” — edit the name if that is wrong.`}</small>}
                        {(r.unclear || r.confidence === "low") && <span className="badge medium">Hard to read · check with pharmacist</span>}
                      </td>
                      <td data-label="Type">
                        <select aria-label={"Type of " + label} value={r.type} onChange={(e) => (e.target.value === "Lab/Test" ? patch(r.id, { type: "Lab/Test", key: "" }) : rematch(r, { type: e.target.value }))}>
                          <option value="Medicine">Medicine</option>
                          <option value="Supply">Supply</option>
                          <option value="Lab/Test">Lab/Test</option>
                        </select>
                      </td>
                      <td data-label="Dosage">
                        {r.type === "Medicine" && (
                          <div className="rx-dose">
                            <input aria-label={"Frequency of " + label} placeholder="1-0-1 or BD" value={route(r.dose || r.frequency)} onChange={(e) => patch(r.id, { dose: e.target.value, frequency: e.target.value, timing: r.timing, asNeeded: /sos|prn/i.test(e.target.value), quantity: null })} />
                            <input type="number" min="1" max="365" aria-label={"Days for " + label} placeholder="Days" value={r.days ?? ""} onChange={(e) => patch(r.id, { days: Math.min(365, Math.floor(+e.target.value)) || null, quantity: null })} />
                          </div>
                        )}
                        {[r.timing, r.notes].filter(Boolean).length > 0 && <small>{[r.timing, r.notes].filter(Boolean).map(route).join(" · ")}</small>}
                      </td>
                      <td data-label="Qty">
                        <input
                          className="qty"
                          type="number"
                          min="1"
                          max="10000"
                          placeholder="Qty"
                          aria-label={"Quantity of " + label}
                          value={q ?? ""}
                          onChange={(e) => patch(r.id, { quantity: Math.min(10000, Math.floor(+e.target.value)) || null, qtySource: "manual" })}
                        />
                        {assumedPack(r, prices[r.id]) ? <small>1 pack assumed — edit qty</small> : q && <small>{r.quantity && r.qtySource !== "calculated" ? (r.qtySource === "manual" ? "Entered by you" : "As written") : "Calculated"}</small>}
                      </td>
                      <td data-label="Reference">
                        <select
                          aria-label={"Matched reference for " + label}
                          value={r.key}
                          onChange={(e) => patch(r.id, { key: e.target.value, auto: false, product: r.choices.find((c) => c.key === e.target.value)?.name })}
                        >
                          <option value="">{r.choices.some((c) => !c.related) ? "Choose a match" : "No catalogue match"}</option>
                          {r.choices.map((c) => (
                            <option key={c.key} value={c.key}>{c.related ? `${c.name} · similar product` : c.name + (c.trust ? " · " + c.trust : "")}</option>
                          ))}
                        </select>
                        {r.choices.find((c) => c.key === r.key)?.trust && (
                          <span className={"badge normal-case " + (r.choices.find((c) => c.key === r.key).trust === "Verified Official" ? "low" : "")}>
                            {r.choices.find((c) => c.key === r.key).trust}
                          </span>
                        )}
                        {r.auto && r.key && <small>{r.type === "Medicine" ? "Strength not written — check which one was prescribed." : "Closest match selected — check the size and type."}</small>}
                        {!r.key && r.suggestion && <small>{`Looks like ${text(r.suggestion)}? Choose it only if that is what was written.`}</small>}
                        {!r.key && r.choices.some((c) => c.related) && <small>Similar names are listed. Choose one only if it is what was written.</small>}
                        {needsWeb(r, prices[r.id]) && (
                          <Link className="link" target="_blank" rel="noopener noreferrer" to={"/check-price/results?q=" + encodeURIComponent(r.draft)}>Search prices</Link>
                        )}
                      </td>
                      <td data-label="Price" className="num">
                        {searching.includes(r.id) ? (
                          <small role="status" className="rx-searching"><span className="spinner" aria-hidden="true" /><span>Checking live web prices...</span></small>
                        ) : v?.web && q ? (
                          <>
                            <b>{span(v.amount, v.high)}</b>
                            <span className="badge medium normal-case">Live web price</span>
                            <small>{v.note}</small>
                            <small data-no-translate>{v.web.name}</small>
                            <a className="link" href={v.web.url} target="_blank" rel="noopener noreferrer">{`View on ${v.web.merchant}`}</a>
                          </>
                        ) : v && q ? (
                          <>
                            <b>{money(v.amount)}</b>
                            <small>{v.note}</small>
                            {packSize(r) > 1 && v.amount > 0 && (
                              <small>{`Full packs: ${Math.ceil(q / packSize(r))} × ${packSize(r)}. Units used only: ${money(Math.round((v.amount * 100 * q) / (Math.ceil(q / packSize(r)) * packSize(r))) / 100)}`}</small>
                            )}
                            {prices[r.id]?.trust && prices[r.id].generic != null && <small>{`Jan Aushadhi equivalent: ${text(money(prices[r.id].generic))}`}</small>}
                          </>
                        ) : v ? (
                          <small>{`${text(money(v.amount))} a pack · add quantity`}</small>
                        ) : (
                          <>
                            <small>{r.key ? "No reference price" : "Not priced"}</small>
                            {needsWeb(r, prices[r.id]) && r.web?.none && !r.web.off && <small>{r.web.message || "No confirmed live price was found."}</small>}
                          </>
                        )}
                      </td>
                      <td className="act">
                        <button type="button" className="secondary" disabled={working === r.id} onClick={() => rematch(r)}>
                          <RefreshCw aria-hidden="true" className={working === r.id ? "animate-spin" : ""} />
                          <span className="sr-only">Re-price</span>
                        </button>
                        <button type="button" className="icon" aria-label={"Remove " + label} onClick={() => commit(rows.filter((x) => x.id !== r.id))}>
                          <Trash2 aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      <small>Cost estimates are for information only. Follow your doctor’s instructions and ask a pharmacist before changing any medicine.</small>
    </div>
  );
}
