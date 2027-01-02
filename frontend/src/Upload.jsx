import { text } from "./i18n/text";
import { useEffect, useState } from "react";
import { Camera, FileText, UploadCloud, X } from "lucide-react";

export function Thumb({ file }) {
  const [url, set] = useState("");
  useEffect(() => {
    if (!file?.type.startsWith("image/")) return set("");
    const u = URL.createObjectURL(file);
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url ? (
    <img className="thumb" src={url} alt={"Preview of " + file.name} />
  ) : (
    <span className="thumb" aria-hidden="true">
      <FileText />
    </span>
  );
}

// Drag, drop or browse. The camera button appears on phones only.
export default function DropZone({ onFiles, accept, hint, label = "Drop a file here or browse", multiple, disabled, compact }) {
  const [over, set] = useState(false);
  const pick = (list) => !disabled && list?.length && onFiles(Array.from(list));
  const input = (props) => (
    <input
      type="file"
      className="sr-only"
      disabled={disabled}
      onChange={(e) => {
        pick(e.target.files);
        e.target.value = "";
      }}
      {...props}
    />
  );
  return (
    <div
      className={"drop relative" + (over ? " drop-over" : "") + (compact ? " drop-compact" : "")}
      onDragOver={(e) => {
        e.preventDefault();
        set(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && set(false)}
      onDrop={(e) => {
        e.preventDefault();
        set(false);
        pick(multiple ? e.dataTransfer.files : [...e.dataTransfer.files].slice(0, 1));
      }}
    >
      <label className="drop-label">
        <UploadCloud aria-hidden="true" />
        <b>{over ? "Release to add" : label}</b>
        <small>{hint}</small>
        {input({ accept, multiple })}
      </label>
      <label className="drop-camera sm:hidden" title="Take a photo">
        <Camera aria-hidden="true" />
        <span className="sr-only">Take a photo</span>
        {input({ accept: "image/*", capture: "environment" })}
      </label>
    </div>
  );
}

export function FileRow({ file, onRemove, children }) {
  return (
    <div className="file-row">
      <Thumb file={file} />
      <span className="min-w-0 break-all">
        <b>{file.name}</b>
        <small>{`${text((file.size / 1048576).toFixed(2))} MB`}</small>
      </span>
      <span className="ml-auto flex items-center gap-2">
        {onRemove && (
          <button type="button" className="secondary" onClick={onRemove}>
            <X aria-hidden="true" />
            Remove
          </button>
        )}
        {children}
      </span>
    </div>
  );
}
