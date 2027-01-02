import { useEffect, useState } from "react";

const CATEGORIES = [
  {
    key: "tablet",
    match: /tablet|capsule|softgel|tab\b|cap\b|pill|gumm/i,
    bg: "#e6f7f5",
    fg: "#0f766e",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z" />
        <path d="m8.5 8.5 7 7" />
      </svg>
    ),
  },
  {
    key: "syrup",
    match: /syrup|suspension|drops|liquid|solution|elixir|tonic/i,
    bg: "#e8f3ff",
    fg: "#0369a1",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 2h4" />
        <path d="M12 2v3" />
        <rect x="7" y="5" width="10" height="4" rx="1" />
        <path d="M7 9l-1.5 2.5A2 2 0 0 0 5 12.8V20a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7.2a2 2 0 0 0-.5-1.3L17 9" />
        <path d="M8 15h8" />
      </svg>
    ),
  },
  {
    key: "injection",
    match: /injection|iv\b|infusion|ampoule|vial|syringe|cannula/i,
    bg: "#eef2ff",
    fg: "#4338ca",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="m18 2 4 4" />
        <path d="m17 7 3-3" />
        <path d="M19 9 8.7 19.3c-1 1-2.5 1-3.4 0l-.6-.6c-1-1-1-2.5 0-3.4L15 5" />
        <path d="m9 11 4 4" />
        <path d="m5 19-3 3" />
      </svg>
    ),
  },
  {
    key: "cream",
    match: /cream|ointment|gel|lotion|powder|paste|spray|inhaler|sachet/i,
    bg: "#fff4e5",
    fg: "#b45309",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 3h8l1 4H7l1-4Z" />
        <path d="M7 7h10l-1.5 12a2 2 0 0 1-2 1.8h-3a2 2 0 0 1-2-1.8L7 7Z" />
        <path d="M10 12h4" />
      </svg>
    ),
  },
  {
    key: "supply",
    match: /supply|pad|glove|bandage|gauze|cotton|mask|disposable|catheter|dressing|device|consumable/i,
    bg: "#f1f5f9",
    fg: "#334155",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="6" width="18" height="12" rx="2" />
        <path d="M12 9v6" />
        <path d="M9 12h6" />
      </svg>
    ),
  },
];

function pickCategory(form = "", type = "") {
  const text = `${form} ${type}`;
  return CATEGORIES.find((c) => c.match.test(text)) || CATEGORIES[4];
}

export default function ItemThumbnail({ form = "", type = "", imageUrl = "", alt = "", size = "md" }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [imageUrl]);

  const validUrl = typeof imageUrl === "string" && /^https?:\/\//i.test(imageUrl) && !failed;
  const cat = pickCategory(form, type);
  const dim = size === "lg" ? 56 : size === "sm" ? 38 : 48;

  if (validUrl) {
    return (
      <span className="item-thumb" style={{ width: dim, height: dim }}>
        <img
          src={imageUrl}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      </span>
    );
  }

  return (
    <span
      className={"item-thumb item-thumb-icon item-thumb-" + cat.key}
      style={{ width: dim, height: dim, background: cat.bg, color: cat.fg }}
      aria-hidden="true"
    >
      {cat.icon}
    </span>
  );
}
