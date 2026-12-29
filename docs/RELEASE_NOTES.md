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

## Boundaries

The local parser targets clear English itemized tables. It can miss lines in irregular layouts, merged cells, damaged or encrypted PDFs and handwriting. A failed bill requires another upload. OCR rectangles apply to supported image originals. The app does not infer patient eligibility. Government schemes, benchmarks and active ingredients have different scopes. Match dates, strengths and units carefully. Reference coverage is partial and price observations age. Product questions and external research depend on available sources.

This build does not include WhatsApp, multiple languages, prescription fulfilment, automated submission to a hospital, live pharmacy inventory, guaranteed price or approval verification, an insurance claim engine or distributed workers. It has no migration coupling to older databases.
