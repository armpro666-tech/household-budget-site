// scripts/shots.mjs — render Harbor & Home Budget in a real browser and
// save 4 JPEG screenshots. Usage: node scripts/shots.mjs
// Serves app/ over local HTTP (ES modules are blocked under file://).
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appDir = path.join(root, "app");
const outDir = path.join(root, "screenshots");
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
fs.mkdirSync(outDir, { recursive: true });

const jobs = [
  { file: "1-dashboard.jpg", hash: "#/", width: 1280, height: 800 },
  { file: "2-transactions.jpg", hash: "#/transactions", width: 1280, height: 800 },
  { file: "3-reports.jpg", hash: "#/reports", width: 1280, height: 800 },
  { file: "4-phone.jpg", hash: "#/", width: 390, height: 844 },
];

const browser = await chromium.launch();
const consoleErrors = [];
const badRequests = [];
for (const job of jobs) {
  const page = await browser.newPage({ viewport: { width: job.width, height: job.height } });
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(job.file + ": " + m.text()); });
  page.on("pageerror", (e) => consoleErrors.push(job.file + ": " + String(e)));
  page.on("requestfailed", (r) => badRequests.push(job.file + ": " + r.url()));
  page.on("request", (r) => {
    if (!r.url().startsWith(base) && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) {
      badRequests.push(job.file + ": EXTERNAL " + r.url());
    }
  });
  await page.goto(`${base}/${job.hash}`, { waitUntil: "load" });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(outDir, job.file), type: "jpeg", quality: 85 });
  const bytes = fs.statSync(path.join(outDir, job.file)).size;
  console.log(job.file, bytes + " bytes", bytes <= 262144 ? "OK (<=256 KiB)" : "OVER 256 KiB");
  await page.close();
}
await browser.close();
server.close();
console.log("console errors:", consoleErrors.length ? consoleErrors : "none");
console.log("failed/external requests:", badRequests.length ? badRequests : "none");
if (consoleErrors.length || badRequests.length) process.exit(1);
console.log("SHOTS OK");
