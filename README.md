# BillLens

Review a hospital bill, check medical product prices and keep private records for your family. This is a standalone React and Express application for local evaluation in English with INR amounts. Start with synthetic documents. Results are questions to take to a provider. The software cannot establish overcharging, medical necessity or whether a product is right for you.

## First run on Windows, macOS or Linux

1. Extract the entire project. In Windows, open the extracted BillLens folder with VS Code and open its terminal. Check that the folder contains setup.mjs. Use 64-bit Node.js 22.14+ or 24 and npm. Allow internet access during dependency installation.
2. Start a local MongoDB service. With Docker Desktop you can run `docker compose up -d mongo` in this folder. If MongoDB is already running on port 27017, skip Docker. For Atlas, create a dedicated database user with access to a new database, allow your development IP, and set MONGODB_URI in backend/.env after step 3. Keep the old project's database separate.
3. Run the following command once. It creates private development configuration and independent random token secrets if the environment files are absent, then installs both locked dependency trees.

       node setup.mjs

4. Start the API in this folder.

       npm --prefix backend start

5. In a second terminal in the same folder start the client.

       npm --prefix frontend run dev

6. Open [BillLens](http://localhost:5173). Use localhost consistently. Check [server readiness](http://localhost:5000/api/health/ready) if something fails. Changes to environment files require a restart. Stop each server with Ctrl+C.

No Gemini, Google login, Cloudinary, email, Redis or maps key is needed for the local demo. Both app servers and MongoDB are required. Use `node setup.mjs --env-only` if you want to create only the example configuration. The setup script preserves existing .env files.

## Try the project

- **Check Price** works before sign-in. Try Dolo 650, Augmentin 625, PCM, ORS, strile hand gloves, Crepe Bandage 10cm and IV Cannula 20G. Open a result for pack details, dated prices, educational notes when matched, seller links and a store search. Try PIN 411001. Select two or three products to compare.
- **Scan a label** accepts photos and PDFs. Try a clear image of a package. The barcode must exist in the product data for direct identification. Upload examples/05_prescription.pdf under Estimate a prescription. Verify quantities and selected packs before estimating.
- **Analyze Your Bill** requires an account. Select Get started, register with a test email and a unique password of at least eight characters, choose Analyze new bill, then Try a sample bill. Alternatively upload the first four PDFs in examples together and click Analyze My Bill. The files are synthetic. There is no mandatory correction step.
- Expect a ₹14,000 bill, ₹11,350 estimate, ₹5,000 remaining balance and eight charges. Filter the findings with the All, High Risk, Duplicate, Overcharged and Arithmetic pills. Open the duplicate CBC, MRI documentation flag and nursing calculation to see the Evidence Drawer, and use its button to jump to that finding in the letter. Choose All bill items and open Paracetamol for the product panel. Ask “MRI Brain Plain” and download the report. Generate a letter, select concerns, rebuild it, edit, save or download. No message is sent.
- To test correction, change the nursing rate to 550 and save. The calculation flag should disappear. Recalculation replaces the previous questions, chat and letter. Changing a document type rereads all the original files.
- Open the avatar for history, family profiles, expenses, saved products, account export, security and retention. Sample bills do not enter expense totals.

## Verification and support

    npm --prefix backend test
    npm --prefix backend run coverage
    npm --prefix frontend test
    npm --prefix frontend run build
    node tests/e2e.mjs

The final command needs a running test API on port 5000 with a disposable database. It creates two accounts and removes them on success. See [test results](docs/TEST_REPORT.md) for the browser check. Recreate the synthetic PDFs with `npm --prefix backend run examples`. Embedded demo detection uses exact hashes of the current sample files.

**Windows installation.** Keep the package lockfiles. Install dependencies on the system that runs them. Run `node -p "process.platform + ' ' + process.arch"` to check the active Node installation. If optional native packages are missing, close the servers, use a fresh extraction and rerun setup. It uses npm ci with optional dependencies enabled. The client uses Vite 6 and Rollup. No precompiled node_modules folder travels in the archive. If PowerShell blocks npm.ps1, use npm.cmd or the Command Prompt terminal.

**Troubleshooting.** Verify the MongoDB connection string, password encoding and allowlisted address. Confirm that ports 5000 and 5173 are free. Both .env files must use matching origins. For unreadable bills, try a clear upright English scan, an unlocked original PDF or a new export. Local parsing works best with one charge per line ending in quantity, rate and total. Complex layouts and handwritten text require verification. A missing price is not zero.

## Project guide

[Architecture](docs/ARCHITECTURE.md) · [API](docs/API.md) · [Database](docs/DATABASE.md) · [Gemini setup](docs/GEMINI_SETUP.md) · [Data sources](docs/DATA_SOURCES.md) · [Coverage and imports](docs/DATASET_COVERAGE.md) · [Security](docs/SECURITY.md) · [Deployment](docs/DEPLOYMENT.md) · [Release notes](docs/RELEASE_NOTES.md)

## Browser preview

[Synthetic audit](docs/screens/audit.png) · [Item details](docs/screens/drawer.png) · [Mobile supply search](docs/screens/products.png) · [Home](docs/screens/home.png)
