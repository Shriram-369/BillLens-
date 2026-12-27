# Local coverage and catalogue operations

Run `npm --prefix backend run coverage` to count the packaged files without a database. These are row counts, not counts of unique medicines available for sale. The numbers describe the included snapshot. Custom imports are separate.

| Coverage | Count |
| --- | ---: |
| Historical Indian brand labels, no imported price | 246,040 |
| Base catalogue and guides | 2,484 |
| Medicines in base catalogue | 2,137 |
| Supplies and equipment in base catalogue | 347 |
| Positive pack prices, all categories | 2,100 |
| Positive supply prices | 281 |
| Price plus recognized pack count | 1,520 |
| Base listings with simple oral matching keys | 876 |
| Ingredient guides | 33 |
| Base listings with direct guide matches | 38 |
| Jan Aushadhi store directory | 20,681 |
| CGHS procedure codes | 1,998 |
| NPPA ceiling records | 935 |
| US oral product rows | 8,517 |

Search accepts names, indexed ingredients, selected aliases, specifications, barcode values on imported records and some common spelling variants. Brand prefix matching is optimized with a sorted index. Ingredient and alias searches focus on the base catalogue. Ambiguous variants may appear as suggestions. A result does not guarantee a comparison. Product recognition from a scan depends on readable text or a known barcode.

## Update data

1. Set ADMIN_EMAIL to an address you control. Sign in through configured Google authentication with that verified email, or register and verify via configured SMTP. Reopen the site. Select Administration under the avatar.
2. Review data rights, dates, units, matching scope and product identity. Keep a backup and preview all changes in a test database. Look in backend/data/templates for synthetic examples. Import the product CSV before the example rates. Never publish training rows to a real service.
3. Upload a CSV with headers or a JSON array of up to 10,000 rows within the configured upload limit. Validate & preview checks the batch and displays five rows. Publish upserts by key and refreshes the running catalogue. Use JSON for arrays and nested fields. A database failure can interrupt a batch. Check the import count and retry the same keys.
4. For a product use a stable custom- prefix, kind Medicine or Supply, exact name, composition when relevant, source, date, pack count and positive pack price. JSON null represents an unknown price. Use the optional barcode field for verified identifiers. Use the activation control to retire custom products.
5. For offers use the exact product key, seller name, pack price, count, unit, source, scope and validity dates. Add an HTTPS listing URL and a six-digit pin for a local quote. Local quotes appear by matching PIN. Online offers omit pin. Enter a date range only when verified. The app cannot guarantee stock.
6. For a reference supply a single unambiguous name, unit, scope, price and validity interval. For a package include explicit inclusion and exclusion arrays. In Correct bill details enter the same scope, service unit and ISO bill date. For CGHS specify scheme, city tier, classification and ward. The billing engine skips unsupported or missing terms.
7. Reimport corrected rows using the same keys. Verify matched names, dates and amounts, then check the audit history. Completed audits preserve calculated findings until a recalculation. The on-demand product panel reads current data.

Source files in backend/data/source are snapshots, with some archival CSVs retained for tracing. Replace snapshot dates and validators together. Rebuild and run the tests after a data change.
