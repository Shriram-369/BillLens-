import { Accordion, Nearby, Research, ReportProduct, SearchOnline } from "./ProductSections";
export { Nearby, ReportProduct, Research };
import DynamicLoader from "./components/common/DynamicLoader";
import SourceBadge from "./SourceBadge";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, useApp, useLoad, money, form } from "./api";
import { Bookmark, MapPin, ExternalLink } from "lucide-react";
export function ProductCard({ p, children }) {
  return (
    <article className="flex flex-col gap-3">
      <div>
        <SourceBadge item={p} />
      </div>
      <small>
        {p.kind} · {p.source}
          {p.historicalPrice && <><br />Old listed price ₹{p.historicalPrice.toFixed(2)} per pack. Undated, so not used in comparisons.</>}
          {p.ingredientGuides?.map((g) => <span key={g.name} style={{ display: "block" }}><br /><b>{g.name} (ingredient information, not specific to this product)</b><br />Uses: {[].concat(g.uses || []).join(" ")}<br />Side effects: {[].concat(g.sideEffects || []).join(" ")}<br />Warnings: {[].concat(g.warnings || []).join(" ")}</span>)}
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
export default function ProductInfo({ id, name, quantity, paid, unit }) {
  const { user, setUser, notify } = useApp();
  const { data: p, error } = useLoad(id ? "/products/" + id : null);
  if (!id)
    return (
      <div className="stack">
        <Research name={name} />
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
          <div className="notice">
            Listed pack price {money(p.price)}{" "}
            {p.count > 1 ? " · " + money(p.price / p.count) + " each" : ""} ·
            Stock unknown
          </div>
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
          <small>
            BillLens ingredient guide · {info.genericName}. Check the exact
            product label and ask a pharmacist or doctor before changing
            treatment.
          </small>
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
                    {money(cost)} for {Math.ceil(quantity / x.count)} pack(s)
                    covering {quantity} {billedUnit}(s){" "}
                    {cost < paid
                      ? " · " + money(paid - cost) + " below the billed amount"
                      : ""}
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
        <Accordion title="Price history">
          {p.history.map((x) => (
            <div className="row mt-2" key={x.date}>
              {x.date}
              <b>{money(x.price)}</b>
            </div>
          ))}
        </Accordion>
      )}
      {p.kind === "Medicine" && (
        <Accordion title="Regulatory records & ceilings">
          {p.ceilings.map((x) => (
            <p key={x.no}>
              NPPA snapshot · {x.order} · {x.inForce} · {money(x.ceiling)} per{" "}
              {x.unit} before GST
            </p>
          ))}
          {p.usa.map((x) => (
            <p key={x[0] + x[1]}>
              US formulation record · {x[4]} · {x[2]} {x[0]} · {x[8]}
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
        </Accordion>
      )}
      <Research
        name={[p.name, p.composition, p.pack].filter(Boolean).join(" ")}
      />
      <SearchOnline query={q} />
      <Nearby offers={p.offers} />
      <ReportProduct name={p.name} />
    </div>
  );
}
