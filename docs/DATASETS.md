# Importing price datasets

    node backend/scripts/importDatasets.js --source JUNIORALIVE_GITHUB --file medicines.csv --date 2026-01-01 --dry-run

Remove `--dry-run` to write. `--date` is the date of the data, not of the import.

Sources: PMBI_JAN_AUSHADHI, NPPA_COMPENDIUM, NPPA_THERAPEUTIC (official); JUNIORALIVE_GITHUB, KAGGLE_AZ, KAGGLE_1MG, KAGGLE_ALL_INDIA (community); JANAUSHADHILIST_COMPILED.

## PMBI and NPPA PDFs
PDFs are not parsed. Export the tables to CSV (for example with Tabula) using columns:
`name, strength, dosage form, unit size, mrp` (or `ceiling price`), plus `therapeutic category`.
Unit size must state the count, such as `10's` or `1 Tablet`. Rows without a clear count or form are not imported; the script writes them to `<file>.review.jsonl`.

Official references apply for one year from `--date`. NPPA ceilings are compared only when the bill is marked as excluding tax.
Check each dataset's licence before using it.
