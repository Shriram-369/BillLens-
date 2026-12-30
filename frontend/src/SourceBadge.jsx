// Tells a catalogue record apart from a live web result.
export const LIVE_LABEL = "Live estimate — confirm price with pharmacy";

export default function SourceBadge({ item, live }) {
  if (live || item?.live)
    return <span className="badge medium normal-case">{LIVE_LABEL}</span>;
  // Jan Aushadhi snapshot rows and admin-imported records carry a dated source.
  // Old brand listings and type guides do not, so they are not called verified.
  const verified = /^(ja-|custom-)/.test(item?.key || "");
  return (
    <span className={"badge normal-case " + (verified ? "low" : "")}>
      {verified ? "Verified local catalogue" : "Local listing · not verified"}
    </span>
  );
}
