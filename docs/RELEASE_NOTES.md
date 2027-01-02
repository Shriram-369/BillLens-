# Estimator: web fallback for every unpriced row

- A name read with slashes is cleaned to its first readable part before any search. The row shows what was read.
- A medicine with no written strength starts on a priced record of the same name, marked to check the strength.
- Every row without a local price is looked up with the Tavily search and card parser Check Price uses, then by name alone if the first search finds nothing.

# Estimator: auto-selection, unpriced records and price ranges

- A supply row with priced local matches now starts on the closest one, marked "check the size and type". Medicine look-alikes are still only suggested.
- A matched record with no price triggers the live web lookup, like a row with no match.
- The live lookup uses the same cards and page prices as Check Price. Several listings show as a range labelled "Live web price", and the total becomes a range. Nothing is stored.
- One test changed with this behaviour: a broad name such as "gloves" now selects a marked match instead of none.

# Imported datasets in the estimator, AI notice, Tavily sources

- The Prescription Cost Estimator also searches imported MedicalProduct and ReferencePrice records, official first. Choices are labelled Verified Official or Catalogue snapshot. A written brand is not swapped for a generic.
- A notice about AI processing sits under the upload boxes. REQUIRE_AI_CONSENT=true adds a required tick box, checked by the server too.
- With Tavily selected, "Additional sources" lists its search results (title, site, snippet, link). Gemini grounding is the fallback.
- Fixed: translation requests sent names to Gemini. Account, family, patient and hospital names, bill numbers, emails and mobile numbers are now replaced first.

# Review step, cleaner results and live price fallback

- Step 2 now stops after reading and shows the bill for correction. The audit runs only on "Next: Run Audit".
- Results open on All items, with flagged rows on top.
- The detail panel has one plain summary, no empty benchmark card and no billing-desk question.
- Pages and files are read in parallel (up to four AI requests at once). Pictures sent to Gemini are resized to at most 1600px wide JPEG.
- Tavily lookups log the result count and titles. A misspelt brand is corrected and the correction is shown.
- When no price passes the checks, prices printed on matching pages are shown as an unconfirmed range with links. Nothing is stored.
- API change: POST /process now ends in status Review; call POST /analyze to audit.

# Audit, search and screen overhaul

- One results row per bill line, with every reason on it. Photo-reading notes are listed separately and never counted.
- AI-extracted text-layer lines are no longer treated as unclear, so their arithmetic and prices are checked.
- Duplicates match on item, date and amount. Arithmetic is compared in paise; differences up to one rupee are noted as rounding.
- A printed subtotal that does not match the lines is flagged.
- Audits saved by an earlier version are recalculated the first time they are opened (the letter and chat are kept).
- Live search runs only when the catalogue has no current price. A TAVILY_API_KEY selects Tavily.
- Estimator: editable table, supply/medicine types, spelling slips for supplies corrected, look-alike medicines only suggested.
- Razor was added as a supply type with no price.

# Tavily live lookup option

- LIVE_SEARCH_PROVIDER selects gemini (default), tavily or none.
- Tavily results are read by an ordinary Gemini call and checked against the page text. Nothing is stored.
- Usage limits and a switched-off lookup now show their own messages.

# Live lookup and missing product queue

- Search-grounded results are display only, tagged ephemeral and sent with no-store. The server memory cache for them is removed, along with its two CACHE_TTL settings.
- Searches with no catalogue match are counted in an admin queue that holds only the search words.
- Check Price labels catalogue records and live results separately.
- Problem reports moved to their own collection. Existing records are kept; no migration is needed.
- A request count is a count of searches, not of different people.

# Check Price polish

- Cleaner active tab and keyboard focus ring, a lighter Prescription Cost Estimator card and a clearer scan row.
- Fixed: the page went blank after a successful label or barcode scan.
- Fixed: dark styles written with `dark:` now follow the app theme button.

# Audit results update

