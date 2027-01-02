import { text } from "./i18n/text";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { api } from "./api";

export default function DocumentViewer({ url, endpoint, isPdf, item, close }) {
  const dialog = useRef(null),
    mark = useRef(null);
  const [page, set] = useState(isPdf ? null : { image: url + "?processed=1" }),
    [error, setError] = useState(""),
    [zoom, setZoom] = useState(100);
  useEffect(() => {
    dialog.current.showModal();
    if (isPdf) api(endpoint).then(set).catch((e) => setError(e.message));
  }, []);
  // Image boxes are in pixels of the processed picture.
  const loaded = (e) => {
    const b = item.box;
    if (!isPdf && b) {
      const { naturalWidth: w, naturalHeight: h } = e.target;
      set((p) => ({ ...p, box: { x: b.x0 / w, y: b.y0 / h, w: (b.x1 - b.x0) / w, h: (b.y1 - b.y0) / h } }));
    }
  };
  const box = page?.box;
  useEffect(() => {
    mark.current?.scrollIntoView({ block: "center" });
  }, [box]);
  // With no position on the page (scans and photos), the line is quoted instead.
  const evidence = item.source || item.name;
  const unlocated = error || (page && !box && (isPdf || !item.box));
  const pct = (n) => n * 100 + "%";
  return (
    <dialog ref={dialog} className="viewer" aria-label="Original document" onClose={(e) => { e.stopPropagation(); close(); }}>
      <div className="viewer-top">
        <header className="viewer-head">
          <b>{`Page ${text(item.page || 1)}`}</b>
          <span className="viewer-zoom" role="group" aria-label="Zoom">
            <button type="button" aria-label="Zoom out" disabled={zoom <= 100} onClick={() => setZoom(zoom - 50)}>−</button>
            <output>{zoom}%</output>
            <button type="button" aria-label="Zoom in" disabled={zoom >= 300} onClick={() => setZoom(zoom + 50)}>+</button>
          </span>
          <a className="link" href={url + "#page=" + (item.page || 1)} target="_blank" rel="noreferrer">Open file ↗</a>
          <button type="button" className="icon" aria-label="Close viewer" onClick={() => dialog.current.close()}><X aria-hidden="true" /></button>
        </header>
        {unlocated && evidence && <p className="viewer-banner" role="status">{`Matched line: ${evidence} — scroll to locate on this scanned page`}</p>}
      </div>
      {error && <p role="alert">{error}</p>}
      {!page && !error && <p role="status">Opening the page…</p>}
      {page && !error && (
        <div className="viewer-scroll">
          <div className="viewer-page" style={{ width: zoom + "%" }}>
            <img src={page.image} alt="Bill page" onLoad={loaded} onError={() => setError("This page could not be shown. Use Open file.")} />
            {box && <span ref={mark} className="viewer-mark" style={{ left: pct(box.x), top: pct(box.y), width: pct(box.w), height: pct(box.h) }} />}
          </div>
        </div>
      )}
    </dialog>
  );
}
