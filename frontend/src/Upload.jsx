export default function Upload({ onFile, label = "Upload or Take a Photo", disabled }) {
  const pick = (f) => f && !disabled && onFile(f);
  return (
    <label
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}
      className="flex flex-col items-center gap-2 p-6 rounded-xl border-2 border-dashed border-[#0F766E] bg-[#F7F9FC] dark:bg-transparent text-[#102A43] dark:text-slate-100 cursor-pointer focus-within:ring-2 focus-within:ring-[#0F766E]"
    >
      <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
      <b>{label}</b>
      <input className="sr-only" type="file" accept="image/*" disabled={disabled} onChange={(e) => { pick(e.target.files[0]); e.target.value = ""; }} />
    </label>
  );
}