- Four summary cards (total billed, potential overcharge, unflagged items, findings to review), with the letter, PDF and edit actions under the title.
- Findings are a list of clickable rows with filter pills, a one-line reason and the rupee difference.
- A new Evidence Drawer compares the billed line with the reference price, shows the arithmetic and a question for the billing desk, and links to that finding in the clarification letter. A saved letter is never overwritten automatically.
- Loading skeletons, an empty state and dark mode colours for risk labels and warnings. No API or database change.

Potential overcharge adds price and arithmetic differences per line, counts a repeated line once in full and adds a positive total mismatch. It is a list of amounts to ask about, not a finding of overcharging. It can differ from the sum of the row amounts and from the indicative price difference on the chart and PDF, which covers prices only. Unflagged items are not checked against a price unless the card says so.

# BillLens 1.0

A new standalone English build with independent frontend and API folders. Reference data and the OCR language file were retained from earlier BillLens materials.

- One document drop area, automatic classification and reading, the chart-based audit results dashboard, a side panel with evidence, optional corrections, questions, report PDF, editable letter and follow-up records.
- Separate guest Check Price, brand discovery, supplies, label and barcode reading, prescription estimates, comparison, dated data, product requests, local store search and optional Gemini enrichment.
- Account dashboard, saved products, family and expenses, private audit history, settings, data export, deletion and operator imports.
- A local installation script, lockfiles, MongoDB compose configuration, five synthetic PDFs and automated tests.

## Prescription estimator: automatic prices

- A priced row with no written count is priced as one pack ("1 pack assumed — edit qty").
- A medicine with no local record under its written name is searched on Tavily automatically (one search per such row; only the name is sent; nothing is stored in the database). A page is used only when its title names the same brand, strength and form, so variants are not substituted.
- Other products of the same brand are listed as "similar product" and are never selected automatically.
- The web result is kept in this browser tab with the row. The re-price button searches again.
- "PO" is shown as "Oral", and the Days box shows its full placeholder.

## Live results as product cards

- When a Check Price search has no confirmed live price, each pharmacy product page is one card: cleaned name, pack or form, short summary, price if the page's title matches the whole search, and a link to the seller. The same link never appears twice.
- "Additional sources" then lists only non-product reading pages, and is hidden when there are none. A confirmed price result still uses the comparison table.
- Card prices are read from page text and are not checked for strength or pack size. Titles, pack and summary come from simple text rules and can be imperfect on unusual listings.

## Typo tolerance, fuller Marathi/Hindi, scanned-page viewer

- **Spelling in imported datasets.** Check Price shows "Showing results for …" (or "Did you mean …" when several names are equally close). The Prescription Cost Estimator offers the respelt records but never selects one. Words of 4–6 letters allow one slip, longer words two. The word list is held in memory and refreshed every 10 minutes, so a newly imported name can take that long to be suggested.
- **Languages.** Patient-facing screens are translated, including sentences with numbers, placeholders and screen-reader labels. Not translated: account and admin pages, medicine and hospital names, source names, your documents' text, and the clarification letter sent to the hospital (English by design). Wording to have checked: [TRANSLATION_REVIEW.md](TRANSLATION_REVIEW.md).
- **Scanned pages.** When a line cannot be located on the page, the viewer opens on that page with the matched line pinned at the top. Zoom is 100–300%.

## Boundaries

The local parser targets clear English itemized tables. It can miss lines in irregular layouts, merged cells, damaged or encrypted PDFs and handwriting. A failed bill requires another upload. OCR rectangles apply to supported image originals. The app does not infer patient eligibility. Government schemes, benchmarks and active ingredients have different scopes. Match dates, strengths and units carefully. Reference coverage is partial and price observations age. Product questions and external research depend on available sources.

This build does not include WhatsApp, multiple languages, prescription fulfilment, automated submission to a hospital, live pharmacy inventory, guaranteed price or approval verification, an insurance claim engine or distributed workers. It has no migration coupling to older databases.
