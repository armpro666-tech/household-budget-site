// scripts/playtest.mjs — exercise every section of Harbor & Home Budget.
// Usage: node scripts/playtest.mjs
// Serves app/ over local HTTP (ES modules are blocked under file://).
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appDir = path.join(root, "app");
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript" };

const server = http.createServer((req, res) => {
  const rel = req.url.split("?")[0] === "/" ? "index.html" : decodeURIComponent(req.url.split("?")[0].slice(1));
  const file = path.join(appDir, rel);
  if (!file.startsWith(appDir) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404); res.end(); return;
  }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

let passed = 0, failed = 0;
const check = (name, ok) => {
  if (ok) passed++; else failed++;
  console.log((ok ? "PASS" : "FAIL") + " — " + name);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const consoleErrors = [];
const badRequests = [];
page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
page.on("pageerror", (e) => consoleErrors.push(String(e)));
page.on("requestfailed", (r) => badRequests.push(r.url()));
page.on("request", (r) => {
  if (!r.url().startsWith(base) && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) {
    badRequests.push("EXTERNAL: " + r.url());
  }
});

const viewText = () => page.textContent("#view");
const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem("harbor-home-budget-v1")));

await page.goto(base + "/", { waitUntil: "load" });
await page.waitForTimeout(500);

// 1–3. Dashboard shows the real November figures.
const dash = await viewText();
check("dashboard shows income $8,138.25", dash.includes("$8,138.25"));
check("dashboard shows expenses $4,710.18", dash.includes("$4,710.18"));
check("dashboard shows left over $3,428.07 and savings rate 42%", dash.includes("$3,428.07") && dash.includes("42%"));

// 4–13. Every nav link routes to its section.
for (const route of ["transactions", "budget", "bills", "goals", "reports"]) {
  await page.click(`a[href="#/${route}"]`);
  await page.waitForTimeout(300);
  const h1 = await page.textContent("h1");
  check(`nav #/${route} renders (h1: ${h1})`, h1.length > 0);
  check(`hash is #/${route}`, page.url().includes(`#/${route}`));
}
await page.click('a[href="#/"]');
await page.waitForTimeout(300);

// 14. Search finds the Whole Foods rows.
await page.click('a[href="#/transactions"]');
await page.waitForTimeout(300);
await page.fill("#q", "Whole Foods");
await page.waitForTimeout(300);
const found = await page.locator("tbody tr").count();
check(`search "Whole Foods" finds rows (${found})`, found >= 3);

// 15. Add a transaction.
await page.fill("#q", "");
await page.waitForTimeout(300);
await page.click("#add-tx");
await page.fill("#f-desc", "Test Bakery");
await page.fill("#f-amount", "12.50");
await page.click('button[type="submit"]');
await page.waitForTimeout(300);
check("added transaction appears", (await viewText()).includes("Test Bakery"));

// 16. Edit it to $15.00.
await page.fill("#q", "Test Bakery");
await page.waitForTimeout(300);
await page.click("[data-edit]");
await page.fill("#f-amount", "15.00");
await page.click('button[type="submit"]');
await page.waitForTimeout(300);
check("edited transaction shows $15.00", (await viewText()).includes("$15.00"));

// 17. Delete it again.
await page.fill("#q", "Test Bakery");
await page.waitForTimeout(300);
await page.click("[data-del]");
await page.click("#confirm-del");
await page.waitForTimeout(300);
check("deleted transaction is gone", !(await viewText()).includes("Test Bakery"));
await page.fill("#q", "");
await page.waitForTimeout(200);

// 18–19. Budget: change Groceries to $800, save, and confirm it sticks.
await page.click('a[href="#/budget"]');
await page.waitForTimeout(300);
await page.fill("#b-groceries", "800");
await page.click("#save-budget");
await page.waitForTimeout(300);
check("budget saved message shown", (await viewText()).includes("Budget saved"));
const groceriesBudget = (await stored()).categories.find((c) => c.id === "groceries").budget;
check("groceries budget persisted as 800", groceriesBudget === 800);

// 20. Budget save survives a reload.
await page.reload({ waitUntil: "load" });
await page.waitForTimeout(400);
const afterReload = (await stored()).categories.find((c) => c.id === "groceries").budget;
check("groceries budget still 800 after reload", afterReload === 800);

// 21. Bills: toggling a bill changes the view.
await page.click('a[href="#/bills"]');
await page.waitForTimeout(300);
const billsBefore = await viewText();
await page.locator("[data-bill]").first().click();
await page.waitForTimeout(300);
check("bill paid toggle changes the view", (await viewText()) !== billsBefore);

// 22. Goals: adding $50 to the first goal persists.
await page.click('a[href="#/goals"]');
await page.waitForTimeout(300);
const savedBefore = (await stored()).goals[0].saved;
await page.locator("[data-contribute]").first().click();
await page.fill("#g-amount", "50");
await page.click('button[type="submit"]');
await page.waitForTimeout(300);
const savedAfter = (await stored()).goals[0].saved;
check(`goal contribution saved (${savedBefore} -> ${savedAfter})`, savedAfter === savedBefore + 50);

// 23–24. Reports: CSV export downloads a full file.
await page.click('a[href="#/reports"]');
await page.waitForTimeout(300);
const downloadPromise = page.waitForEvent("download", { timeout: 5000 });
await page.click("#export-csv");
const dl = await downloadPromise;
const dlPath = path.join("/tmp", "budget-v2-test-export.csv");
await dl.saveAs(dlPath);
const csv = fs.readFileSync(dlPath, "utf8");
const lines = csv.split("\n").length;
check(`CSV export has header + rows (${lines} lines)`, csv.startsWith("Date,Description,Category,Type,Amount (USD),Note") && lines > 40);
check("CSV contains a sample transaction", csv.includes("Whole Foods Market"));

console.log(`\nplaytest: ${passed} passed, ${failed} failed`);
console.log("console errors:", consoleErrors.length ? consoleErrors : "none");
console.log("failed/external requests:", badRequests.length ? badRequests : "none");
await browser.close();
server.close();
if (failed || consoleErrors.length || badRequests.length) process.exit(1);
console.log("PLAYTEST OK");
