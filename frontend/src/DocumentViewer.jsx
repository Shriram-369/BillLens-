import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { api } from "./api";

export default function DocumentViewer({ url, endpoint, isPdf, item, close }) {
  const dialog = useRef(null),
    mark = useRef(null);
  const [page, set] = useState(isPdf ? null : { image: url + "?processed=1" }),
    [error, setError] = useState("");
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
  const pct = (n) => n * 100 + "%";
  return (
    <dialog ref={dialog} className="viewer" aria-label="Original document" onClose={(e) => { e.stopPropagation(); close(); }}>
      <header className="viewer-head">
        <b>Page {item.page || 1}</b>
        <a className="link" href={url + "#page=" + (item.page || 1)} target="_blank" rel="noreferrer">Open file ↗</a>
        <button type="button" className="icon" aria-label="Close viewer" onClick={() => dialog.current.close()}><X aria-hidden="true" /></button>
      </header>
      {error && <p role="alert">{error}</p>}
      {!page && !error && <p role="status">Opening the page…</p>}
      {page && (
        <div className="viewer-page">
          <img src={page.image} alt="Bill page" onLoad={loaded} />
          {box && <span ref={mark} className="viewer-mark" style={{ left: pct(box.x), top: pct(box.y), width: pct(box.w), height: pct(box.h) }} />}
        </div>
      )}
      {page && !box && <p role="status">The exact line could not be located. Check this page for: {item.source || item.name}</p>}
    </dialog>
  );
}
