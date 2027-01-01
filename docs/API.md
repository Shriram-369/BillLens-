# HTTP API

Default base URL is http://localhost:5000/api. Send credentials and the header `X-BillLens: 1` for mutations. Use the configured CLIENT_URL origin. JSON is the default except multipart files and streamed downloads. Errors return an error string. Health reports configuration, not proof that provider credentials work.

| Method and path | Use |
| --- | --- |
| GET /health and /health/ready | Feature flags and database readiness |
| POST /auth/register, /auth/login | name, email, password for registration and email, password for login |
| GET /auth/session, /auth/me | Guest-aware state and authenticated account |
| POST /auth/refresh, /auth/logout, /auth/logout-all | Rotate or revoke sessions |
| POST /auth/send-verification, /auth/verify-email, /auth/forgot-password, /auth/reset-password, /auth/change-password | Email actions and security |
| GET /auth/google, /auth/google/callback | Optional OAuth redirect flow |
| GET /products/search?q= and /products/suggest?q= | Public search |
| GET /products/:key | Product details including offers and source metadata |
| GET /products/:key/history, /prices, /alternatives, /regulatory | Suffixes on the product URL |
| POST /products/scan, /prescriptions/scan | Multipart file and optional consent |
| POST /products/identify, /products/barcode | Search using q |
| POST /products/compare | Array keys with at most three records |
| POST /products/research | Product name under name |
| POST /products/report | Product name and note |
| POST /prescriptions/estimate | lines containing key and positive quantity |
| GET /pharmacies/nearby | q for locality or PIN, or lat and lng |
| GET and POST /audits | Private history or create with optional family and consent |
| POST /audits/demo | Start synthetic audit |
| GET and DELETE /audits/:id | Owner-only read or permanent deletion |
| POST /audits/:id/upload | Repeated files fields in multipart |
| POST /audits/:id/process | Start reading, then poll GET /audits/:id/status until `Review` |
| POST /audits/:id/analyze | Run the audit. Send revision, header and items to apply corrections first, or an empty body |
| GET /audits/:id/items, /findings, /evidence, /estimate-comparison | Suffixes on the audit URL |
| PATCH /audits/:id/documents/:doc | type and primary, then reread originals |
| GET /audits/:id/documents/:doc/file | Private original or processed image with ?processed=1 |
| PUT /audits/:id/extracted-data | revision, header and items including existing IDs |
| POST /audits/:id/ask | question, returns recent chat |
| POST /audits/:id/clarification-letter | Optional selected finding IDs, draft, ai, save and pdf flags |
| PATCH /audits/:id/resolution | status, note, date, refund and revised |
| GET /audits/:id/report | PDF download |
| GET /account/dashboard, /account/profile, /account/export | Personal history and data |
| PATCH /account/profile | User fields and preferences |
| DELETE /account | Requires confirm equal to DELETE |
| GET and POST /expenses, /family, /saved-products | List and add private records |
| PATCH or DELETE /expenses/:id, /family/:id | Change or remove an owned record |
| DELETE /saved-products/:key | Unsave a listing |
| GET /admin/dashboard, /admin/usage | Verified administrator only |
| POST /admin/datasets/import | Multipart file and preview=true for validation |
| PATCH /admin/products/:key | Product status |
| POST /products/missing | Public. Body {query}. Counts the search only when the catalogue has no match |
| GET /admin/requests?status=pending | Missing product queue, highest requestCount first |
| PATCH /admin/requests/:id | pending, added or dismissed |
| PATCH /admin/reports/:id | Problem report status |

The integration test in tests/e2e.mjs is an executable client example. Use the sessionId UUID throughout. Database IDs are also accepted on audit routes. Failed ownership checks return 404 and stale corrections return 409.
