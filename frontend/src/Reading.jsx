// Stages come from the server, so the checklist shows real progress.
const STEPS = [
  ["Reading documents", "Reading your documents"],
  ["Extracting charges", "Finding each charge"],
  ["Checking amounts and prices", "Checking amounts and prices"],
];

export default function Reading({ stage }) {
  const at = Math.max(0, STEPS.findIndex(([s]) => s === stage));
  return (
    <div className="reading">
      <div className="reading-page" aria-hidden="true">
        {[80, 60, 90, 50, 75, 65].map((w, i) => <i key={i} style={{ width: w + "%", animationDelay: i * 0.2 + "s" }} />)}
        <span />
      </div>
      <div className="reading-bar" role="progressbar" aria-label="Audit progress" aria-valuemin={0} aria-valuemax={3} aria-valuenow={at}>
        <div style={{ width: ((at + 0.6) / STEPS.length) * 100 + "%" }} />
      </div>
      <ul>
        {STEPS.map(([s, text], i) => (
          <li key={s} data-state={i < at ? "done" : i === at ? "now" : "next"}>
            <em aria-hidden="true">{i < at ? "✓" : ""}</em>{text}
          </li>
        ))}
      </ul>
      <small>This can take a little longer for photos and scans.</small>
    </div>
  );
}
