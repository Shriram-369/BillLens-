# Verification report

Checked locally on Linux with Node 22.14.0, MongoDB 7.0.14 and headless Chromium. A dependency refresh using the two lockfiles and a Vite production build completed. Windows native binaries are installed on the user's system through optional dependencies. Windows itself was not tested.

| Check | Observed result |
| --- | --- |
| Backend automated suite | 17 passed including a rendered image-only PDF and standalone image OCR, ambiguous units, duplicate dates, historical brands, supply aliases, missing AI and no-price cases |
| API integration | Two accounts, refresh rotation, repeated upload, 4 distinct PDF documents, 8 bill items, 14,000 total, 11,350 estimate, cross-account denials, Ask by UUID, report and letter downloads, stale revision conflict, prescription, profile and account deletion passed |
| Browser | Registration, combined upload, results, product panel, question, letter editing, 375-pixel supply search and account deletion passed |
| Administrator in isolated test database | Verified test account, CSV and JSON preview and publish, import history, activation control and product visibility checked |
| External providers | Live Gemini, OAuth, SMTP, cloud storage, retailer stock, geolocation permissions and provider billing were not verified |

These are synthetic functional tests. They do not measure diagnostic accuracy or real-world OCR recall. To reproduce, run the README commands in a disposable environment. For the optional browser test install Python Playwright and its Chromium browser, then run `python tests/browser.py` while both servers run on their default ports. You can supply CHROMIUM_PATH for an existing browser. Leave external AI disabled for reproducible local answers.

Before use at scale, collect permissioned, de-identified examples from multiple hospitals, label charge lines and eligibility manually, then measure line recall, incorrect matches, INR amount errors, missed duplicate charges and false flags. Verify delivered PDFs and account separation again on the target host.

## Measurements

`npm --prefix backend run benchmark` on Linux: parser 12/12 on synthetic rows written for this test (one failure found and fixed, so this is not an independent accuracy figure); search median about 10 ms, 95th percentile about 24 ms; catalogue load about 1.8 s. Real hospital bill accuracy is unmeasured.

## After the folder restructuring

`tests/e2e.mjs` and `tests/browser.py` passed on Linux with MongoDB 8.3.18. Live Gemini, Google sign-in, email, Cloudinary and Windows remain untested. Run `npm --prefix backend run check-keys` with your own keys; `.github/workflows/ci.yml` runs unit tests and the build on Windows (not yet run).

## Audit and screen overhaul

Run on Linux: backend `npm test` 42 passed, frontend `npm test` 5 passed, Vite build, `tests/e2e.mjs` and `tests/browser.py` passed with FerretDB standing in for MongoDB. A browser walkthrough at 1366 and 375 pixels used fake Gemini and Tavily responses. Real Tavily and Gemini keys, MongoDB Atlas, Windows, real hospital bills and handwritten prescriptions were not tested.

## Review step and live price fallback

Run on Linux: backend `npm test` 45 passed, frontend `npm test` 5 passed, Vite build, `tests/e2e.mjs` and `tests/browser.py` passed with FerretDB standing in for MongoDB. A browser walkthrough at 1366 and 375 pixels used fake Gemini and Tavily responses. Reading speed with a real Gemini key was not measured. Real Tavily and Gemini keys, MongoDB Atlas, Windows and real hospital bills were not tested.
