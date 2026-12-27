# BillLens 1.0

A new standalone English build with independent frontend and API folders. Reference data and the OCR language file were retained from earlier BillLens materials.

- One document drop area, automatic classification and reading, the chart-based audit results dashboard, a side panel with evidence, optional corrections, questions, report PDF, editable letter and follow-up records.
- Separate guest Check Price, brand discovery, supplies, label and barcode reading, prescription estimates, comparison, dated data, product requests, local store search and optional Gemini enrichment.
- Account dashboard, saved products, family and expenses, private audit history, settings, data export, deletion and operator imports.
- A local installation script, lockfiles, MongoDB compose configuration, five synthetic PDFs and automated tests.

## Boundaries

The local parser targets clear English itemized tables. It can miss lines in irregular layouts, merged cells, damaged or encrypted PDFs and handwriting. A failed bill requires another upload. OCR rectangles apply to supported image originals. The app does not infer patient eligibility. Government schemes, benchmarks and active ingredients have different scopes. Match dates, strengths and units carefully. Reference coverage is partial and price observations age. Product questions and external research depend on available sources.

This build does not include WhatsApp, multiple languages, prescription fulfilment, automated submission to a hospital, live pharmacy inventory, guaranteed price or approval verification, an insurance claim engine or distributed workers. It has no migration coupling to older databases.
