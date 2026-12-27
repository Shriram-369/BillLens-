# Request flow

The browser loads the React shell and lazy routes for Check Price, accounts and audits. Axios includes cookies, the client header and a single shared refresh request for concurrent authentication failures. React Router handles history URLs. The Express API is the boundary for secrets, user data and catalogue rules.

## Audit path

1. The API creates an owner-scoped UUID. Multer reads the combined files field. Magic bytes, file limits and a per-audit digest guard against invalid and repeated uploads. Files use random names in a private folder or authenticated cloud storage.
2. A conditional update claims a job. The browser polls status. PDF.js reconstructs rows from text coordinates. Sparse pages render to bounded canvases for OCR. Sharp prepares photos. With explicit consent Gemini can read a scan and produce structured lines. Local Tesseract and the numeric parser provide fallbacks.
3. Classification uses content and filename. Only one bill or pharmacy invoice contributes to totals. Other receipts provide overlap evidence. The first estimate supplies comparison amounts. Supporting documents are checked for matching terms. Page text and, when available, OCR rectangles connect a line to its source.
4. audit.js computes possible duplicates, arithmetic and total discrepancies, documentation questions, applicable price differences and imported package inclusions. Line arithmetic and total checks tolerate ₹1 for rounding. Document checks skip missing inputs. Rule confidence is heuristic. Findings count concerns, so one charge can contribute several findings. The indicative price sum excludes identical repeated line signatures and ignores refund status.
5. Catalogue resolution uses normalized names or simple strength and dosage keys. Displayed unit prices are rounded to paise. Product details can load separately from the review. Estimates, retail comparisons, ceilings and bill totals remain distinct. A high OCR score cannot guarantee an accurate extraction.
6. Saving an edit checks the revision, preserves the original evidence text, reruns the checks and invalidates derived drafts. PDFKit streams reports and letters. The account dashboard reads current audits, excluding sample bills and suppressing duplicate fingerprints or matching invoice identities.

## Operations

The API owns an in-process job runner, local indexes, memory cache and rate limits. Restart marks unfinished work failed for retry. Run one API process per database. Move jobs to durable ownership leases, use shared limits and rebuild data indexes across instances before scaling horizontally. No background Redis dependency is required.

## Backend folders

routes/ (HTTP handlers), services/ (audit, extraction, gemini, catalogue, reports), models/, utils/, data/. Separate controllers are not yet split out of routes.
