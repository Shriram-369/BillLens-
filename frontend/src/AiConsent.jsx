import { useState } from "react";
import { useApp } from "./api";

// The notice under an upload box. The tick box appears only when the server asks for it.
export default function AiConsent({ agreed, onChange }) {
  const { health } = useApp();
  return (
    <div className="ai-note">
      <small className="block">
        Uploaded documents may be processed by AI services to extract text and assist with analysis. Please remove unnecessary personal details if desired.
      </small>
      {health.requireAiConsent && (
        <label className="flex gap-2 items-start">
          <input type="checkbox" required checked={agreed} onChange={(e) => onChange(e.target.checked)} />
          <span>I agree to AI processing of the documents I upload.</span>
        </label>
      )}
    </div>
  );
}
export const consentHeader = (agreed) => (agreed ? { headers: { "X-AI-Consent": "yes" } } : {});
export function useConsent() {
  const { health } = useApp(),
    [agreed, set] = useState(false);
  return { agreed, set, blocked: !!health.requireAiConsent && !agreed };
}
