const test = require("node:test"),
  assert = require("node:assert/strict");
const { card, cleanTitle, normalizeUrl, isProductPage } = require("../services/catalogue/tavilyCards");
const { tavilyLookup } = require("../services/catalogue/medicalIntelligenceService");
const { sources } = require("../services/catalogue/tavilyLookup");

const web = (results) => async () => ({ ok: true, json: async () => ({ results }) });

test("search-engine wording is removed from titles", () => {
  assert.equal(cleanTitle("Carbamide Forte Omega 3 | Tablet: Buy box of 120.0 tablets at best price in India | 1mg"), "Carbamide Forte Omega 3");
  assert.equal(cleanTitle("Buy Carbamide Forte Biotin Tablet Online at Best Price - PharmEasy"), "Carbamide Forte Biotin Tablet");
  assert.equal(cleanTitle("Dolo 650 Tablet: View Uses, Side Effects, Price and Substitutes | 1mg"), "Dolo 650 Tablet");
  assert.equal(cleanTitle("Carbamide Forte Calcium 250g Powder | Netmeds"), "Carbamide Forte Calcium 250g Powder");
});

test("a card carries pack, form, price, merchant and a summary without price noise", () => {
  const c = card({
    title: "Carbamide Forte Multivitamin: Buy box of 120.0 tablets at best price in India | 1mg",
    url: "https://www.1mg.com/otc/carbamide-forte",
    content: "MRP₹561.56Discount Percentage: 2% off Add to cart. Carbamide Forte multivitamin supports daily immunity and energy in adults.",
    text: "",
  }, 935);
  assert.deepEqual([c.packSize, c.pricePaise, c.displayPrice, c.merchantName, c.canBuy], ["120 tablets", 93500, "₹935", "1mg", true]);
  assert.equal(c.details, "Carbamide Forte multivitamin supports daily immunity and energy in adults.");
  const plain = card({ title: "Paracetamol 500 mg Tablet", url: "https://pharmeasy.in/x", content: "", text: "Take 2 tablets daily." });
  assert.deepEqual([plain.packSize, plain.dosageForm, plain.pricePaise, plain.canBuy], ["", "Tablet", null, false]);
});

test("a number inside a name is not a pack size", () => {
  const size = (title) => card({ title, url: "https://1mg.com/x", content: "", text: "" }).packSize;
  assert.equal(size("Forte Vitamin B12 Tablet 100's"), "100 tablets");
  assert.equal(size("Forte Vitamin B12 Tablet"), "");
  assert.equal(size("Forte Omega-3 Capsule"), "");
});

test("one page is one link, and listing pages are not products", () => {
  assert.equal(normalizeUrl("https://www.1mg.com/otc/a/?utm_source=x#r"), normalizeUrl("https://1mg.com/otc/a"));
  assert.equal(isProductPage("https://pharmeasy.in/health-care/products/biotin-123"), true);
  assert.equal(isProductPage("https://www.1mg.com/categories/vitamins"), false);
  assert.equal(isProductPage("https://www.nhs.uk/medicines/paracetamol"), false);
});

test("unconfirmed results come back as cards with no page twice", async (t) => {
  t.mock.method(console, "log", () => {});
  const get = web([
    { url: "https://www.1mg.com/otc/cf", title: "Carbamide Forte Biotin | 1mg", raw_content: "Carbamide Forte Biotin MRP ₹ 935" },
    { url: "https://1mg.com/otc/cf/?utm_source=a", title: "Carbamide Forte Biotin | 1mg", raw_content: "Carbamide Forte Biotin MRP ₹ 935" },
    { url: "https://pharmeasy.in/p/cf", title: "Carbamide Forte Zinc", raw_content: "Carbamide Forte Zinc ₹85" },
    { url: "https://netmeds.com/p/other", title: "Something Else", raw_content: "Something Else ₹10" },
  ]);
  const found = await tavilyLookup("carbamide forte", null, async () => ({ items: [] }), get);
  assert.deepEqual(found.cards.map((c) => c.url), ["https://www.1mg.com/otc/cf", "https://pharmeasy.in/p/cf"]);
  assert.deepEqual(found.range, { low: 85, high: 935 });
});

test("reference results say whether they are product pages", async (t) => {
  t.mock.method(console, "log", () => {});
  const list = await sources("biotin", web([{ url: "https://www.1mg.com/otc/b", title: "a" }, { url: "https://www.nhs.uk/b", title: "b" }]));
  assert.deepEqual(list.map((s) => s.product), [true, false]);
});

test("card cleanup strips trailing pipes, breadcrumbs, and pharmacy SEO filler", () => {
  assert.equal(cleanTitle("Dolo 650 Tablet | "), "Dolo 650 Tablet");
  const c = card({
    title: "Carbamide Forte Biotin Tablet | 1mg",
    url: "https://www.1mg.com/otc/biotin",
    content: "HomeVitamins & NutritionBiotin. Tata 1mg, best e pharmacy in India. Carbamide Forte Biotin supports healthy hair and nail growth.",
    text: "",
    imageUrl: "https://cdn.example.com/biotin.jpg",
  }, 399);
  assert.equal(c.details, "Carbamide Forte Biotin supports healthy hair and nail growth.");
  assert.equal(c.imageUrl, "https://cdn.example.com/biotin.jpg");
});

test("liveDetails deduplicates offers, sorts cheapest first, and summarizes info", async (t) => {
  t.mock.method(console, "log", () => {});
  const { liveDetails } = require("../services/catalogue/tavilyLookup");
  const fakeFetch = async () => ({
    ok: true,
    json: async () => ({
      images: ["https://cdn.example.com/dolo.png"],
      results: [
        { url: "https://pharmeasy.in/p/dolo-650", title: "Dolo 650 Strip of 15 Tablets | PharmEasy", raw_content: "Dolo 650 Strip of 15 Tablets MRP ₹34.5" },
        { url: "https://www.1mg.com/drugs/dolo-650", title: "Dolo 650 Strip of 15 Tablets | 1mg", raw_content: "Dolo 650 Strip of 15 Tablets MRP ₹30.0" },
        { url: "https://www.1mg.com/drugs/dolo-650?utm_source=x", title: "Dolo 650 Strip of 15 Tablets | 1mg", raw_content: "Dolo 650 Strip of 15 Tablets MRP ₹30.0" },
      ],
    }),
  });
  const fakeAsk = async () => ({
    composition: "Paracetamol (650mg)",
    uses: "Used for fever and mild to moderate pain.",
    howToUse: "Take after food as advised by your doctor.",
    precautions: "Do not exceed the recommended daily dose.",
  });
  const res = await liveDetails({ name: "Dolo 650", packSize: "15 tablets" }, fakeAsk, fakeFetch);
  assert.equal(res.offers.length, 2);
  assert.equal(res.offers[0].merchantName, "1mg");
  assert.equal(res.offers[0].pricePaise, 3000);
  assert.equal(res.offers[1].merchantName, "PharmEasy");
  assert.equal(res.imageUrl, "https://cdn.example.com/dolo.png");
  assert.equal(res.info.composition, "Paracetamol (650mg)");
});
