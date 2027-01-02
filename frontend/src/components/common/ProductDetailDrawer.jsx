import { useEffect, useRef, useState } from "react";
import { X, ExternalLink } from "lucide-react";
import { api } from "../../api";
import ItemThumbnail from "./ItemThumbnail";

// Session-scoped cache so reopening the same card is instant.
const detailsCache = new Map();

export default function ProductDetailDrawer({ card, onClose }) {
  const ref = useRef(null);
  const cacheKey = card ? `${card.cleanTitle}|${card.packSize || ""}` : "";
  const [data, setData] = useState(() => (cacheKey ? detailsCache.get(cacheKey) || null : null));
  const [loading, setLoading] = useState(!data);
  const [error, setError] = useState("");

  useEffect(() => {
    const opener = document.activeElement;
    if (ref.current && !ref.current.open) ref.current.showModal();
    return () => opener?.focus?.();
  }, []);

  useEffect(() => {
    if (!card) return;
    const cached = detailsCache.get(cacheKey);
    if (cached) {
      setData(cached);
      setLoading(false);
      setError("");
      return;
    }
    let active = true;
    setLoading(true);
    setError("");
    api("/prices/live-details", {
      name: card.cleanTitle,
      packSize: card.packSize || "",
      dosageForm: card.dosageForm || "",
      imageUrl: card.imageUrl || "",
    })
      .then((res) => {
        if (!active) return;
        detailsCache.set(cacheKey, res);
        setData(res);
      })
      .catch((e) => {
        if (!active) return;
        setError(e.message || "Could not load product details.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [cacheKey]);

  if (!card) return null;

  const offers = data?.offers?.length
    ? data.offers
    : [
        {
          merchantName: card.merchantName,
          matchedPack: card.packSize || "",
          pricePaise: card.pricePaise,
          displayPrice: card.displayPrice,
          url: card.url,
          canBuy: card.canBuy,
        },
      ];
  const pricedOffers = offers.filter((o) => o.pricePaise != null);
  const cheapestPaise = pricedOffers.length ? Math.min(...pricedOffers.map((o) => o.pricePaise)) : null;
  const janMatch = data?.janMatch;
  const info = data?.info || {};
  const titleId = "product-detail-drawer-title";

  return (
    <dialog
      ref={ref}
      className="drawer product-drawer"
      onClose={onClose}
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === ref.current && e.clientX < ref.current.getBoundingClientRect().left) {
          ref.current.close();
        }
      }}
    >
      <header className="drawer-head">
        <div className="flex items-start gap-3 min-w-0">
          <ItemThumbnail
            form={card.dosageForm}
            type={card.dosageForm}
            imageUrl={data?.imageUrl || card.imageUrl}
            alt={card.cleanTitle}
            size="lg"
          />
          <div className="min-w-0">
            <h2 id={titleId} data-no-translate>{card.cleanTitle}</h2>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              {(card.packSize || card.dosageForm) && (
                <span className="badge normal-case" data-no-translate>
                  {[card.packSize, card.packSize?.toLowerCase().includes((card.dosageForm || "").toLowerCase().replace(/s$/, "")) ? "" : card.dosageForm]
                    .filter(Boolean)
                    .join(" ")}
                </span>
              )}
              <span className="badge medium normal-case">
                {janMatch ? "Verified Official" : "Live web price"}
              </span>
            </div>
          </div>
        </div>
        <button type="button" aria-label="Close" className="icon" onClick={() => ref.current.close()}>
          <X aria-hidden="true" />
        </button>
      </header>

      <div className="drawer-body stack">
        {error && <p role="alert" className="warn">{error}</p>}

        <section className="stack">
          <h3>Compare prices &amp; buy</h3>
          {loading ? (
            <div className="stack" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="skeleton h-12" />
              ))}
            </div>
          ) : (
            <div className="table-card">
              <table className="audit-table">
                <tbody>
                  {janMatch && (
                    <tr className="bg-emerald-50/60 dark:bg-emerald-950/30">
                      <td>
                        <b data-no-translate>{janMatch.name}</b>
                        <small className="block">Jan Aushadhi · Verified Official</small>
                      </td>
                      <td data-no-translate>{janMatch.pack || "—"}</td>
                      <td className="tabular-nums font-semibold" data-no-translate>
                        {janMatch.displayPrice || "—"}
                      </td>
                      <td>
                        <span className="badge quality normal-case">Jan Aushadhi</span>
                      </td>
                    </tr>
                  )}
                  {offers.map((o, idx) => {
                    const isCheapest = cheapestPaise != null && o.pricePaise === cheapestPaise;
                    return (
                      <tr key={o.url + idx}>
                        <td>
                          <b data-no-translate>{o.merchantName}</b>
                          {isCheapest && (
                            <span className="badge quality normal-case ml-2">Cheapest listing</span>
                          )}
                        </td>
                        <td data-no-translate>{o.matchedPack || "—"}</td>
                        <td className="tabular-nums font-semibold" data-no-translate>
                          {o.displayPrice || "—"}
                        </td>
                        <td className="text-right">
                          <a
                            className="secondary inline-flex items-center gap-1"
                            href={o.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <span>{`Buy on ${o.merchantName}`}</span>
                            <ExternalLink size={14} aria-hidden="true" />
                          </a>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="stack">
          {loading ? (
            <div className="stack" aria-hidden="true">
              <div className="skeleton h-16" />
              <div className="skeleton h-20" />
            </div>
          ) : (
            <>
              {(info.composition || janMatch?.composition) && (
                <div>
                  <h3>Key ingredients</h3>
                  <p data-no-translate>{info.composition || janMatch?.composition}</p>
                </div>
              )}
              {(info.uses || card.details) && (
                <div>
                  <h3>Uses</h3>
                  <p data-no-translate>{info.uses || card.details}</p>
                </div>
              )}
              {info.howToUse && (
                <div>
                  <h3>How to use</h3>
                  <p data-no-translate>{info.howToUse}</p>
                </div>
              )}
              {info.precautions && (
                <div>
                  <h3>Precautions</h3>
                  <p data-no-translate>{info.precautions}</p>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      <footer className="drawer-foot">
        <small>
          Confirm pack size, composition, and MRP on the pharmacy page or with a pharmacist.
        </small>
      </footer>
    </dialog>
  );
}
