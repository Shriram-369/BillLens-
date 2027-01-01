# Optional Gemini setup

The site runs with local PDF reading, OCR, deterministic calculations, catalogue searches, a letter template and an audit lookup without Google credentials.

1. Sign in to [Google AI Studio](https://aistudio.google.com/apikey) with the appropriate project. Create a restricted server key and check applicable billing, quota and data-handling terms. Use synthetic inputs while testing.
2. In backend/.env set GEMINI_API_KEY. Use a model ID currently available in your own account for GEMINI_MODEL. Set GEMINI_VISION_MODEL to a model accepting images and GEMINI_SEARCH_MODEL to a model supporting Google Search grounding. The last two default to GEMINI_MODEL. Do not put the key in the frontend or commit .env.
3. Set GEMINI_WEB_SEARCH=true for sourced product enrichment. Use GEMINI_DOCUMENT_PROCESSING=true only if permitted to send documents to that provider. These are independent switches. Restart the API.
4. Open /api/health. The research and documentAI flags show configuration only. Open an incomplete local product such as the calcium phosphate, vitamin D3 and B12 suspension. Look for Additional sources, links and check dates. Review the linked product before relying on an offer. Check Administration for process-level request and failure counts.
5. For document testing, select the Gemini checkbox at upload. A scan can contain identifying information. With document processing off, extraction, chat and letters use local methods. Product research can independently send public catalogue labels to Google when enabled. Disable it in Settings or Check Price. Avoid personal details in product search.
6. If a model is unavailable or returns 404, replace its environment ID with a currently enabled one. With quota, timeout or network errors the interface keeps the local result. Online offers require a grounded supporting segment, approved seller domain and exact normalized product label. Medical facts use a limited domain list. Weakly sourced responses may yield no extras. A grounded response is not independent clinical verification.

Calls have a timeout. Search-grounded results (/products/live and /products/research) are never cached or stored: each request is a new lookup, so repeat searches use more quota. No model response changes a calculated bill total. Review all generated text before sharing.

## Live prices without Google grounding (Tavily)

Grounding with Google Search needs a paid project for Gemini 3 models. As an alternative set these in backend/.env and restart the API. A Tavily key selects Tavily on its own; the startup log prints which provider is in use.

    TAVILY_API_KEY=your Tavily key
    GEMINI_API_KEY=your Gemini key
    GEMINI_MODEL=a model your key can call

Tavily searches 1mg, PharmEasy, Netmeds, Apollo Pharmacy and Jan Aushadhi. An ordinary Gemini call reads the pages (GEMINI_EXTRACT_MODEL overrides the model). A result is shown only if the name, ingredients, strength, form and rupee price appear in the page. These checks reduce wrong matches but cannot rule them out: a page may list several packs or products close together.

The web is searched only when the catalogue has no current price for what was typed, or when "Check live web price" is pressed. Failures are logged with the HTTP status and response body; `npm --prefix backend run check-keys` tests the Tavily key.

Each lookup uses one Tavily search and one Gemini call. The Additional sources panel uses Google grounding, so it is off in this mode. LIVE_SEARCH_PROVIDER=none turns live price lookups off.
